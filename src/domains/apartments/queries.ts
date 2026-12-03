import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

export interface ApartmentRow {
  id: string;
  number: number;
  owner_name: string | null;
  phone: string | null;
  status: "owner_occupied" | "rented" | "vacant";
  fiber_active: boolean;
  portal_active: boolean;
}

/** Date du jour à Casablanca (YYYY-MM-DD) */
export function todayCasablanca(d = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Casablanca" }).format(d);
}

export async function listApartments(supabase: SupabaseClient): Promise<ApartmentRow[]> {
  const today = todayCasablanca();
  const [apts, fibers, tokens] = await Promise.all([
    supabase.from("apartments").select("id, number, owner_name, phone, status").order("number"),
    supabase.from("fiber_subscriptions").select("apartment_id, start_date, end_date").lte("start_date", today),
    supabase.from("portal_tokens").select("apartment_id").is("revoked_at", null),
  ]);
  for (const r of [apts, fibers, tokens]) if (r.error) throw new Error(r.error.message);
  const fiberSet = new Set(
    (fibers.data ?? []).filter((f) => !f.end_date || f.end_date > today).map((f) => f.apartment_id as string),
  );
  const tokenSet = new Set((tokens.data ?? []).map((t) => t.apartment_id as string));
  return (apts.data ?? []).map((a) => ({
    ...(a as Omit<ApartmentRow, "fiber_active" | "portal_active">),
    fiber_active: fiberSet.has(a.id),
    portal_active: tokenSet.has(a.id),
  }));
}
