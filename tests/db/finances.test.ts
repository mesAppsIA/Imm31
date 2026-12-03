import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type pg from "pg";
import { randomUUID } from "node:crypto";
import { createTestDb, expectPgError, type TestDb } from "./harness";

/** Phase 3 : scénarios 11, 12, exemple global complet, caisse, récurrentes, budgets, journal */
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
/** Appel d'une fonction interne (planificateur) avec le rôle propriétaire, puis retour au rôle administrateur */
async function asOwner(c: Q, sql: string) {
  await c.query("reset role");
  await c.query(sql);
  await c.query("set local role authenticated");
}
const asAdmin = <T>(today: string, fn: (c: Q) => Promise<T>) =>
  db.as({ kind: "user", id: adminId }, async (c) => {
    await c.query("select set_config('imm31.today', $1, true)", [today]);
    return fn(c);
  });
const one = async (c: Q, sql: string, params: unknown[] = []) => (await c.query(sql, params)).rows[0];
const num = (v: unknown) => Number(v);
async function fails(c: Q, run: () => Promise<unknown>): Promise<string> {
  await c.query("savepoint e");
  const msg = await expectPgError(run());
  await c.query("rollback to savepoint e");
  return msg;
}
const category = (c: Q, name: string) => one(c, "select id from expense_categories where name = $1", [name]).then((r) => r.id as string);
const expense = async (
  c: Q,
  label: string,
  amount: string,
  date: string,
  cat: string,
  opts: { validate?: boolean; occurrence?: string; key?: string } = {},
) =>
  (
    await one(
      c,
      "select admin_record_expense($1, $2, $3, $4, $5, null, null, 'cash', null, null, $6, $7) r",
      [label, amount, date, await category(c, cat), opts.key ?? randomUUID(), opts.validate ?? true, opts.occurrence ?? null],
    )
  ).r as { expense_id: string; status: string; duplicate: boolean };
const cash = (c: Q) =>
  one(c, "select * from cash_balance").then((r) => ({ in: num(r.total_in), out: num(r.total_out), balance: num(r.balance) }));
const income = (c: Q, amount: string, date: string, key = randomUUID()) =>
  one(c, "select admin_record_cash_movement('other_income', 'in', $1, $2, 'divers', 'Recette test', $3) id", [amount, date, key]).then(
    (r) => r.id as string,
  );

