import { randomUUID } from "node:crypto";
import { z } from "zod";
import { createSupabaseServer } from "@/lib/supabase/server";
import { MAX_DOCUMENT_BYTES, detectDocument, safeFileName } from "@/domains/finance/documents";

export const dynamic = "force-dynamic";

const ENTITY_TABLE = { expense: "expenses" } as const;

/** Dépôt d'un justificatif (administrateur). Les politiques RLS / Storage vérifient le rôle côté base. */
export async function POST(req: Request) {
  const supabase = await createSupabaseServer();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return Response.json({ error: "Non autorisé." }, { status: 401 });

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  const entityType = z.enum(["expense"]).safeParse(form?.get("entityType"));
  const entityId = z.uuid().safeParse(form?.get("entityId"));
  if (!(file instanceof File) || !entityType.success || !entityId.success) {
    return Response.json({ error: "Requête invalide." }, { status: 400 });
  }
  if (file.size <= 0 || file.size > MAX_DOCUMENT_BYTES) {
    return Response.json({ error: "Fichier vide ou trop volumineux (4 Mo maximum)." }, { status: 413 });
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = detectDocument(bytes);
  if (!kind) return Response.json({ error: "Format refusé : PDF, JPEG, PNG, WebP ou HEIC uniquement." }, { status: 415 });

  // L'entité doit exister et être visible (RLS administrateur)
  const { data: entity } = await supabase.from(ENTITY_TABLE[entityType.data]).select("id, building_id").eq("id", entityId.data).maybeSingle();
  if (!entity) return Response.json({ error: "Élément introuvable." }, { status: 404 });

  const path = `${entityType.data}/${entityId.data}/${randomUUID()}.${kind.ext}`;
  const up = await supabase.storage.from("documents").upload(path, bytes, { contentType: kind.mime, upsert: false });
  if (up.error) return Response.json({ error: "Dépôt refusé." }, { status: 403 });

  const { data, error } = await supabase
    .from("documents")
    .insert({
      building_id: entity.building_id,
      entity_type: entityType.data,
      entity_id: entityId.data,
      storage_path: path,
      file_name: safeFileName(file.name),
      mime_type: kind.mime,
      size_bytes: file.size,
      uploaded_by: auth.user.id,
    })
    .select("id")
    .single();
  if (error) return Response.json({ error: "Enregistrement du justificatif refusé." }, { status: 403 });
  return Response.json({ id: data.id });
}
