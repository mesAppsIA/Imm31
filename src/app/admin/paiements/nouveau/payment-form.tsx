"use client";
import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { CheckCircle2, FileText, Loader2 } from "lucide-react";
import { DueStatusBadge, FormError } from "@/components/status";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { recordPayment } from "@/domains/contributions/actions";
import { previewAllocation, sortDues } from "@/domains/contributions/allocation";
import { COMPONENT_LABEL, METHOD_LABEL, formatMonth, type Component, type DueStatus } from "@/lib/format";
import { formatCents, toCents, toDecimal, type Cents } from "@/lib/money";

interface Due {
  due_id: string;
  apartment: number;
  month: string;
  component: Component;
  remaining: string;
  status: DueStatus;
}

const formSchema = z.object({
  apartment: z.string().regex(/^(?:[1-9]|1[0-5])$/, "Choisissez un appartement"),
  amount: z.string().trim().regex(/^\d+(?:[.,]\d{1,2})?$/, "Montant invalide (ex. 300 ou 150,50)").refine((v) => Number(v.replace(",", ".")) > 0, "Montant positif requis"),
  paidOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date invalide"),
  method: z.enum(["cash", "transfer", "cheque", "deposit", "other"]),
  reference: z.string().max(120),
  note: z.string().max(500),
});
type FormValues = z.infer<typeof formSchema>;

const safeCents = (v: string): Cents | null => {
  try {
    return toCents(v);
  } catch {
    return null;
  }
};

