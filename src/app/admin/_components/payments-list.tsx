"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { Ban, FileText, Loader2 } from "lucide-react";
import { FormError } from "@/components/status";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cancelPayment } from "@/domains/contributions/actions";
import type { PaymentRow } from "@/domains/contributions/queries";
import { METHOD_LABEL, formatDate } from "@/lib/format";
import { formatMAD } from "@/lib/money";

const receiptNo = (n: number) => `R-${String(n).padStart(6, "0")}`;

export function PaymentsList({ payments, showApartment = false }: { payments: PaymentRow[]; showApartment?: boolean }) {
  if (payments.length === 0) return <p className="px-5 text-sm text-muted-foreground md:px-0">Aucun paiement enregistré.</p>;
  return (
    <ul className="divide-y">
      {payments.map((p) => (
        <PaymentItem key={p.id} p={p} showApartment={showApartment} />
      ))}
    </ul>
  );
}

function PaymentItem({ p, showApartment }: { p: PaymentRow; showApartment: boolean }) {
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const cancelled = p.status === "cancelled";
  return (
    <li className="flex flex-col gap-2 px-5 py-3 md:px-0">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <div className="min-w-0 flex-1">
          <p className={`text-sm font-medium tabular-nums ${cancelled ? "text-muted-foreground line-through" : ""}`}>
            {formatMAD(p.amount)}
            {showApartment && p.apartments && (
              <Link href={`/admin/appartements/${p.apartments.number}`} className="ml-2 font-normal text-muted-foreground hover:underline">
                Appt {p.apartments.number}
              </Link>
            )}
          </p>
          <p className="text-xs text-muted-foreground">
            {formatDate(p.paid_on)} · {METHOD_LABEL[p.method]} · {receiptNo(p.receipt_no)}
            {p.reference ? ` · réf. ${p.reference}` : ""}
          </p>
          {cancelled && <p className="text-xs text-danger">Annulé : {p.cancel_reason}</p>}
        </div>
        <Badge tone={cancelled ? "danger" : "success"}>{cancelled ? "Annulé" : "Validé"}</Badge>
        <div className="flex gap-1">
          <a href={`/api/receipts/${p.id}`} target="_blank" rel="noopener" className={buttonVariants({ size: "sm", variant: "ghost" })}>
            <FileText /> Reçu
          </a>
          {!cancelled && (
            <Button size="sm" variant="ghost" onClick={() => setCancelling((v) => !v)}>
              <Ban /> Annuler
            </Button>
          )}
        </div>
      </div>
      {cancelling && !cancelled && (
        <form
          className="flex flex-col gap-2 rounded-lg bg-danger-soft/40 p-3"
          onSubmit={(e) => {
            e.preventDefault();
            setError(null);
            start(async () => {
              const r = await cancelPayment({ paymentId: p.id, reason });
              if (r.ok) setCancelling(false);
              else setError(r.error);
            });
          }}
        >
          <p className="text-xs">
            L&apos;annulation est définitive : le paiement reste visible, une contrepassation est passée en caisse et les échéances
            concernées redeviennent dues.
          </p>
          <div className="flex flex-wrap gap-2">
            <Input aria-label="Motif d'annulation" placeholder="Motif (obligatoire)" value={reason} onChange={(e) => setReason(e.target.value)} className="min-w-48 flex-1" />
            <Button type="submit" variant="destructive" disabled={pending}>
              {pending && <Loader2 className="animate-spin" />} Confirmer l&apos;annulation
            </Button>
          </div>
          <FormError message={error} />
        </form>
      )}
    </li>
  );
}
