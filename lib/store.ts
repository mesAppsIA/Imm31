import "server-only";
import { promises as fs } from "node:fs";
import path from "node:path";
import { defaultData } from "./defaults";
import type { AppData, Stored } from "./types";

const ROW_ID = 1;
const SB_URL = process.env.SUPABASE_URL?.replace(/\/$/, "");
const SB_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const useSupabase = !!(SB_URL && SB_KEY);
const FILE = process.env.DATA_FILE || path.join(/* turbopackIgnore: true */ process.cwd(), "data", "db.json");

export class ConflictError extends Error {}

/** Complète les données anciennes avec les champs ajoutés depuis */
function normalize(data: Partial<AppData>): AppData {
  const d = defaultData();
  return {
    ...d,
    ...data,
    settings: { ...d.settings, ...(data.settings ?? {}) },
  } as AppData;
}

function sbHeaders(extra: Record<string, string> = {}) {
  return {
    apikey: SB_KEY!,
    Authorization: `Bearer ${SB_KEY}`,
    "Content-Type": "application/json",
    ...extra,
  };
}

async function sbRead(): Promise<Stored | null> {
  const r = await fetch(`${SB_URL}/rest/v1/syndic_state?id=eq.${ROW_ID}&select=version,data`, {
    headers: sbHeaders(),
    cache: "no-store",
  });
  if (!r.ok) throw new Error(`Supabase: ${r.status} ${await r.text()}`);
  const rows = (await r.json()) as Stored[];
  return rows[0] ?? null;
}

async function sbInsert(s: Stored) {
  const r = await fetch(`${SB_URL}/rest/v1/syndic_state`, {
    method: "POST",
    headers: sbHeaders({ Prefer: "return=minimal" }),
    body: JSON.stringify({ id: ROW_ID, version: s.version, data: s.data }),
  });
  if (r.status === 409) throw new ConflictError();
  if (!r.ok) throw new Error(`Supabase: ${r.status} ${await r.text()}`);
}

/** Mise à jour atomique conditionnée par la version (verrou optimiste) */
async function sbUpdate(expected: number, s: Stored) {
  const r = await fetch(`${SB_URL}/rest/v1/syndic_state?id=eq.${ROW_ID}&version=eq.${expected}`, {
    method: "PATCH",
    headers: sbHeaders({ Prefer: "return=representation" }),
    body: JSON.stringify({ version: s.version, data: s.data, updated_at: new Date().toISOString() }),
  });
  if (!r.ok) throw new Error(`Supabase: ${r.status} ${await r.text()}`);
  const rows = (await r.json()) as unknown[];
  if (rows.length === 0) throw new ConflictError();
}

async function fileRead(): Promise<Stored | null> {
  try {
    return JSON.parse(await fs.readFile(FILE, "utf8")) as Stored;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw e;
  }
}

async function fileWrite(s: Stored) {
  await fs.mkdir(path.dirname(FILE), { recursive: true });
  const tmp = `${FILE}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(s, null, 1));
  await fs.rename(tmp, FILE);
}

let fileLock: Promise<unknown> = Promise.resolve();

export async function load(): Promise<Stored> {
  const s = useSupabase ? await sbRead() : await fileRead();
  if (s) return { version: s.version, data: normalize(s.data) };
  const fresh: Stored = { version: 0, data: defaultData() };
  try {
    if (useSupabase) await sbInsert(fresh);
    else await fileWrite(fresh);
  } catch (e) {
    if (!(e instanceof ConflictError)) throw e;
    return load();
  }
  return fresh;
}

export async function save(expectedVersion: number, data: AppData): Promise<Stored> {
  const next: Stored = { version: expectedVersion + 1, data: normalize(data) };
  if (useSupabase) {
    await sbUpdate(expectedVersion, next);
    return next;
  }
  const run = fileLock.then(async () => {
    const cur = await fileRead();
    if ((cur?.version ?? 0) !== expectedVersion) throw new ConflictError();
    await fileWrite(next);
    return next;
  });
  fileLock = run.catch(() => undefined);
  return run;
}

export const storageMode = useSupabase ? "supabase" : "fichier local";
