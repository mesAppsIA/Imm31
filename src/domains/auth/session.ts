import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createSupabaseServer } from "@/lib/supabase/server";

/** Vérifie côté serveur que la requête provient de l'administrateur. À appeler dans chaque page admin. */
export const requireAdmin = cache(async () => {
  const supabase = await createSupabaseServer();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) redirect("/login");
  const { data: admin } = await supabase
    .from("admin_users")
    .select("user_id, display_name")
    .eq("user_id", data.user.id)
    .maybeSingle();
  if (!admin) redirect("/login?e=forbidden");
  return { supabase, user: data.user, admin };
});
