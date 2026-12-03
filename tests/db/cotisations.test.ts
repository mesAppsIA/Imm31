import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type pg from "pg";
import { randomUUID } from "node:crypto";
import { createTestDb, expectPgError, type TestDb } from "./harness";

/**
 * Tests métier de la phase 2 (scénarios 1 à 10, 13 et partie « cotisations » de l'exemple global).
 * Chaque test s'exécute dans une transaction annulée, avec une date métier fixée (imm31.today).
 */
let db: TestDb;
let adminId: string;

beforeAll(async () => {
  db = await createTestDb();
  adminId = await db.createUser("syndic@example.test", true);
});
afterAll(async () => {
  await db?.drop();
});

type Q = pg.PoolClient;
async function asAdmin<T>(today: string, fn: (c: Q) => Promise<T>): Promise<T> {
  return db.as({ kind: "user", id: adminId }, async (c) => {
    await c.query("select set_config('imm31.today', $1, true)", [today]);
    return fn(c);
  });
}
const one = async (c: Q, sql: string, params: unknown[] = []) => (await c.query(sql, params)).rows[0];
const num = (v: unknown) => Number(v);
/** Erreur attendue dans un savepoint, pour que la transaction de test reste utilisable */
async function fails(c: Q, run: () => Promise<unknown>): Promise<string> {
  await c.query("savepoint expect_error");
  const msg = await expectPgError(run());
  await c.query("rollback to savepoint expect_error");
  return msg;
}

const fiberOn = (c: Q, n: number, date: string) => c.query("select admin_set_fiber($1, true, $2)", [n, date]);
const generate = (c: Q, month: string) => one(c, "select admin_generate_month($1) n", [month]).then((r) => r.n as number);
const pay = (c: Q, n: number, amount: string, paidOn: string, allocations: unknown = null, key = randomUUID()) =>
  one(c, "select admin_record_payment($1, $2, $3, 'cash', $4, null, null, $5) r", [
    n, amount, paidOn, key, allocations === null ? null : JSON.stringify(allocations),
  ]).then((r) => r.r as { payment_id: string; receipt_no: number; duplicate: boolean; allocated: string; credit: string });
const dues = (c: Q, n: number) =>
  c.query("select * from due_balances where apartment_number = $1 order by month, component", [n]).then((r) => r.rows);
const expected = (c: Q, month: string) =>
  one(c, "select coalesce(sum(amount_due), 0) s from due_balances where month = $1", [month]).then((r) => num(r.s));
const balance = (c: Q, n: number) => one(c, "select * from apartment_balances where number = $1", [n]);
const cash = (c: Q) => one(c, "select * from cash_balance").then((r) => ({ in: num(r.total_in), out: num(r.total_out), balance: num(r.balance) }));