describe("Dépenses et caisse", () => {
  test("11. dépense de 500 DH : caisse diminuée de 500 DH", () =>
    asAdmin("2027-01-15", async (c) => {
      await income(c, "1000", "2027-01-02");
      const before = await cash(c);
      const e = await expense(c, "Nettoyage janvier", "500", "2027-01-15", "Nettoyage");
      expect(e.status).toBe("validated");
      const after = await cash(c);
      expect(before.balance - after.balance).toBe(500);
      const mv = await one(c, "select direction, kind, axis, amount from cash_movements where source_id = $1", [e.expense_id]);
      expect(mv).toMatchObject({ direction: "out", kind: "expense", axis: "syndic" });
      expect(num(mv.amount)).toBe(500);
    }));

  test("axe analytique par défaut issu de la catégorie (Fibre → fibre)", () =>
    asAdmin("2027-01-15", async (c) => {
      const e = await expense(c, "Abonnement fibre", "1500", "2027-01-15", "Fibre");
      expect((await one(c, "select axis from expenses where id = $1", [e.expense_id])).axis).toBe("fibre");
    }));

  test("brouillon : aucun impact caisse ; validation puis annulation par contrepassation", () =>
    asAdmin("2027-01-20", async (c) => {
      const d = await expense(c, "Ampoules", "80", "2027-01-20", "Électricité", { validate: false });
      expect(d.status).toBe("draft");
      expect((await cash(c)).out).toBe(0);
      await c.query("select admin_validate_expense($1)", [d.expense_id]);
      expect((await cash(c)).balance).toBe(-80);
      expect(await fails(c, () => c.query("select admin_cancel_expense($1, '')", [d.expense_id]))).toMatch(/Motif/);
      await c.query("select admin_cancel_expense($1, 'Facture en double')", [d.expense_id]);
      expect((await cash(c)).balance).toBe(0);
      const mv = await c.query("select direction, kind, reverses_id is not null rev from cash_movements order by seq");
      expect(mv.rows.map((m) => [m.direction, m.kind, m.rev])).toEqual([
        ["out", "expense", false],
        ["in", "reversal", true],
      ]);
      // une dépense validée ou annulée ne se modifie ni ne se supprime
      expect(await fails(c, () => c.query("select admin_delete_expense_draft($1)", [d.expense_id]))).toMatch(/brouillon/);
      expect(await fails(c, () => c.query("update expenses set amount = 1"))).toMatch(/permission denied/);
      expect(await fails(c, () => c.query("delete from cash_movements"))).toMatch(/permission denied/);
    }));

  test("brouillon supprimable, double soumission sans doublon", () =>
    asAdmin("2027-01-20", async (c) => {
      const d = await expense(c, "Brouillon", "10", "2027-01-20", "Divers", { validate: false });
      await c.query("select admin_delete_expense_draft($1)", [d.expense_id]);
      expect(num((await one(c, "select count(*) n from expenses")).n)).toBe(0);
      const key = randomUUID();
      const a = await expense(c, "Peinture", "300", "2027-01-20", "Réparations", { key });
      const b = await expense(c, "Peinture", "300", "2027-01-20", "Réparations", { key });
      expect(b).toEqual({ expense_id: a.expense_id, status: "validated", duplicate: true });
      expect((await cash(c)).out).toBe(300);
      const k = randomUUID();
      expect(await income(c, "50", "2027-01-20", k)).toBe(await income(c, "50", "2027-01-20", k));
      expect((await cash(c)).in).toBe(50);
    }));

  test("contrôles : montant, date future, date avant ouverture", () =>
    asAdmin("2027-01-20", async (c) => {
      expect(await fails(c, () => expense(c, "Test", "0", "2027-01-20", "Divers"))).toMatch(/Montant/);
      expect(await fails(c, () => expense(c, "Test", "1.234", "2027-01-20", "Divers"))).toMatch(/Montant/);
      expect(await fails(c, () => expense(c, "Test", "10", "2027-01-21", "Divers"))).toMatch(/futur/);
      expect(await fails(c, () => expense(c, "Test", "10", "2026-12-31", "Divers"))).toMatch(/ouverture/);
    }));

  test("écart de caisse et contrepassation d'une recette", () =>
    asAdmin("2027-01-20", async (c) => {
      await c.query("select admin_record_cash_movement('adjustment', 'out', 12.5, '2027-01-20', 'divers', 'Écart constaté', $1)", [randomUUID()]);
      const id = await income(c, "100", "2027-01-20");
      await c.query("select admin_reverse_movement($1, 'Saisie erronée')", [id]);
      expect(await fails(c, () => c.query("select admin_reverse_movement($1, 'Encore')", [id]))).toMatch(/déjà/);
      expect((await cash(c)).balance).toBe(-12.5);
      expect(await fails(c, () => c.query("select admin_record_cash_movement('expense', 'out', 1, '2027-01-20', 'divers', 'Pirate', $1)", [randomUUID()]))).toMatch(
        /non autorisé/,
      );
    }));

  test("journal : solde cumulé vérifiable à partir des mouvements", () =>
    asAdmin("2027-01-20", async (c) => {
      await income(c, "1000", "2027-01-05");
      await expense(c, "Eau", "250", "2027-01-10", "Eau");
      await expense(c, "Électricité", "150.50", "2027-01-12", "Électricité");
      const j = await c.query("select amount, direction, balance_after from cash_journal order by seq");
      expect(j.rows.map((r) => num(r.balance_after))).toEqual([1000, 750, 599.5]);
      expect((await cash(c)).balance).toBe(599.5);
    }));
});

