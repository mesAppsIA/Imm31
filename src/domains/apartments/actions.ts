"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/domains/auth/session";
import { dbError, fail, ok, type ActionResult } from "@/lib/action";
import { apartmentSchema, type ApartmentInput } from "./schema";

const numberSchema = z.coerce.number().int().min(1).max(15);

export async function updateApartment(input: ApartmentInput): Promise<ActionResult> {
  const parsed = apartmentSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Saisie invalide.");
  const { number, ...fields } = parsed.data;
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase.from("apartments").update(fields).eq("number", number).select("id");
  if (error) return fail(dbError(error));
  if (!data?.length) return fail("Appartement introuvable.");
  revalidatePath("/admin", "layout");
  return ok(undefined);
}

/** Le jeton n'est renvoyé qu'une seule fois : il n'est ni stocké en clair ni journalisé */
export async function issuePortalLink(apartment: number): Promise<ActionResult<{ token: string }>> {
  const n = numberSchema.safeParse(apartment);
  if (!n.success) return fail("Appartement invalide.");
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase.rpc("admin_issue_portal_token", { p_apartment_number: n.data });
  if (error) return fail(dbError(error));
  revalidatePath("/admin", "layout");
  return ok({ token: data as string });
}

export async function revokePortalLink(apartment: number): Promise<ActionResult> {
  const n = numberSchema.safeParse(apartment);
  if (!n.success) return fail("Appartement invalide.");
  const { supabase } = await requireAdmin();
  const { error } = await supabase.rpc("admin_revoke_portal_token", { p_apartment_number: n.data });
  if (error) return fail(dbError(error));
  revalidatePath("/admin", "layout");
  return ok(undefined);
}