describe("Échéances", () => {
  test("1. appartement sans fibre : échéance de 200 DH", () =>
    asAdmin("2027-01-05", async (c) => {
      await generate(c, "2027-01-01");
      const d = await dues(c, 1);
      expect(d.map((x) => [x.component, num(x.amount_due)])).toEqual([["syndic", 200]]);
    }));

  test("2. appartement avec fibre : échéance de 300 DH", () =>
    asAdmin("2027-01-01", async (c) => {
      await fiberOn(c, 2, "2027-01-01");
      await generate(c, "2027-01-01");
      const d = await dues(c, 2);
      expect(d.reduce((s, x) => s + num(x.amount_due), 0)).toBe(300);
      expect(d.map((x) => x.component)).toEqual(["syndic", "fibre"]);
    }));

  test("3. les 15 appartements sans fibre : 3 000 DH attendus", () =>
    asAdmin("2027-01-05", async (c) => {
      expect(await generate(c, "2027-01-01")).toBe(15);
      expect(await expected(c, "2027-01-01")).toBe(3000);
    }));

  test("4. les 15 appartements avec fibre : 4 500 DH attendus", () =>
    asAdmin("2027-01-01", async (c) => {
      for (let n = 1; n <= 15; n++) await fiberOn(c, n, "2027-01-01");
      expect(await generate(c, "2027-01-01")).toBe(30);
      expect(await expected(c, "2027-01-01")).toBe(4500);
    }));

  test("5. huit abonnés fibre et sept sans fibre : 3 800 DH attendus", () =>
    asAdmin("2027-01-01", async (c) => {
      for (let n = 1; n <= 8; n++) await fiberOn(c, n, "2027-01-01");
      await generate(c, "2027-01-01");
      expect(await expected(c, "2027-01-01")).toBe(3800);
    }));

  test("génération idempotente : aucun doublon, montant figé au tarif du mois", () =>
    asAdmin("2027-01-20", async (c) => {
      expect(await generate(c, "2027-01-01")).toBe(15);
      expect(await generate(c, "2027-01-01")).toBe(0);
      await c.query("select admin_set_rule('syndic', 250, '2027-03-01')");
      await generate(c, "2027-02-01");
      const d = await dues(c, 1);
      expect(d.map((x) => num(x.amount_due))).toEqual([200, 200]);
      // changement rétroactif refusé
      expect(await fails(c, () => c.query("select admin_set_rule('syndic', 300, '2027-02-01')"))).toMatch(/rétroactif/);
      // pas de génération au-delà du mois prochain
      expect(await fails(c, () => generate(c, "2027-04-01"))).toMatch(/mois prochain/);
      // avant le début des cotisations
      expect(await fails(c, () => generate(c, "2026-12-01"))).toMatch(/commencent/);
    }));

  test("une fibre activée en cours de mois est facturée à partir du mois suivant", () =>
    asAdmin("2027-01-15", async (c) => {
      await generate(c, "2027-01-01");
      await fiberOn(c, 3, "2027-01-15");
      await generate(c, "2027-01-01");
      expect((await dues(c, 3)).length).toBe(1);
      await generate(c, "2027-02-01");
      expect((await dues(c, 3)).map((x) => x.component)).toEqual(["syndic", "syndic", "fibre"]);
    }));

  test("statuts : à payer, partiel, en retard à partir du 10, payé", () =>
    asAdmin("2027-01-09", async (c) => {
      await generate(c, "2027-01-01");
      await pay(c, 4, "50", "2027-01-09");
      await pay(c, 5, "200", "2027-01-09");
      const st = async (n: number) => (await dues(c, n))[0].status;
      expect([await st(1), await st(4), await st(5)]).toEqual(["due", "partial", "paid"]);
      await c.query("select set_config('imm31.today', '2027-01-10', true)");
      expect([await st(1), await st(4), await st(5)]).toEqual(["late", "late", "paid"]);
      expect(num((await balance(c, 4)).arrears)).toBe(150);
    }));
});

