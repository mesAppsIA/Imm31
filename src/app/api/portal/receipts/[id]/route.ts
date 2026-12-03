import { cookies } from "next/headers";
import { z } from "zod";
import { createSupabaseAnon } from "@/lib/supabase/server";
import { clientId } from "@/domains/portal/server";
import { PORTAL_COOKIE, isPortalTokenFormat } from "@/domains/portal/token";
import { buildReceiptPdf, pdfResponse, receiptNumber, type ReceiptData } from "@/domains/receipts/pdf";

export const dynamic = "force-dynamic";

/** Reçu PDF côté copropriétaire : limité aux paiements validés de l'appartement du lien */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = z.uuid().safeParse((await params).id);
  const token = (await cookies()).get(PORTAL_COOKIE)?.value;
  if (!id.success || !token || !isPortalTokenFormat(token)) return new Response("Introuvable", { status: 404 });
  const { data, error } = await createSupabaseAnon().rpc("portal_receipt", {
    p_token: token,
    p_payment_id: id.data,
    p_client: await clientId(),
  });
  if (error) return new Response("Service indisponible", { status: 503 });
  const r = data as ReceiptData & { error?: string };
  if (r.error === "rate_limited") return new Response("Trop de tentatives", { status: 429 });
  if (r.error) return new Response("Introuvable", { status: 404 });
  return pdfResponse(await buildReceiptPdf(r), `${receiptNumber(r.receipt_no)}.pdf`);
}
