"use client";
import { useState, useTransition } from "react";
import { Ban, Check, Loader2, Paperclip, Trash2 } from "lucide-react";
import { FormError } from "@/components/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cancelExpense, deleteExpenseDraft, validateExpense } from "@/domains/finance/actions";
import type { ExpenseRow } from "@/domains/finance/queries";
import { METHOD_LABEL, formatDate, type PaymentMethod } from "@/lib/format";
import { formatMAD } from "@/lib/money";
import { UploadDocument } from "./upload-document";

const AXIS: Record<string, string> = { syndic: "Syndic", fibre: "Fibre", travaux: "Travaux", divers: "Divers" };
const STATUS = {
  draft: { label: "Brouillon", tone: "warning" as const },
  validated: { label: "Validée", tone: "success" as const },
  cancelled: { label: "Annulée", tone: "danger" as const },
};

export function ExpenseList({ expenses, docs }: { expenses: ExpenseRow[]; docs: Record<string, { id: string; name: string }[]> }) {
  if (!expenses.length) return <p className="px-5 text-sm text-muted-foreground md:px-0">Aucune dépense ce mois-ci.</p>;
  return (
    <ul className="divide-y">
      {expenses.map((e) => (
        <ExpenseItem key={e.id} e={e} docs={docs[e.id] ?? []} />
      ))}
    </ul>
  );
}

function ExpenseItem({ e, docs }: { e: ExpenseRow; docs: { id: string; name: string }[] }) {
  const [mode, setMode] = useState<"cancel" | "upload" | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (!r.ok) setError(r.error ?? "Erreur");
      else setMode(null);
    });
  const s = STATUS[e.status];
  return (
    <li className="flex flex-col gap-2 px-5 py-3 md:px-0">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <div className="min-w-0 flex-1">
          <p className={`text-sm font-medium ${e.status === "cancelled" ? "text-muted-foreground line-through" : ""}`}>
            {e.label} <span className="tabular-nums">· {formatMAD(e.amount)}</span>
          </p>
          <p className="text-xs text-muted-foreground">
            {formatDate(e.expense_date)} · {e.expense_categories?.name} · {AXIS[e.axis]} · {METHOD_LABEL[e.method as PaymentMethod]}
            {e.suppliers ? ` · ${e.suppliers.name}` : ""}
            {e.reference ? ` · réf. ${e.reference}` : ""}
            {e.recurring_occurrence_id ? " · récurrente" : ""}
          </p>
          {e.comment && <p className="text-xs text-muted-foreground">{e.comment}</p>}
          {e.status === "cancelled" && <p className="text-xs text-danger">Annulée : {e.cancel_reason}</p>}
          {docs.length > 0 && (
            <p className="flex flex-wrap gap-2 pt-1 text-xs">
              {docs.map((d) => (
                <a key={d.id} href={`/api/documents/${d.id}`} target="_blank" rel="noopener" className="flex items-center gap-1 text-primary hover:underline">
                  <Paperclip className="size-3" /> {d.name}
                </a>
              ))}
            </p>
          )}
        </div>
        <Badge tone={s.tone}>{s.label}</Badge>
        <div className="flex flex-wrap gap-1">
          <Button size="sm" variant="ghost" onClick={() => setMode(mode === "upload" ? null : "upload")}>
            <Paperclip /> Justificatif
          </Button>
          {e.status === "draft" && (
            <>
              <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => validateExpense(e.id))}>
                {pending ? <Loader2 className="animate-spin" /> : <Check />} Valider
              </Button>
              <Button size="sm" variant="ghost" disabled={pending} onClick={() => confirm("Supprimer ce brouillon ?") && run(() => deleteExpenseDraft(e.id))}>
                <Trash2 /> Supprimer
              </Button>
            </>
          )}
          {e.status === "validated" && (
            <Button size="sm" variant="ghost" onClick={() => setMode(mode === "cancel" ? null : "cancel")}>
              <Ban /> Annuler
            </Button>
          )}
        </div>
      </div>
      {mode === "upload" && <UploadDocument entityId={e.id} onDone={() => setMode(null)} />}
      {mode === "cancel" && (
        <form
          className="flex flex-col gap-2 rounded-lg bg-danger-soft/40 p-3"
          onSubmit={(ev) => {
            ev.preventDefault();
            run(() => cancelExpense(e.id, reason));
          }}
        >
          <p className="text-xs">La dépense reste visible ; la caisse est recréditée par une contrepassation.</p>
          <div className="flex flex-wrap gap-2">
            <Input aria-label="Motif d'annulation" placeholder="Motif (obligatoire)" value={reason} onChange={(ev) => setReason(ev.target.value)} className="min-w-48 flex-1" />
            <Button type="submit" variant="destructive" disabled={pending}>
              {pending && <Loader2 className="animate-spin" />} Confirmer l&apos;annulation
            </Button>
          </div>
        </form>
      )}
      <FormError message={error} />
    </li>
  );
}
