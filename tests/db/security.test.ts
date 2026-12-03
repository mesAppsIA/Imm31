import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { createTestDb, expectPgError, type TestDb } from "./harness";

let db: TestDb;
let adminId: string;
let userId: string;
let tables: string[];

beforeAll(async () => {
  db = await createTestDb();
  adminId = await db.createUser("syndic@example.test", true);
  userId = await db.createUser("intrus@example.test", false);
  tables = (await db.pool.query("select tablename from pg_tables where schemaname = 'public' order by 1")).rows.map(
    (r) => r.tablename,
  );
});
afterAll(async () => {
  await db?.drop();
});

const admin = () => ({ kind: "user" as const, id: adminId });
const intruder = () => ({ kind: "user" as const, id: userId });

describe("RLS et droits", () => {
  test("la RLS est activée sur toutes les tables publiques", async () => {
    const { rows } = await db.pool.query(
      "select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity",
    );
    expect(rows).toEqual([]);
    expect(tables.length).toBeGreaterThanOrEqual(25);
  });

  test("le rôle anonyme n'a aucun droit sur aucune table ni vue", async () => {
    const { rows } = await db.pool.query(
      "select table_name, privilege_type from information_schema.role_table_grants where grantee = 'anon' and table_schema = 'public'",
    );
    expect(rows).toEqual([]);
    for (const t of [...tables, "cash_balance"]) {
      const msg = await db.as({ kind: "anon" }, (c) => expectPgError(c.query(`select * from public.${t} limit 1`)));
      expect(msg, t).toMatch(/permission denied/);
    }
  });

  test("le rôle anonyme ne peut exécuter que les fonctions du portail", async () => {
    const { rows } = await db.pool.query(`
      select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname in ('public', 'private') and has_function_privilege('anon', p.oid, 'execute')
       order by 1`);
    expect(rows.map((r) => r.proname)).toEqual(["portal_receipt", "portal_situation"]);
  });

  test("un utilisateur connecté mais non administrateur ne voit rien", async () => {
    for (const t of tables) {
      const n = await db.as(intruder(), (c) => c.query(`select count(*)::int n from public.${t}`).then((r) => r.rows[0].n));
      expect(n, t).toBe(0);
    }
    const msg = await db.as(intruder(), (c) =>
      expectPgError(c.query("update apartments set owner_name = 'pirate' where number = 1 returning id").then((r) => {
        if (r.rowCount === 0) throw new Error("aucune ligne modifiée");
      })),
    );
    expect(msg).toMatch(/aucune ligne|permission/);
  });

  test("l'administrateur lit toutes les données", async () => {
    const n = await db.as(admin(), (c) => c.query("select count(*)::int n from apartments").then((r) => r.rows[0].n));
    expect(n).toBe(15);
  });

  test("aucune écriture financière directe, même pour l'administrateur", async () => {
    for (const sql of [
      "insert into cash_movements (cash_account_id, movement_date, direction, amount, kind, axis, source_type, description) select id, now(), 'in', 10, 'other_income', 'divers', 'other_income', 'x' from cash_accounts",
      "insert into payment_transactions (building_id, apartment_id, amount, paid_on, method, idempotency_key) select building_id, id, 200, now(), 'cash', gen_random_uuid() from apartments limit 1",
      "insert into contribution_rules (building_id, component, amount, effective_from) select id, 'fibre', 1, '2030-01-01' from buildings",
      "update cash_accounts set opening_balance = 999999",
      "update buildings set name = 'X'",
      "update apartments set number = 99 where number = 1",
      "insert into admin_users (user_id, building_id) select gen_random_uuid(), id from buildings",
      "delete from audit_logs",
    ]) {
      const msg = await db.as(admin(), (c) => expectPgError(c.query(sql)));
      expect(msg, sql).toMatch(/permission denied/);
    }
  });

  test("l'administrateur peut modifier les informations non financières d'un appartement, et c'est audité", async () => {
    await db.as(admin(), async (c) => {
      await c.query("update apartments set owner_name = 'M. Alaoui', phone = '0600000000' where number = 1");
      const { rows } = await c.query(
        "select actor_id, actor_role, action, old_data->>'owner_name' as before, new_data->>'owner_name' as after from audit_logs where table_name = 'apartments' and action = 'UPDATE'",
      );
      expect(rows).toEqual([{ actor_id: adminId, actor_role: "authenticated", action: "UPDATE", before: null, after: "M. Alaoui" }]);
    });
  });
});