describe("Dépenses récurrentes", () => {
  test("12. dépense prévisionnelle : aucun débit de caisse", () =>
    asAdmin("2027-01-01", async (c) => {
      const cat = await category(c, "Gardiennage");
      const r = await one(
        c,
        "insert into recurring_expenses (building_id, label, amount, category_id, axis, frequency, start_date) select id, 'Gardien', 1200, $1, 'syndic', 'monthly', '2027-01-05' from buildings returning id",
        [cat],
      );
      const n = await one(c, "select admin_plan_recurring() n");
      expect(n.n).toBe(3); // 05/01, 05/02, 05/03 (horizon 90 jours)
      expect(num((await one(c, "select admin_plan_recurring() n")).n)).toBe(0); // aucun doublon
      expect((await cash(c)).out).toBe(0);
      expect(num((await one(c, "select count(*) n from cash_movements")).n)).toBe(0);
      // paiement de l'échéance : débit de caisse, échéance payée, impossible de la payer deux fois
      const occ = await one(c, "select id from recurring_occurrences where recurring_id = $1 order by due_date limit 1", [r.id]);
      await c.query("select set_config('imm31.today', '2027-01-05', true)");
      await expense(c, "Gardien janvier", "1200", "2027-01-05", "Gardiennage", { occurrence: occ.id });
      expect((await one(c, "select status from recurring_occurrences where id = $1", [occ.id])).status).toBe("paid");
      expect((await cash(c)).out).toBe(1200);
      expect(await fails(c, () => expense(c, "Gardien bis", "1200", "2027-01-05", "Gardiennage", { occurrence: occ.id }))).toMatch(/plus à payer/);
    }));

  test("fréquences trimestrielle / semestrielle / annuelle, arrêt et changement de montant", () =>
    asAdmin("2027-01-01", async (c) => {
      const cat = await category(c, "Ascenseur");
      const mk = (label: string, freq: string) =>
        one(c, "insert into recurring_expenses (building_id, label, amount, category_id, axis, frequency, start_date) select id, $1, 900, $2, 'syndic', $3, '2027-01-01' from buildings returning id", [
          label,
          cat,
          freq,
        ]).then((r) => r.id as string);
      const q = await mk("Contrat ascenseur", "quarterly");
      const s = await mk("Extincteurs", "semiannual");
      const a = await mk("Assurance", "annual");
      await asOwner(c, "select private.plan_recurring('2028-01-01')");
      const dates = async (id: string) =>
        (await c.query("select to_char(due_date, 'YYYY-MM-DD') d from recurring_occurrences where recurring_id = $1 order by 1", [id])).rows.map((r) => r.d);
      expect(await dates(q)).toEqual(["2027-01-01", "2027-04-01", "2027-07-01", "2027-10-01", "2028-01-01"]);
      expect(await dates(s)).toEqual(["2027-01-01", "2027-07-01", "2028-01-01"]);
      expect(await dates(a)).toEqual(["2027-01-01", "2028-01-01"]);
      // fréquence non modifiable une fois planifiée
      expect(await fails(c, () => c.query("update recurring_expenses set frequency = 'monthly' where id = $1", [q]))).toMatch(/non modifiables/);
      // nouveau montant : appliqué aux échéances futures seulement ; arrêt : échéances futures abandonnées
      await c.query("select set_config('imm31.today', '2027-03-01', true)");
      await c.query("update recurring_expenses set amount = 1000 where id = $1", [q]);
      await c.query("update recurring_expenses set active = false where id = $1", [s]);
      await asOwner(c, "select private.plan_recurring('2028-01-01')");
      const qa = await c.query("select to_char(due_date, 'YYYY-MM-DD') d, amount from recurring_occurrences where recurring_id = $1 order by 1", [q]);
      expect(qa.rows.map((r) => num(r.amount))).toEqual([900, 1000, 1000, 1000, 1000]);
      const ss = await c.query("select status from recurring_occurrences where recurring_id = $1 order by due_date", [s]);
      expect(ss.rows.map((r) => r.status)).toEqual(["planned", "skipped", "skipped"]);
      expect(await fails(c, () => c.query("delete from recurring_expenses where id = $1", [q]))).toMatch(/permission denied|interdite/);
    }));
});

