import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServer } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** Consultation d'un justificatif : URL signée de 60 secondes, jamais d'URL publique */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) return new Response("Introuvable", { status: 404 });
  const supabase = await createSupabaseServer();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return new Response("Non autorisé", { status: 401 });
  const { data: doc } = await supabase.from("documents").select("storage_path").eq("id", id.data).is("deleted_at", null).maybeSingle();
  if (!doc) return new Response("Introuvable", { status: 404 });
  const { data, error } = await supabase.storage.from("documents").createSignedUrl(doc.storage_path, 60);
  if (error || !data) return new Response("Introuvable", { status: 404 });
  const res = NextResponse.redirect(data.signedUrl, 302);
  res.headers.set("Cache-Control", "private, no-store");
  return res;
}
