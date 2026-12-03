import { z } from "zod";
import { createSupabaseServer } from "@/lib/supabase/server";
import { buildReceiptPdf, pdfResponse, receiptNumber, type ReceiptData } from "@/domains/receipts/pdf";

export const dynamic = "force-dynamic";

/** Reçu PDF côté syndic : la fonction admin_receipt vérifie elle-même le rôle administrateur */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) return new Response("Introuvable", { status: 404 });
  const supabase = await createSupabaseServer();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return new Response("Non autorisé", { status: 401 });
  const { data, error } = await supabase.rpc("admin_receipt", { p_payment_id: id.data });
  if (error) return new Response("Non autorisé", { status: 403 });
  if (!data) return new Response("Introuvable", { status: 404 });
  const r = data as ReceiptData;
  return pdfResponse(await buildReceiptPdf(r), `${receiptNumber(r.receipt_no)}.pdf`);
}
