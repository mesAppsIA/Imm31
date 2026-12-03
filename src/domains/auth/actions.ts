"use server";
import { redirect } from "next/navigation";
import { createSupabaseServer } from "@/lib/supabase/server";
import { loginSchema, passwordSchema, type LoginInput, type PasswordInput } from "./schema";
import { requireAdmin } from "./session";

export type ActionResult = { ok: true } | { ok: false; error: string };

const GENERIC_ERROR = "E-mail ou mot de passe incorrect.";

export async function signIn(input: LoginInput): Promise<ActionResult> {
  const parsed = loginSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: GENERIC_ERROR };

  const supabase = await createSupabaseServer();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error || !data.user) {
    if (error?.status === 429) return { ok: false, error: "Trop de tentatives. Réessayez dans quelques minutes." };
    return { ok: false, error: GENERIC_ERROR };
  }

  // Un compte Supabase valide ne suffit pas : il doit être déclaré administrateur
  const { data: admin } = await supabase.from("admin_users").select("user_id").eq("user_id", data.user.id).maybeSingle();
  if (!admin) {
    await supabase.auth.signOut();
    return { ok: false, error: "Ce compte n'a pas accès à l'espace syndic." };
  }
  return { ok: true };
}

export async function signOut() {
  const supabase = await createSupabaseServer();
  await supabase.auth.signOut();
  redirect("/login");
}

/** Changement de mot de passe : le mot de passe actuel est revérifié avant toute modification */
export async function changePassword(input: PasswordInput): Promise<ActionResult> {
  const parsed = passwordSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Saisie invalide." };
  const { supabase, user } = await requireAdmin();
  if (!user.email) return { ok: false, error: "Compte sans e-mail." };
  const check = await supabase.auth.signInWithPassword({ email: user.email, password: parsed.data.current });
  if (check.error) {
    if (check.error.status === 429) return { ok: false, error: "Trop de tentatives. Réessayez dans quelques minutes." };
    return { ok: false, error: "Mot de passe actuel incorrect." };
  }
  const { error } = await supabase.auth.updateUser({ password: parsed.data.next });
  if (error) {
    if (error.code === "weak_password") return { ok: false, error: "Mot de passe trop faible." };
    return { ok: false, error: "Le mot de passe n'a pas pu être modifié." };
  }
  return { ok: true };
}
