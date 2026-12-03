import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

export const SESSION_COOKIE = "imm31_session";
const SESSION_DAYS = 30;

const DEV_PASSWORD = "admin";

export function adminPassword(): string {
  const p = process.env.ADMIN_PASSWORD;
  if (p) return p;
  if (process.env.NODE_ENV === "production") throw new Error("ADMIN_PASSWORD doit être défini en production");
  return DEV_PASSWORD;
}

function secret(): string {
  return process.env.APP_SECRET || `imm31:${adminPassword()}`;
}

function sign(value: string): string {
  return createHmac("sha256", secret()).update(value).digest("base64url");
}

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

export function checkPassword(input: string): boolean {
  return safeEqual(sign(`pw:${input}`), sign(`pw:${adminPassword()}`));
}

export function createSession(): { value: string; maxAge: number } {
  const maxAge = SESSION_DAYS * 86400;
  const exp = String(Date.now() + maxAge * 1000);
  return { value: `${exp}.${sign(`session:${exp}`)}`, maxAge };
}

export function verifySession(value: string | undefined): boolean {
  if (!value) return false;
  const [exp, sig] = value.split(".");
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  return safeEqual(sig, sign(`session:${exp}`));
}

export async function isAdmin(): Promise<boolean> {
  const jar = await cookies();
  return verifySession(jar.get(SESSION_COOKIE)?.value);
}

/** Jeton du lien personnel d'un appartement */
export function aptToken(num: number): string {
  return sign(`apt:${num}`).slice(0, 12);
}

export function verifyAptToken(num: number, token: string | undefined): boolean {
  return !!token && safeEqual(token, aptToken(num));
}

export function aptLinks(count: number): Record<number, string> {
  const r: Record<number, string> = {};
  for (let n = 1; n <= count; n++) r[n] = `/appart/${n}?k=${aptToken(n)}`;
  return r;
}

export const usingDevPassword = () => !process.env.ADMIN_PASSWORD && process.env.NODE_ENV !== "production";
