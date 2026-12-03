import type { PostgrestError } from "@supabase/supabase-js";

export type ActionResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string };

export const ok = <T>(data: T): ActionResult<T> => ({ ok: true, data });
export const fail = (error: string): ActionResult<never> => ({ ok: false, error });

/**
 * Les fonctions de la base lèvent des messages métier en français (P0001 / 42501 / 23xxx).
 * On les relaie ; tout le reste devient un message générique (pas de détail technique exposé).
 */
export function dbError(error: PostgrestError | null | undefined): string {
  if (!error) return "Erreur inconnue.";
  const code = error.code ?? "";
  if (code === "P0001" || code === "42501" || code.startsWith("23")) {
    if (code === "42501" && /permission denied/i.test(error.message)) return "Action non autorisée.";
    if (code === "23P01") return "Cette période chevauche une période existante.";
    if (code === "23505") return "Cet enregistrement existe déjà.";
    return error.message;
  }
  return "Opération impossible pour le moment. Réessayez.";
}