describe("Paiements", () => {
  test("6. paiement partiel de 150 DH sans fibre : reste dû 50 DH", () =>
    asAdmin("2027-01-05", async (c) => {
      await generate(c, "2027-01-01");
      const r = await pay(c, 6, "150", "2027-01-05");
      expect(num(r.allocated)).toBe(150);
      expect(num((await balance(c, 6)).outstanding)).toBe(50);
    }));

  test("7. paiement partiel de 150 DH avec fibre : reste dû 150 DH", () =>
    asAdmin("2027-01-01", async (c) => {
      await fiberOn(c, 7, "2027-01-01");
      await generate(c, "2027-01-01");
      await pay(c, 7, "150", "2027-01-01");
      expect(num((await balance(c, 7)).outstanding)).toBe(150);
      // affectation FIFO : syndic d'abord (150 sur 200), fibre ensuite
      expect((await dues(c, 7)).map((x) => [x.component, num(x.remaining)])).toEqual([["syndic", 50], ["fibre", 100]]);
    }));

  test("8. paiement de plusieurs mois avec affectations explicites", () =>
    asAdmin("2027-02-03", async (c) => {
      await generate(c, "2027-01-01");
      await generate(c, "2027-02-01");
      await generate(c, "2027-03-01");
      const [jan, feb, mar] = await dues(c, 8);
      // le copropriétaire paie février et mars, janvier reste dû volontairement : 400 sur 400 affectés explicitement
      const r = await pay(c, 8, "400", "2027-02-03", [
        { due_id: feb.due_id, amount: "200" },
        { due_id: mar.due_id, amount: "200" },
      ]);
      expect(num(r.allocated)).toBe(400);
      const d = await dues(c, 8);
      expect(d.map((x) => num(x.remaining))).toEqual([200, 0, 0]);
      expect(jan.due_id).toBe(d[0].due_id);
      const alloc = await c.query("select due_id, amount from payment_allocations where payment_id = $1 order by amount", [r.payment_id]);
      expect(alloc.rows.map((x) => x.due_id).sort()).toEqual([feb.due_id, mar.due_id].sort());

      // affectation supérieure au reste dû : refusée, rien n'est enregistré
      const err = await expectPgError(
        c.query("savepoint s").then(() => pay(c, 8, "300", "2027-02-03", [{ due_id: jan.due_id, amount: "300" }])),
      );
      await c.query("rollback to savepoint s");
      expect(err).toMatch(/reste dû/);
      // affectation d'une échéance d'un autre appartement : refusée
      const other = (await dues(c, 9))[0];
      const err2 = await expectPgError(
        c.query("savepoint s2").then(() => pay(c, 8, "200", "2027-02-03", [{ due_id: other.due_id, amount: "200" }])),
      );
      await c.query("rollback to savepoint s2");
      expect(err2).toMatch(/autre appartement/);
    }));

  test("avance : paiement anticipé conservé en crédit puis affecté à la génération", () =>
    asAdmin("2027-01-05", async (c) => {
      await generate(c, "2027-01-01");
      const r = await pay(c, 10, "600", "2027-01-05");
      expect([num(r.allocated), num(r.credit)]).toEqual([200, 400]);
      expect(num((await balance(c, 10)).credit)).toBe(400);
      await generate(c, "2027-02-01");
      expect(num((await balance(c, 10)).credit)).toBe(200);
      expect((await dues(c, 10)).every((d) => d.status === "paid")).toBe(true);
      // caisse : 200 syndic + 400 avance (axe divers), solde 600
      const mv = await c.query("select axis, amount from cash_movements where source_id = $1 order by axis", [r.payment_id]);
      expect(mv.rows.map((m) => [m.axis, num(m.amount)])).toEqual([["syndic", 200], ["divers", 400]]);
      expect((await cash(c)).balance).toBe(600);
    }));

  test("10. double soumission : aucune double comptabilisation", () =>
    asAdmin("2027-01-05", async (c) => {
      await generate(c, "2027-01-01");
      const key = randomUUID();
      const a = await pay(c, 11, "200", "2027-01-05", null, key);
      const b = await pay(c, 11, "200", "2027-01-05", null, key);
      expect(b.duplicate).toBe(true);
      expect(b.payment_id).toBe(a.payment_id);
      expect(num((await one(c, "select count(*) n from payment_transactions")).n)).toBe(1);
      expect((await cash(c)).in).toBe(200);
    }));

  test("contrôles de saisie : montant, date future, appartement", () =>
    asAdmin("2027-01-05", async (c) => {
      for (const [args, re] of [
        [[12, "0", "2027-01-05"], /Montant/],
        [[12, "10.555", "2027-01-05"], /Montant/],
        [[12, "100", "2027-01-06"], /futur/],
        [[12, "100", "2026-12-31"], /ouverture/],
        [[16, "100", "2027-01-05"], /inconnu/],
      ] as const) {
        await c.query("savepoint v");
        expect(await expectPgError(pay(c, args[0], args[1], args[2]))).toMatch(re);
        await c.query("rollback to savepoint v");
      }
    }));

  test("13. annulation : contrepassation traçable, échéance rouverte", () =>
    asAdmin("2027-01-05", async (c) => {
      await generate(c, "2027-01-01");
      const r = await pay(c, 12, "200", "2027-01-05");
      expect(await expectPgError(c.query("savepoint a").then(() => c.query("select admin_cancel_payment($1, '')", [r.payment_id])))).toMatch(/Motif/);
      await c.query("rollback to savepoint a");
      expect(num((await one(c, "select admin_cancel_payment($1, 'Erreur de saisie') n", [r.payment_id])).n)).toBe(1);
      const p = await one(c, "select status, cancel_reason from payment_transactions where id = $1", [r.payment_id]);
      expect(p).toEqual({ status: "cancelled", cancel_reason: "Erreur de saisie" });
      const mv = await c.query(
        "select direction, kind, amount, reverses_id is not null as rev from cash_movements where source_id = $1 order by created_at, direction",
        [r.payment_id],
      );
      expect(mv.rows.map((m) => [m.direction, m.kind, num(m.amount), m.rev])).toEqual([
        ["in", "contribution_payment", 200, false],
        ["out", "reversal", 200, true],
      ]);
      expect((await cash(c)).balance).toBe(0);
      expect(num((await balance(c, 12)).outstanding)).toBe(200);
      // pas de double annulation, pas de suppression
      expect(await expectPgError(c.query("savepoint b").then(() => c.query("select admin_cancel_payment($1, 'Encore')", [r.payment_id])))).toMatch(/déjà annulé/);
      await c.query("rollback to savepoint b");
      expect(await expectPgError(c.query("delete from payment_transactions where id = $1", [r.payment_id]))).toMatch(/permission denied|interdite/);
    }));

  test("régularisation : remise motivée, impossible sous le montant payé", () =>
    asAdmin("2027-01-05", async (c) => {
      await generate(c, "2027-01-01");
      const [d] = await dues(c, 13);
      await pay(c, 13, "150", "2027-01-05");
      expect(await expectPgError(c.query("savepoint r").then(() => c.query("select admin_adjust_due($1, -100, 'Remise')", [d.due_id])))).toMatch(/déjà payé/);
      await c.query("rollback to savepoint r");
      await c.query("select admin_adjust_due($1, -50, 'Remise accordée par l''AG')", [d.due_id]);
      expect((await dues(c, 13))[0]).toMatchObject({ status: "paid" });
      expect(num((await dues(c, 13))[0].amount_due)).toBe(150);
    }));
});