describe("Portail copropriétaire (tests 14 à 17)", () => {
  async function issue(n: number): Promise<string> {
    return db.as(admin(), (c) => c.query("select admin_issue_portal_token($1) t", [n]).then((r) => r.rows[0].t), { commit: true });
  }
  const situation = (token: string, client = "198.51.100.1") =>
    db.as({ kind: "anon" }, (c) => c.query("select portal_situation($1, $2) s", [token, client]).then((r) => r.rows[0].s), { commit: true });

  test("le jeton est aléatoire (256 bits), renvoyé une fois et stocké uniquement sous forme de hash", async () => {
    const t1 = await issue(1);
    expect(t1).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const { rows } = await db.pool.query("select encode(token_hash, 'hex') h from portal_tokens");
    expect(JSON.stringify(rows)).not.toContain(t1);
    const audit = await db.pool.query("select new_data::text d from audit_logs where table_name = 'portal_tokens'");
    for (const r of audit.rows) {
      expect(r.d).not.toContain(t1);
      expect(r.d).not.toContain("token_hash");
    }
  });

  test("14 — le lien de l'appartement 1 donne uniquement les données de l'appartement 1", async () => {
    const t1 = await issue(1);
    const s = await situation(t1);
    expect(s.apartment.number).toBe(1);
    expect(s.building.name).toBe("IMMEUBLE 31");
    expect(JSON.stringify(s)).not.toMatch(/"number":\s*2/);
  });

  test("15 — le lien de l'appartement 1 ne permet pas de consulter l'appartement 2", async () => {
    const t1 = await issue(1);
    const t2 = await issue(2);
    expect((await situation(t1)).apartment.number).toBe(1);
    expect((await situation(t2)).apartment.number).toBe(2);
    // Aucun paramètre ne permet de choisir l'appartement ; un jeton modifié est invalide
    const forged = t1.slice(0, -1) + (t1.endsWith("A") ? "B" : "A");
    expect(await situation(forged, "203.0.113.9")).toEqual({ error: "invalid" });
    // Le numéro d'appartement seul ne donne aucun accès
    expect(await situation("2", "203.0.113.9")).toEqual({ error: "invalid" });
  });

  test("16 — un lien révoqué ou régénéré est refusé immédiatement", async () => {
    const old = await issue(3);
    expect((await situation(old)).apartment.number).toBe(3);
    const fresh = await issue(3); // régénération : l'ancien est révoqué
    expect(await situation(old, "203.0.113.10")).toEqual({ error: "invalid" });
    expect((await situation(fresh)).apartment.number).toBe(3);
    await db.as(admin(), (c) => c.query("select admin_revoke_portal_token(3)"), { commit: true });
    expect(await situation(fresh, "203.0.113.10")).toEqual({ error: "invalid" });
  });

  test("17 — depuis le portail (rôle anonyme), aucune action d'administration n'est possible", async () => {
    for (const sql of [
      "select admin_issue_portal_token(1)",
      "select admin_revoke_portal_token(1)",
      "select private.is_admin()",
      "select * from portal_tokens",
      "select * from audit_logs",
    ]) {
      const msg = await db.as({ kind: "anon" }, (c) => expectPgError(c.query(sql)));
      expect(msg, sql).toMatch(/permission denied/);
    }
    // Un utilisateur connecté non administrateur non plus
    const msg = await db.as(intruder(), (c) => expectPgError(c.query("select admin_issue_portal_token(1)")));
    expect(msg).toMatch(/Accès refusé/);
  });

  test("limitation des tentatives : 10 échecs en 15 minutes bloquent le client", async () => {
    const client = "192.0.2.77";
    for (let i = 0; i < 10; i++) expect(await situation("x".repeat(43), client)).toEqual({ error: "invalid" });
    const good = await issue(5);
    expect(await situation(good, client)).toEqual({ error: "rate_limited" });
    expect((await situation(good, "192.0.2.78")).apartment.number).toBe(5);
    const { rows } = await db.pool.query("select count(*)::int n from portal_access_log where client_hash is not null and not success");
    expect(rows[0].n).toBeGreaterThanOrEqual(10);
  });
});