describe("Budgets", () => {
  test("alertes à 75 %, 90 % et 100 %, annuel et mensuel", () =>
    asAdmin("2027-03-31", async (c) => {
      await income(c, "10000", "2027-01-01");
      const b = await one(c, "insert into budgets (building_id, year) select id, 2027 from buildings returning id");
      const line = (cat: string, amount: number, month: number | null) =>
        category(c, cat).then((id) => c.query("insert into budget_lines (budget_id, category_id, month, amount) values ($1, $2, $3, $4)", [b.id, id, month, amount]));
      await line("Nettoyage", 1000, null);
      await line("Eau", 1000, null);
      await line("Électricité", 1000, null);
      await line("Réparations", 1000, null);
      await line("Maintenance", 200, 3);
      await expense(c, "Nett.", "700", "2027-02-01", "Nettoyage"); // 70 %
      await expense(c, "Eau T1", "750", "2027-02-01", "Eau"); // 75 %
      await expense(c, "Élec T1", "900", "2027-02-01", "Électricité"); // 90 %
      await expense(c, "Réparation", "1100", "2027-02-01", "Réparations"); // 110 %
      await expense(c, "Maint.", "190", "2027-03-15", "Maintenance"); // 95 % du mois de mars
      const rows = await c.query("select category_name, month, alert, percent from budget_consumption where year = 2027 order by category_name, month nulls first");
      const map = Object.fromEntries(rows.rows.map((r) => [`${r.category_name}${r.month ? `-${r.month}` : ""}`, r.alert]));
      expect(map).toMatchObject({ Nettoyage: "ok", Eau: "warning", "Électricité": "critical", "Réparations": "over", "Maintenance-3": "critical", Maintenance: "critical" });
      // une dépense annulée ne compte plus
      const r = await one(c, "select id from expenses where label = 'Réparation'");
      await c.query("select admin_cancel_expense($1, 'Erreur')", [r.id]);
      expect((await one(c, "select alert from budget_consumption where category_name = 'Réparations' and month is null")).alert).toBe("ok");
    }));
});

describe("Exemple global complet", () => {
  test("encaissements 3 600, impayés 900, dépenses 2 000, solde 1 600", () =>
    asAdmin("2027-01-01", async (c) => {
      for (let n = 1; n <= 15; n++) await c.query("select admin_set_fiber($1, true, '2027-01-01')", [n]);
      await c.query("select admin_generate_month('2027-01-01')");
      for (let n = 1; n <= 12; n++)
        await c.query("select admin_record_payment($1, 300, '2027-01-01', 'cash', $2)", [n, randomUUID()]);
      await c.query("select set_config('imm31.today', '2027-01-10', true)");
      await expense(c, "Nettoyage", "500", "2027-01-10", "Nettoyage");
      await expense(c, "Fibre", "1500", "2027-01-10", "Fibre");
      const t = await one(c, "select sum(total_received) r, sum(arrears) a from apartment_balances");
      const k = await cash(c);
      expect({ encaissements: num(t.r), impayes: num(t.a), depenses: k.out, solde: k.balance }).toEqual({
        encaissements: 3600,
        impayes: 900,
        depenses: 2000,
        solde: 1600,
      });
      // le solde est vérifiable à partir du journal
      const j = await one(c, "select balance_after from cash_journal order by seq desc limit 1");
      expect(num(j.balance_after)).toBe(1600);
    }));
});

describe("Sécurité phase 3", () => {
  test("aucune fonction de dépense pour un non-administrateur", async () => {
    const intruder = await db.createUser("intrus3@example.test");
    await db.as({ kind: "user", id: intruder }, async (c) => {
      for (const sql of ["select admin_plan_recurring()", "select admin_cancel_expense(gen_random_uuid(), 'xxx')"]) {
        expect(await fails(c, () => c.query(sql)), sql).toMatch(/Accès refusé/);
      }
      expect(num((await one(c, "select count(*) n from cash_journal")).n)).toBe(0);
    });
  });
});
