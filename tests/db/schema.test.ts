import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { createTestDb, expectPgError, type TestDb } from "./harness";

let db: TestDb;
beforeAll(async () => {
  db = await createTestDb();
});
afterAll(async () => {
  await db?.drop();
});

describe("Socle : schéma et données initiales", () => {
  test("seed : 1 immeuble, 15 appartements numérotés de 1 à 15, 10 catégories, 1 caisse", async () => {
    const q = (s: string) => db.pool.query(s).then((r) => r.rows);
    expect(await q("select name, currency, timezone, due_day, late_from_day from buildings")).toEqual([
      { name: "IMMEUBLE 31", currency: "MAD", timezone: "Africa/Casablanca", due_day: 1, late_from_day: 10 },
    ]);
    const apts = await q("select number from apartments order by number");
    expect(apts.map((r) => r.number)).toEqual(Array.from({ length: 15 }, (_, i) => i + 1));
    expect((await q("select name from expense_categories order by sort_order")).map((r) => r.name)).toEqual([
      "Nettoyage", "Électricité", "Eau", "Fibre", "Ascenseur", "Gardiennage", "Maintenance", "Réparations", "Travaux", "Divers",
    ]);
    expect(await q("select component, amount from contribution_rules order by component")).toEqual([
      { component: "syndic", amount: "200.00" },
      { component: "fibre", amount: "100.00" },
    ]);
    expect(await q("select count(*)::int as n from cash_accounts")).toEqual([{ n: 1 }]);
  });

  test("le seed est rejouable sans doublon", async () => {
    const { readFileSync } = await import("node:fs");
    const sql = readFileSync("supabase/migrations/20261203142311_seed.sql", "utf8");
    await db.pool.query(sql);
    const { rows } = await db.pool.query(
      "select (select count(*) from apartments)::int a, (select count(*) from expense_categories)::int c, (select count(*) from contribution_rules)::int r",
    );
    expect(rows[0]).toEqual({ a: 15, c: 10, r: 2 });
  });

  test("impossible de créer un 16e appartement, un doublon, ou un 2e immeuble / une 2e caisse", async () => {
    const b = (await db.pool.query("select id from buildings")).rows[0].id;
    expect(await expectPgError(db.pool.query("insert into apartments (building_id, number) values ($1, 16)", [b]))).toMatch(/check/);
    expect(await expectPgError(db.pool.query("insert into apartments (building_id, number) values ($1, 3)", [b]))).toMatch(/duplicate|unique/);
    expect(await expectPgError(db.pool.query("insert into buildings (name) values ('Autre')"))).toMatch(/duplicate|unique/);
    expect(
      await expectPgError(db.pool.query("insert into cash_accounts (building_id, name, opening_date) values ($1, 'Banque', now())", [b])),
    ).toMatch(/duplicate|unique/);
  });

  test("un appartement ne peut pas être supprimé", async () => {
    expect(await expectPgError(db.pool.query("delete from apartments where number = 1"))).toMatch(/interdite/);
  });

  test("tarifs historisés : pas de chevauchement de périodes", async () => {
    const b = (await db.pool.query("select id from buildings")).rows[0].id;
    expect(
      await expectPgError(
        db.pool.query(
          "insert into contribution_rules (building_id, component, amount, effective_from) values ($1, 'syndic', 250, '2027-01-01')",
          [b],
        ),
      ),
    ).toMatch(/conflicting|exclusion/);
    // Clôture de l'ancien tarif puis nouveau tarif à date d'effet : accepté
    await db.as({ kind: "owner" }, async (c) => {
      await c.query("update contribution_rules set effective_to = '2027-01-01' where component = 'syndic'");
      await c.query(
        "insert into contribution_rules (building_id, component, amount, effective_from) values ($1, 'syndic', 250, '2027-01-01')",
        [b],
      );
      const { rows } = await c.query("select count(*)::int n from contribution_rules where component = 'syndic'");
      expect(rows[0].n).toBe(2);
    });
  });

  test("abonnements fibre : pas de chevauchement pour un même appartement", async () => {
    await db.as({ kind: "owner" }, async (c) => {
      const apt = (await c.query("select id from apartments where number = 2")).rows[0].id;
      await c.query("insert into fiber_subscriptions (apartment_id, start_date, end_date) values ($1, '2026-01-01', '2026-06-01')", [apt]);
      await c.query("insert into fiber_subscriptions (apartment_id, start_date) values ($1, '2026-06-01')", [apt]);
      expect(
        await expectPgError(c.query("insert into fiber_subscriptions (apartment_id, start_date) values ($1, '2026-03-01')", [apt])),
      ).toMatch(/conflicting|exclusion/);
    });
  });

  test("journal de caisse : ni modification ni suppression, même par le propriétaire de la base", async () => {
    await db.as({ kind: "owner" }, async (c) => {
      const acc = (await c.query("select id from cash_accounts")).rows[0].id;
      const m = (
        await c.query(
          "insert into cash_movements (cash_account_id, movement_date, direction, amount, kind, axis, source_type, description) values ($1, '2026-01-05', 'in', 50, 'other_income', 'divers', 'other_income', 'Test') returning id",
          [acc],
        )
      ).rows[0].id;
      await c.query("savepoint s");
      expect(await expectPgError(c.query("update cash_movements set amount = 60 where id = $1", [m]))).toMatch(/interdite/);
      await c.query("rollback to savepoint s");
      expect(await expectPgError(c.query("delete from cash_movements where id = $1", [m]))).toMatch(/interdite/);
      await c.query("rollback to savepoint s");
      // Contrepassation : même montant, sens opposé
      await c.query(
        "insert into cash_movements (cash_account_id, movement_date, direction, amount, kind, axis, source_type, reverses_id, description) values ($1, '2026-01-06', 'out', 50, 'reversal', 'divers', 'reversal', $2, 'Annulation')",
        [acc, m],
      );
      const bal = (await c.query("select balance from cash_balance")).rows[0].balance;
      expect(bal).toBe("0.00");
      // Contrepassation incohérente refusée
      await c.query("savepoint s2");
      expect(
        await expectPgError(
          c.query(
            "insert into cash_movements (cash_account_id, movement_date, direction, amount, kind, axis, source_type, reverses_id, description) values ($1, '2026-01-06', 'in', 50, 'reversal', 'divers', 'reversal', $2, 'x')",
            [acc, m],
          ),
        ),
      ).toMatch(/duplicate|unique|incohérente/);
    });
  });

  test("solde = solde initial + entrées - sorties, recalculé depuis le journal", async () => {
    await db.as({ kind: "owner" }, async (c) => {
      const acc = (await c.query("select id from cash_accounts")).rows[0].id;
      await c.query("update cash_accounts set opening_balance = 1000");
      const ins = (dir: string, amt: number) =>
        c.query(
          "insert into cash_movements (cash_account_id, movement_date, direction, amount, kind, axis, source_type, description) values ($1, '2026-02-01', $2, $3, 'adjustment', 'divers', 'adjustment', 'test')",
          [acc, dir, amt],
        );
      await ins("in", 300.1);
      await ins("in", 0.2);
      await ins("out", 120.3);
      const { rows } = await c.query("select total_in, total_out, balance from cash_balance");
      expect(rows[0]).toEqual({ total_in: "300.30", total_out: "120.30", balance: "1180.00" });
    });
  });
});