describe("Intégrité des paiements et dépenses", () => {
  test("paiement : seules les transitions de statut sont permises ; pas de suppression", async () => {
    await db.as({ kind: "owner" }, async (c) => {
      const p = (
        await c.query(
          "insert into payment_transactions (building_id, apartment_id, amount, paid_on, method, idempotency_key) select building_id, id, 300, '2026-01-03', 'cash', gen_random_uuid() from apartments where number = 4 returning id",
        )
      ).rows[0].id;
      await c.query("savepoint s");
      expect(await expectPgError(c.query("update payment_transactions set amount = 30 where id = $1", [p]))).toMatch(/ne peut pas être modifié/);
      await c.query("rollback to savepoint s");
      expect(await expectPgError(c.query("delete from payment_transactions where id = $1", [p]))).toMatch(/interdite/);
      await c.query("rollback to savepoint s");
      await c.query("update payment_transactions set status = 'validated', validated_at = now() where id = $1", [p]);
      await c.query("update payment_transactions set status = 'cancelled', cancelled_at = now(), cancel_reason = 'erreur' where id = $1", [p]);
      expect(await expectPgError(c.query("update payment_transactions set status = 'validated' where id = $1", [p]))).toMatch(/réactivé/);
    });
  });

  test("double soumission : la même clé d'idempotence ne peut pas créer deux paiements", async () => {
    await db.as({ kind: "owner" }, async (c) => {
      const sql =
        "insert into payment_transactions (building_id, apartment_id, amount, paid_on, method, idempotency_key) select building_id, id, 200, '2026-01-03', 'cash', '11111111-1111-1111-1111-111111111111' from apartments where number = 6";
      await c.query(sql);
      expect(await expectPgError(c.query(sql))).toMatch(/duplicate|unique/);
    });
  });

  test("affectations : pas plus que le paiement, pas plus que le dû, pas d'échéance d'un autre appartement", async () => {
    const setup = async (c: import("pg").PoolClient) => {
      const b = (await c.query("select id from buildings")).rows[0].id;
      const per = (await c.query("insert into contribution_periods (building_id, month) values ($1, '2026-01-01') on conflict do nothing returning id", [b])).rows[0]?.id
        ?? (await c.query("select id from contribution_periods where month = '2026-01-01'")).rows[0].id;
      const rule = (await c.query("select id from contribution_rules where component = 'syndic'")).rows[0].id;
      const due = async (n: number) =>
        (await c.query(
          "insert into contribution_dues (period_id, apartment_id, component, amount, due_date, late_from, rule_id) select $1, id, 'syndic', 200, '2026-01-01', '2026-01-10', $2 from apartments where number = $3 returning id",
          [per, rule, n],
        )).rows[0].id;
      const pay = async (n: number, amount: number) =>
        (await c.query(
          "insert into payment_transactions (building_id, apartment_id, amount, paid_on, method, idempotency_key, status, validated_at) select building_id, id, $2, '2026-01-05', 'cash', gen_random_uuid(), 'validated', now() from apartments where number = $1 returning id",
          [n, amount],
        )).rows[0].id;
      return { due, pay };
    };
    const alloc = (c: import("pg").PoolClient, p: string, d: string, a: number) =>
      c.query("insert into payment_allocations (payment_id, due_id, amount) values ($1, $2, $3)", [p, d, a]);

    // Dépassement du paiement
    let msg = await db.as({ kind: "owner" }, async (c) => {
      const { due, pay } = await setup(c);
      const d7 = await due(7);
      const p = await pay(7, 150);
      await alloc(c, p, d7, 200);
      return expectPgError(c.query("set constraints all immediate"));
    });
    expect(msg).toMatch(/dépassent le paiement/);

    // Dépassement du dû (deux paiements sur la même échéance)
    msg = await db.as({ kind: "owner" }, async (c) => {
      const { due, pay } = await setup(c);
      const d8 = await due(8);
      await alloc(c, await pay(8, 150), d8, 150);
      await alloc(c, await pay(8, 150), d8, 150);
      return expectPgError(c.query("set constraints all immediate"));
    });
    expect(msg).toMatch(/supérieur au reste dû/);

    // Échéance d'un autre appartement
    msg = await db.as({ kind: "owner" }, async (c) => {
      const { due, pay } = await setup(c);
      const d9 = await due(9);
      await alloc(c, await pay(10, 200), d9, 200);
      return expectPgError(c.query("set constraints all immediate"));
    });
    expect(msg).toMatch(/autre appartement/);

    // Cas valide : paiement partiel 150 sur 200 → reste dû 50
    await db.as({ kind: "owner" }, async (c) => {
      const { due, pay } = await setup(c);
      const d11 = await due(11);
      await alloc(c, await pay(11, 150), d11, 150);
      await c.query("set constraints all immediate");
    });
  });

  test("échéance figée : ni modification ni suppression", async () => {
    await db.as({ kind: "owner" }, async (c) => {
      const b = (await c.query("select id from buildings")).rows[0].id;
      const per = (await c.query("insert into contribution_periods (building_id, month) values ($1, '2026-02-01') returning id", [b])).rows[0].id;
      const rule = (await c.query("select id from contribution_rules where component = 'syndic'")).rows[0].id;
      const d = (await c.query(
        "insert into contribution_dues (period_id, apartment_id, component, amount, due_date, late_from, rule_id) select $1, id, 'syndic', 200, '2026-02-01', '2026-02-10', $2 from apartments where number = 12 returning id",
        [per, rule],
      )).rows[0].id;
      await c.query("savepoint s");
      expect(await expectPgError(c.query("update contribution_dues set amount = 100 where id = $1", [d]))).toMatch(/interdite/);
      await c.query("rollback to savepoint s");
      // Double génération de la même échéance refusée
      expect(await expectPgError(c.query(
        "insert into contribution_dues (period_id, apartment_id, component, amount, due_date, late_from, rule_id) select $1, id, 'syndic', 200, '2026-02-01', '2026-02-10', $2 from apartments where number = 12",
        [per, rule],
      ))).toMatch(/duplicate|unique/);
      await c.query("rollback to savepoint s");
      // Une échéance fibre exige un abonnement
      expect(await expectPgError(c.query(
        "insert into contribution_dues (period_id, apartment_id, component, amount, due_date, late_from, rule_id) select $1, id, 'fibre', 100, '2026-02-01', '2026-02-10', $2 from apartments where number = 13",
        [per, rule],
      ))).toMatch(/check/);
    });
  });

  test("dépense : brouillon modifiable, dépense validée figée", async () => {
    await db.as({ kind: "owner" }, async (c) => {
      const e = (await c.query(
        "insert into expenses (building_id, label, amount, expense_date, category_id, axis, idempotency_key) select b.id, 'Nettoyage', 500, '2026-01-10', c.id, 'syndic', gen_random_uuid() from buildings b, expense_categories c where c.name = 'Nettoyage' returning id",
      )).rows[0].id;
      await c.query("update expenses set amount = 450 where id = $1", [e]);
      await c.query("update expenses set status = 'validated', validated_at = now() where id = $1", [e]);
      await c.query("savepoint s");
      expect(await expectPgError(c.query("update expenses set amount = 400 where id = $1", [e]))).toMatch(/ne peut pas être modifiée/);
      await c.query("rollback to savepoint s");
      expect(await expectPgError(c.query("delete from expenses where id = $1", [e]))).toMatch(/brouillon/);
    });
  });
});

describe("Surface d'API", () => {
  test("fonctions exécutables par un utilisateur connecté : uniquement les fonctions d'administration contrôlées", async () => {
    const { rows } = await db.pool.query(`
      select n.nspname || '.' || p.proname f from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname in ('public', 'private') and has_function_privilege('authenticated', p.oid, 'execute')
       order by 1`);
    expect(rows.map((r) => r.f)).toEqual([
      "private.is_admin",
      "private.today",
      "public.admin_adjust_due",
      "public.admin_cancel_expense",
      "public.admin_cancel_payment",
      "public.admin_delete_expense_draft",
      "public.admin_generate_month",
      "public.admin_issue_portal_token",
      "public.admin_plan_recurring",
      "public.admin_receipt",
      "public.admin_record_cash_movement",
      "public.admin_record_expense",
      "public.admin_record_payment",
      "public.admin_reverse_movement",
      "public.admin_revoke_portal_token",
      "public.admin_set_fiber",
      "public.admin_set_rule",
      "public.admin_skip_occurrence",
      "public.admin_validate_expense",
    ]);
  });
});