describe("Fibre", () => {
  test("9. désactivation fibre : aucune modification rétroactive", () =>
    asAdmin("2027-01-01", async (c) => {
      await fiberOn(c, 14, "2027-01-01");
      await generate(c, "2027-01-01");
      await c.query("select set_config('imm31.today', '2027-01-20', true)");
      // date passée refusée
      expect(await expectPgError(c.query("savepoint f").then(() => c.query("select admin_set_fiber(14, false, '2027-01-19')")))).toMatch(/passé/);
      await c.query("rollback to savepoint f");
      // modification directe interdite, même pour l'administrateur
      expect(await expectPgError(c.query("savepoint g").then(() => c.query("update fiber_subscriptions set end_date = '2027-01-02'")))).toMatch(/permission denied/);
      await c.query("rollback to savepoint g");
      await c.query("select admin_set_fiber(14, false, '2027-01-20')");
      // l'échéance de janvier déjà générée reste intacte ; février n'est pas facturé
      await generate(c, "2027-02-01");
      const d = await dues(c, 14);
      expect(d.map((x) => [x.month.toISOString().slice(0, 7), x.component, num(x.amount_due)])).toEqual([
        ["2027-01", "syndic", 200],
        ["2027-01", "fibre", 100],
        ["2027-02", "syndic", 200],
      ]);
      // l'historique est conservé
      const subs = await c.query("select start_date, end_date from fiber_subscriptions f join apartments a on a.id = f.apartment_id where a.number = 14");
      expect(subs.rowCount).toBe(1);
      expect(subs.rows[0].end_date).not.toBeNull();
    }));

  test("le déclencheur refuse une clôture antérieure à un mois facturé", () =>
    db.as({ kind: "owner" }, async (c) => {
      await c.query("select set_config('imm31.today', '2027-02-01', true)");
      await c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: adminId, role: "authenticated" })]);
      await c.query("select admin_set_fiber(15, true, '2027-02-01')");
      await c.query("select admin_generate_month('2027-02-01')");
      expect(await expectPgError(c.query("update fiber_subscriptions set end_date = '2027-02-01'"))).toMatch(/rétroactive|postérieure|end_date/);
    }));

  test("la fibre ne peut jamais être facturée à un non-abonné", () =>
    asAdmin("2027-01-05", async (c) => {
      await generate(c, "2027-01-01");
      const d = (await dues(c, 1))[0];
      // insertion directe impossible (aucun droit) ; et la contrainte lie la fibre à un abonnement
      expect(await fails(c, () => c.query(
        "insert into contribution_dues (period_id, apartment_id, component, amount, due_date, late_from, rule_id) select period_id, apartment_id, 'fibre', 100, due_date, late_from, rule_id from contribution_dues where id = $1",
        [d.due_id],
      ))).toMatch(/permission denied/);
      const n = await one(c, "select count(*) n from contribution_dues where component = 'fibre'");
      expect(num(n.n)).toBe(0);
    }));
});

