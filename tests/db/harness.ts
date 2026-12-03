import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import pg from "pg";

const ROOT = path.resolve(__dirname, "../..");
const ADMIN_URL = process.env.TEST_DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/postgres";

export type Role = { kind: "anon" } | { kind: "user"; id: string } | { kind: "owner" };

export interface TestDb {
  pool: pg.Pool;
  name: string;
  /** Exécute fn dans une transaction avec le rôle donné, puis annule tout (sauf commit=true) */
  as<T>(role: Role, fn: (c: pg.PoolClient) => Promise<T>, opts?: { commit?: boolean }): Promise<T>;
  createUser(email: string, admin?: boolean): Promise<string>;
  drop(): Promise<void>;
}

/** Base de données jetable : stub Supabase + toutes les migrations, dans l'ordre */
export async function createTestDb(): Promise<TestDb> {
  const name = `imm31_test_${randomUUID().slice(0, 8)}`;
  const admin = new pg.Client({ connectionString: ADMIN_URL });
  await admin.connect();
  await admin.query(`create database ${name}`);
  await admin.end();

  const url = new URL(ADMIN_URL);
  url.pathname = `/${name}`;
  const pool = new pg.Pool({ connectionString: url.toString(), max: 4 });

  const migrations = readdirSync(path.join(ROOT, "supabase/migrations")).filter((f) => f.endsWith(".sql")).sort();
  const setup = await pool.connect();
  try {
    await setup.query(readFileSync(path.join(ROOT, "supabase/tests/supabase-stub.sql"), "utf8"));
    for (const m of migrations) {
      try {
        await setup.query(readFileSync(path.join(ROOT, "supabase/migrations", m), "utf8"));
      } catch (e) {
        throw new Error(`Migration ${m} : ${(e as Error).message}`);
      }
    }
  } finally {
    setup.release();
  }

  const db: TestDb = {
    pool,
    name,
    async as(role, fn, opts) {
      const c = await pool.connect();
      try {
        await c.query("begin");
        if (role.kind === "anon") {
          await c.query("select set_config('request.jwt.claims', '{\"role\":\"anon\"}', true)");
          await c.query("set local role anon");
        } else if (role.kind === "user") {
          await c.query("select set_config('request.jwt.claims', $1, true)", [
            JSON.stringify({ sub: role.id, role: "authenticated" }),
          ]);
          await c.query("set local role authenticated");
        }
        const r = await fn(c);
        await c.query(opts?.commit ? "commit" : "rollback");
        return r;
      } catch (e) {
        await c.query("rollback").catch(() => {});
        throw e;
      } finally {
        c.release();
      }
    },
    async createUser(email, isAdmin = false) {
      const { rows } = await pool.query("insert into auth.users (email) values ($1) returning id", [email]);
      const id = rows[0].id as string;
      if (isAdmin) {
        await pool.query(
          "insert into public.admin_users (user_id, building_id) select $1, id from public.buildings",
          [id],
        );
      }
      return id;
    },
    async drop() {
      await pool.end();
      const a = new pg.Client({ connectionString: ADMIN_URL });
      await a.connect();
      await a.query(`drop database if exists ${name} with (force)`);
      await a.end();
    },
  };
  return db;
}

/** Attend une erreur PostgreSQL, renvoie son message */
export async function expectPgError(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    return (e as Error).message;
  }
  throw new Error("Une erreur était attendue, mais l'opération a réussi");
}
