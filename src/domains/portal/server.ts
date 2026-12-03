import "server-only";
import { headers } from "next/headers";
import { createSupabaseAnon } from "@/lib/supabase/server";
import { isPortalTokenFormat } from "./token";

export type PortalSituation = {
  building: { name: string; currency: string };
  apartment: { number: number; owner_name: string | null; fiber_active: boolean };
};
export type PortalResult = { ok: true; data: PortalSituation } | { ok: false; error: "invalid" | "rate_limited" | "unavailable" };

/** Identifiant client utilisé uniquement pour la limitation des tentatives (haché en base) */
export async function clientId(): Promise<string | null> {
  const h = await headers();
  return h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
}

/** Interroge la base avec le rôle anonyme : seule la fonction portal_situation est accessible */
export async function fetchPortalSituation(token: string): Promise<PortalResult> {
  if (!isPortalTokenFormat(token)) return { ok: false, error: "invalid" };
  const { data, error } = await createSupabaseAnon().rpc("portal_situation", {
    p_token: token,
    p_client: await clientId(),
  });
  if (error) return { ok: false, error: "unavailable" };
  const r = data as { error?: "invalid" | "rate_limited" } & Partial<PortalSituation>;
  if (r.error) return { ok: false, error: r.error };
  return { ok: true, data: r as PortalSituation };
}