describe("Exemple global (partie cotisations)", () => {
  test("12 appartements payent 300 DH, 3 ne payent rien : encaissements 3 600, impayés 900", () =>
    asAdmin("2027-01-01", async (c) => {
      for (let n = 1; n <= 15; n++) await fiberOn(c, n, "2027-01-01");
      await generate(c, "2027-01-01");
      for (let n = 1; n <= 12; n++) await pay(c, n, "300", "2027-01-01");
      await c.query("select set_config('imm31.today', '2027-01-10', true)");
      const tot = await one(c, "select sum(total_received) r, sum(arrears) a, sum(outstanding) o from apartment_balances");
      expect([num(tot.r), num(tot.a), num(tot.o)]).toEqual([3600, 900, 900]);
      expect((await cash(c)).balance).toBe(3600);
      const late = await c.query("select number from apartment_balances where arrears > 0 order by number");
      expect(late.rows.map((r) => r.number)).toEqual([13, 14, 15]);
    }));
});

describe("Sécurité des fonctions de la phase 2", () => {
  test("un utilisateur non administrateur ne peut rien générer ni encaisser", async () => {
    const intruder = await db.createUser("intrus2@example.test", false);
    await db.as({ kind: "user", id: intruder }, async (c) => {
      for (const sql of [
        "select admin_generate_month('2027-01-01')",
        "select admin_set_fiber(1, true, '2030-01-01')",
        `select admin_record_payment(1, 100, '2027-01-01', 'cash', '${randomUUID()}')`,
        "select admin_set_rule('syndic', 1, '2030-01-01')",
      ]) {
        await c.query("savepoint s");
        expect(await expectPgError(c.query(sql)), sql).toMatch(/Accès refusé/);
        await c.query("rollback to savepoint s");
      }
    });
  });

  test("le rôle anonyme ne peut appeler aucune fonction d'administration", async () => {
    await db.as({ kind: "anon" }, async (c) => {
      expect(await expectPgError(c.query("select admin_generate_month('2027-01-01')"))).toMatch(/permission denied/);
    });
  });
});

describe("Portail enrichi (isolation des données financières)", () => {
  test("le lien de l'appartement 1 ne montre que ses échéances, ses paiements et ses reçus", () =>
    db.as({ kind: "owner" }, async (c) => {
      const become = async (role: "authenticated" | "anon") => {
        await c.query("reset role");
        await c.query("select set_config('request.jwt.claims', $1, true)", [
          JSON.stringify(role === "anon" ? { role: "anon" } : { sub: adminId, role: "authenticated" }),
        ]);
        await c.query(`set local role ${role}`);
      };
      await c.query("select set_config('imm31.today', '2027-01-12', true)");
      await become("authenticated");
      await c.query("select admin_generate_month('2027-01-01')");
      const p1 = await pay(c, 1, "500", "2027-01-05");
      const p2 = await pay(c, 2, "120", "2027-01-05");
      const token = (await one(c, "select admin_issue_portal_token(1) t")).t as string;

      await become("anon");
      const s = (await one(c, "select portal_situation($1, 'test') s", [token])).s;
      expect(s.apartment.number).toBe(1);
      expect(s.dues).toHaveLength(1);
      expect(s.dues[0]).toMatchObject({ component: "syndic", status: "paid" });
      expect(s.payments.map((p: { id: string }) => p.id)).toEqual([p1.payment_id]);
      expect(num(s.summary.credit)).toBe(300);
      expect(num(s.cash_balance)).toBe(620);
      expect(JSON.stringify(s)).not.toContain(p2.payment_id);

      const r1 = (await one(c, "select portal_receipt($1, $2, 'test') r", [token, p1.payment_id])).r;
      expect(r1).toMatchObject({ apartment_number: 1, receipt_no: p1.receipt_no });
      const r2 = (await one(c, "select portal_receipt($1, $2, 'test') r", [token, p2.payment_id])).r;
      expect(r2).toEqual({ error: "not_found" });
      const r3 = (await one(c, "select portal_receipt($1, $2, 'test') r", ["x".repeat(43), p1.payment_id])).r;
      expect(r3).toEqual({ error: "invalid" });
    }));
});
