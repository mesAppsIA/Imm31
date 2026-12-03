import { NextResponse } from "next/server";
import { z } from "zod";
import { fetchPortalSituation } from "@/domains/portal/server";
import { PORTAL_COOKIE, PORTAL_COOKIE_MAX_AGE } from "@/domains/portal/token";

export const dynamic = "force-dynamic";

const body = z.object({ token: z.string().max(100) });

/** Échange le jeton (lu dans le fragment #, jamais dans l'URL envoyée au serveur) contre un cookie httpOnly */
export async function POST(req: Request) {
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid" }, { status: 400 });
  const r = await fetchPortalSituation(parsed.data.token);
  if (!r.ok) {
    const status = r.error === "rate_limited" ? 429 : r.error === "unavailable" ? 503 : 401;
    return NextResponse.json({ error: r.error }, { status });
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set(PORTAL_COOKIE, parsed.data.token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: PORTAL_COOKIE_MAX_AGE,
  });
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(PORTAL_COOKIE);
  return res;
}