export function PaymentForm({
  today,
  initialApartment,
  openDues,
  apartments,
}: {
  today: string;
  initialApartment?: number;
  openDues: Due[];
  apartments: { number: number; owner: string | null; credit: string }[];
}) {
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [manual, setManual] = useState(false);
  const [manualAmounts, setManualAmounts] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ id: string; receipt: number; duplicate: boolean } | null>(null);
  const [pending, start] = useTransition();

  const { register, handleSubmit, control, formState, reset } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { apartment: initialApartment ? String(initialApartment) : "", amount: "", paidOn: today, method: "cash", reference: "", note: "" },
  });
  const apt = Number(useWatch({ control, name: "apartment" }));
  const amountStr = useWatch({ control, name: "amount" });

  const dues = useMemo(() => sortDues(openDues.filter((d) => d.apartment === apt)), [openDues, apt]);
  const amountCents = safeCents(amountStr ?? "");
  const explicit = manual
    ? Object.entries(manualAmounts)
        .map(([due_id, v]) => ({ due_id, cents: safeCents(v) }))
        .filter((l): l is { due_id: string; cents: Cents } => l.cents !== null && l.cents > 0)
    : [];
  const preview =
    amountCents && amountCents > 0
      ? previewAllocation(
          dues.map((d) => ({ due_id: d.due_id, month: d.month, component: d.component, remainingCents: toCents(d.remaining) })),
          amountCents,
          explicit,
        )
      : null;
  const allocated = new Map(preview?.lines.map((l) => [l.due_id, l.cents]) ?? []);
  const owner = apartments.find((a) => a.number === apt);

  const onSubmit = handleSubmit((v) => {
    setError(null);
    if (manual && preview?.errors.length) return setError(preview.errors[0] ?? null);
    start(async () => {
      const r = await recordPayment({
        apartment: Number(v.apartment),
        amount: v.amount,
        paidOn: v.paidOn,
        method: v.method,
        reference: v.reference || undefined,
        note: v.note || undefined,
        idempotencyKey: key,
        allocations: manual ? explicit.map((l) => ({ due_id: l.due_id, amount: toDecimal(l.cents) })) : undefined,
      });
      if (r.ok) setDone({ id: r.data.paymentId, receipt: r.data.receiptNo, duplicate: r.data.duplicate });
      else setError(r.error);
    });
  });

  if (done) {
    return (
      <div className="flex flex-col items-start gap-4" role="status">
        <p className="flex items-center gap-2 text-sm font-medium text-success">
          <CheckCircle2 className="size-5" />
          {done.duplicate ? "Ce paiement avait déjà été enregistré (aucun doublon créé)." : "Paiement enregistré et validé."} Reçu R-
          {String(done.receipt).padStart(6, "0")}
        </p>
        <div className="flex flex-wrap gap-2">
          <a href={`/api/receipts/${done.id}`} target="_blank" rel="noopener" className={buttonVariants({ variant: "outline" })}>
            <FileText /> Ouvrir le reçu PDF
          </a>
          <Link href={`/admin/appartements/${apt}`} className={buttonVariants({ variant: "outline" })}>
            Voir l&apos;appartement {apt}
          </Link>
          <Button
            onClick={() => {
              reset({ apartment: "", amount: "", paidOn: today, method: "cash", reference: "", note: "" });
              setManualAmounts({});
              setManual(false);
              setKey(crypto.randomUUID());
              setDone(null);
            }}
          >
            Nouveau paiement
          </Button>
        </div>
      </div>
    );
  }

  const e = formState.errors;
  return (
    <form onSubmit={onSubmit} className="grid gap-6 lg:grid-cols-[1fr_1.2fr]" noValidate>
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <Label htmlFor="apartment">Appartement</Label>
          <Select id="apartment" aria-invalid={!!e.apartment} {...register("apartment")}>
            <option value="">Choisir…</option>
            {apartments.map((a) => (
              <option key={a.number} value={a.number}>
                {a.number}
                {a.owner ? ` — ${a.owner}` : ""}
              </option>
            ))}
          </Select>
          {e.apartment && <p className="text-xs text-danger">{e.apartment.message}</p>}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-2">
            <Label htmlFor="amount">Montant (DH)</Label>
            <Input id="amount" inputMode="decimal" placeholder="300" aria-invalid={!!e.amount} {...register("amount")} />
            {e.amount && <p className="text-xs text-danger">{e.amount.message}</p>}
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="paidOn">Date</Label>
            <Input id="paidOn" type="date" max={today} aria-invalid={!!e.paidOn} {...register("paidOn")} />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-2">
            <Label htmlFor="method">Mode</Label>
            <Select id="method" {...register("method")}>
              {Object.entries(METHOD_LABEL).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="reference">Référence</Label>
            <Input id="reference" placeholder="N° chèque, virement…" {...register("reference")} />
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="note">Note</Label>
          <Input id="note" {...register("note")} />
        </div>
        <FormError message={error} />
        <Button type="submit" size="lg" disabled={pending} className="w-full sm:w-fit">
          {pending && <Loader2 className="animate-spin" />} Valider le paiement
        </Button>
      </div>

      <div className="flex flex-col gap-3 rounded-xl border bg-muted/30 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-medium">Affectation</p>
          {apt > 0 && dues.length > 0 && (
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={manual} onChange={(ev) => setManual(ev.target.checked)} className="size-4 accent-primary" />
              Choisir les échéances
            </label>
          )}
        </div>
        {!apt ? (
          <p className="text-sm text-muted-foreground">Choisissez un appartement.</p>
        ) : dues.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucune échéance ouverte : le paiement sera conservé en avance.</p>
        ) : (
          <ul className="divide-y rounded-lg border bg-card text-sm">
            {dues.map((d) => (
              <li key={d.due_id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                <span className="flex-1 capitalize">
                  {COMPONENT_LABEL[d.component]} — {formatMonth(d.month)}
                </span>
                <DueStatusBadge status={d.status} />
                <span className="w-24 text-right text-xs text-muted-foreground tabular-nums">reste {formatCents(toCents(d.remaining))}</span>
                {manual ? (
                  <Input
                    aria-label={`Montant affecté ${COMPONENT_LABEL[d.component]} ${formatMonth(d.month)}`}
                    inputMode="decimal"
                    className="h-8 w-24"
                    value={manualAmounts[d.due_id] ?? ""}
                    onChange={(ev) => setManualAmounts((m) => ({ ...m, [d.due_id]: ev.target.value }))}
                  />
                ) : (
                  <span className="w-24 text-right font-medium tabular-nums">{allocated.get(d.due_id) ? formatCents(allocated.get(d.due_id) as Cents) : "—"}</span>
                )}
              </li>
            ))}
          </ul>
        )}
        {preview && (
          <div className="flex flex-col gap-1 text-sm">
            <p className="flex justify-between">
              <span>Affecté aux échéances</span>
              <span className="tabular-nums">{formatCents(preview.lines.reduce((s, l) => s + l.cents, 0) as Cents)}</span>
            </p>
            <p className="flex justify-between">
              <span>Avance (non affectée)</span>
              <span className="tabular-nums">{formatCents(preview.creditCents as Cents)}</span>
            </p>
            {manual && <p className="text-xs text-muted-foreground">Le reste éventuel couvre les échéances les plus anciennes.</p>}
            {preview.errors.map((m) => (
              <p key={m} className="text-xs text-danger">
                {m}
              </p>
            ))}
          </div>
        )}
        {owner && Number(owner.credit) > 0 && (
          <p className="text-xs text-muted-foreground">Avance existante : {formatCents(toCents(owner.credit))} (utilisée en priorité).</p>
        )}
      </div>
    </form>
  );
}
