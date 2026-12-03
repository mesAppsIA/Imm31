import "server-only";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { COMPONENT_LABEL, METHOD_LABEL, formatDate, formatMonth, type Component, type PaymentMethod } from "@/lib/format";
import { formatMAD } from "@/lib/money";

export interface ReceiptData {
  receipt_no: number;
  status: "pending" | "validated" | "cancelled";
  paid_on: string;
  amount: number | string;
  method: PaymentMethod;
  reference: string | null;
  validated_at: string | null;
  cancelled_at: string | null;
  building: string;
  apartment_number: number;
  owner_name: string | null;
  allocations: { month: string; component: Component; amount: number | string }[];
  unallocated: number | string;
}

export const receiptNumber = (n: number) => `R-${String(n).padStart(6, "0")}`;

const NAVY = rgb(0.09, 0.13, 0.27);
const GREY = rgb(0.42, 0.45, 0.5);
const LINE = rgb(0.88, 0.89, 0.91);
const RED = rgb(0.75, 0.15, 0.15);

/** Les polices standard PDF (WinAnsi) ne couvrent pas tous les caractères : on remplace les autres */
const safe = (s: string) => s.replace(/[  ]/g, " ").replace(/[^\x20-\x7e -ÿ€’—–]/g, "?");

export async function buildReceiptPdf(r: ReceiptData): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Reçu ${receiptNumber(r.receipt_no)}`);
  pdf.setAuthor(r.building);
  pdf.setCreator("Syndic IMMEUBLE 31");
  const page = pdf.addPage([595.28, 841.89]); // A4
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const M = 56;
  const W = page.getWidth() - 2 * M;
  let y = page.getHeight() - M;

  const text = (s: string, x: number, size = 10, f = font, color = NAVY) => page.drawText(safe(s), { x, y, size, font: f, color });
  const right = (s: string, xRight: number, size = 10, f = font, color = NAVY) =>
    page.drawText(safe(s), { x: xRight - f.widthOfTextAtSize(safe(s), size), y, size, font: f, color });
  const rule = () => page.drawLine({ start: { x: M, y }, end: { x: M + W, y }, thickness: 0.7, color: LINE });

  page.drawRectangle({ x: M, y: y - 26, width: 34, height: 34, color: NAVY });
  page.drawText("31", { x: M + 7, y: y - 15, size: 15, font: bold, color: rgb(1, 1, 1) });
  y -= 6;
  text(r.building, M + 46, 13, bold);
  right("REÇU DE PAIEMENT", M + W, 13, bold);
  y -= 16;
  text("Syndic de copropriété", M + 46, 9, font, GREY);
  right(receiptNumber(r.receipt_no), M + W, 10, font, GREY);
  y -= 36;
  rule();
  y -= 26;

  const rows: [string, string][] = [
    ["Appartement", `N° ${r.apartment_number}${r.owner_name ? ` — ${r.owner_name}` : ""}`],
    ["Date du paiement", formatDate(r.paid_on)],
    ["Mode de paiement", METHOD_LABEL[r.method]],
    ...(r.reference ? ([["Référence", r.reference]] as [string, string][]) : []),
  ];
  for (const [k, v] of rows) {
    text(k, M, 10, font, GREY);
    text(v, M + 150, 10, bold);
    y -= 18;
  }
  y -= 8;
  page.drawRectangle({ x: M, y: y - 14, width: W, height: 40, color: rgb(0.95, 0.96, 0.98) });
  y += 2;
  text("Montant reçu", M + 14, 11, font, GREY);
  right(formatMAD(r.amount), M + W - 14, 16, bold);
  y -= 50;

  text("Affectation", M, 11, bold);
  y -= 8;
  rule();
  y -= 16;
  if (r.allocations.length === 0) {
    text("Aucune échéance couverte (avance).", M, 10, font, GREY);
    y -= 16;
  }
  for (const a of r.allocations) {
    text(`${COMPONENT_LABEL[a.component]} — ${formatMonth(a.month)}`, M, 10);
    right(formatMAD(a.amount), M + W, 10);
    y -= 16;
  }
  if (Number(r.unallocated) > 0) {
    text("Avance (sera affectée aux prochaines échéances)", M, 10);
    right(formatMAD(r.unallocated), M + W, 10);
    y -= 16;
  }
  y -= 2;
  rule();
  y -= 16;
  text("Total", M, 10, bold);
  right(formatMAD(r.amount), M + W, 10, bold);

  if (r.status === "cancelled") {
    y -= 50;
    text(`PAIEMENT ANNULÉ${r.cancelled_at ? ` LE ${formatDate(r.cancelled_at)}` : ""} — CE REÇU N'EST PLUS VALABLE`, M, 11, bold, RED);
  }

  y = M + 20;
  page.drawLine({ start: { x: M, y: y + 14 }, end: { x: M + W, y: y + 14 }, thickness: 0.7, color: LINE });
  text(
    `Paiement validé par le syndic${r.validated_at ? ` le ${formatDate(r.validated_at)}` : ""}. Document généré automatiquement.`,
    M,
    8,
    font,
    GREY,
  );
  return pdf.save();
}

export function pdfResponse(bytes: Uint8Array, filename: string): Response {
  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${filename}"`,
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}
