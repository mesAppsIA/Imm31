"use client";
import { Fragment, useState, useTransition } from "react";
import { Loader2, SlidersHorizontal } from "lucide-react";
import { DueStatusBadge, FormError } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { adjustDue } from "@/domains/contributions/actions";
import type { DueRow } from "@/domains/contributions/queries";
import { COMPONENT_LABEL, formatMonth } from "@/lib/format";
import { formatMAD } from "@/lib/money";

export function DuesTable({ dues }: { dues: DueRow[] }) {
  const [openId, setOpenId] = useState<string | null>(null);
  if (dues.length === 0) return <p className="px-5 text-sm text-muted-foreground md:px-0">Aucune échéance générée pour le moment.</p>;
  return (
    <Table>
      <THead>
        <tr>
          <TH>Mois</TH>
          <TH>Nature</TH>
          <TH className="text-right">Dû</TH>
          <TH className="text-right">Payé</TH>
          <TH className="text-right">Reste</TH>
          <TH>Statut</TH>
          <TH><span className="sr-only">Actions</span></TH>
        </tr>
      </THead>
      <TBody>
        {dues.map((d) => (
          <Fragment key={d.due_id}>
            <TR>
              <TD className="whitespace-nowrap capitalize">{formatMonth(d.month)}</TD>
              <TD>{COMPONENT_LABEL[d.component]}</TD>
              <TD className="text-right tabular-nums">
                {formatMAD(d.amount_due)}
                {Number(d.adjustments) !== 0 && <span className="block text-xs text-muted-foreground">régul. {formatMAD(d.adjustments)}</span>}
              </TD>
              <TD className="text-right tabular-nums">{formatMAD(d.paid)}</TD>
              <TD className="text-right font-medium tabular-nums">{formatMAD(d.remaining)}</TD>
              <TD>
                <DueStatusBadge status={d.status} />
              </TD>
              <TD className="text-right">
                <Button size="icon" variant="ghost" aria-label="Régulariser" onClick={() => setOpenId(openId === d.due_id ? null : d.due_id)}>
                  <SlidersHorizontal />
                </Button>
              </TD>
            </TR>
            {openId === d.due_id && (
              <tr>
                <td colSpan={7} className="bg-muted/30 px-3 py-3">
                  <AdjustForm dueId={d.due_id} onDone={() => setOpenId(null)} />
                </td>
              </tr>
            )}
          </Fragment>
        ))}
      </TBody>
    </Table>
  );
}

function AdjustForm({ dueId, onDone }: { dueId: string; onDone: () => void }) {
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        start(async () => {
          const r = await adjustDue({ dueId, amount, reason });
          if (r.ok) onDone();
          else setError(r.error);
        });
      }}
    >
      <p className="text-xs text-muted-foreground">Régularisation : montant négatif pour une remise, positif pour une majoration. Motif obligatoire.</p>
      <div className="flex flex-wrap gap-2">
        <Input aria-label="Montant de la régularisation" placeholder="-50" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className="w-28" />
        <Input aria-label="Motif" placeholder="Motif (ex. remise décidée en AG)" value={reason} onChange={(e) => setReason(e.target.value)} className="min-w-48 flex-1" />
        <Button type="submit" size="default" disabled={pending}>
          {pending && <Loader2 className="animate-spin" />} Valider
        </Button>
      </div>
      <FormError message={error} />
    </form>
  );
}
