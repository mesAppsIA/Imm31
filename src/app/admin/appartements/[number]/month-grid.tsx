"use client";
import { useMemo, useState, useTransition } from "react";
import { Check, ChevronLeft, ChevronRight, FileText, Loader2 } from "lucide-react";
import { FormError } from "@/components/status";
import { Button, buttonVariants } from "@/components/ui/button";
import { recordPayment } from "@/domains/contributions/actions";
import { buildGrid, isPayable, selectionUpTo, type GridDue, type GridFiber, type GridMonth, type GridRule } from "@/domains/contributions/grid";
import { formatDate, METHOD_LABEL } from "@/lib/format";
import { dbCents, formatCents, toDecimal, type Cents } from "@/lib/money";
import { cn } from "@/lib/utils";

export interface MonthPayment {
  month: string;
  receipt_no: number;
  paid_on: string;
  payment_id: string;
}

const SHORT = ["Janv.", "Févr.", "Mars", "Avr.", "Mai", "Juin", "Juil.", "Août", "Sept.", "Oct.", "Nov.", "Déc."];
const METHODS = ["cash", "transfer", "cheque"] as const;
const receiptNo = (n: number) => `R-${String(n).padStart(6, "0")}`;

export function MonthGrid(props: {
  apartment: number;
  today: string;
  start: string;
  dues: GridDue[];
  rules: GridRule[];
  fibers: GridFiber[];
  credit: number | string;
  payments: MonthPayment[];
}) {
  const startYear = Number(props.start.slice(0, 4));
  const [year, setYear] = useState(() => Math.max(startYear, Number(props.today.slice(0, 4))));
  const [until, setUntil] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [method, setMethod] = useState<(typeof METHODS)[number]>("cash");
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ id: string; receipt: number; total: Cents } | null>(null);
  const [pending, start] = useTransition();

  const grid = useMemo(
    () => buildGrid({ year, start: props.start, dues: props.dues, rules: props.rules, fibers: props.fibers, credit: props.credit }),
    [year, props.start, props.dues, props.rules, props.fibers, props.credit],
  );
  const earlier = useMemo(
    () => props.dues.filter((d) => d.month < `${year}-01-01`).reduce((s, d) => s + dbCents(d.remaining), 0) as Cents,
    [props.dues, year],
  );
  const selection = selectionUpTo(grid, until, until ? earlier : (0 as Cents));
  const selected = new Set(selection.months);
  const notOpenYet = props.today < props.start;

  const changeYear = (y: number) => {
    setYear(y);
    setUntil(null);
    setInfo(null);
  };

  const tap = (m: GridMonth) => {
    setError(null);
    setDone(null);
    if (isPayable(m)) {
      setInfo(null);
      // Décocher un mois décoche aussi les suivants ; cocher un mois coche les mois impayés antérieurs
      if (selected.has(m.month)) {
        const prev = selection.months.filter((x) => x < m.month).at(-1) ?? null;
        setUntil(prev);
      } else setUntil(m.month);
      return;
    }
    if (m.state === "paid" || m.state === "advance") setInfo(info === m.month ? null : m.month);
  };

  const pay = () => {
    if (!until || selection.total <= 0) return;
    setError(null);
    const label = selection.months.map((x) => (SHORT[Number(x.slice(5, 7)) - 1] ?? x).toLowerCase()).join(", ");
    start(async () => {
      const r = await recordPayment({
        apartment: props.apartment,
        amount: toDecimal(selection.total),
        paidOn: props.today,
        method,
        idempotencyKey: key,
        note: `Mois cochés : ${label} ${year}${selection.includesEarlier ? " (+ arriérés antérieurs)" : ""}`,
      });
      if (!r.ok) return setError(r.error);
      setDone({ id: r.data.paymentId, receipt: r.data.receiptNo, total: selection.total });
      setUntil(null);
      setKey(crypto.randomUUID());
    });
  };

  const infoPayments = info ? props.payments.filter((p) => p.month === info) : [];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <Button variant="ghost" size="icon" aria-label="Année précédente" disabled={year <= startYear} onClick={() => changeYear(year - 1)}>
          <ChevronLeft />
        </Button>
        <p className="text-lg font-semibold tabular-nums">{year}</p>
        <Button variant="ghost" size="icon" aria-label="Année suivante" disabled={year >= startYear + 10} onClick={() => changeYear(year + 1)}>
          <ChevronRight />
        </Button>
      </div>

      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
        {grid.map((m, i) => {
          const isSel = selected.has(m.month);
          const paid = m.state === "paid" || m.state === "advance";
          const disabled = m.state === "before_start";
          return (
            <button
              key={m.month}
              type="button"
              disabled={disabled}
              aria-pressed={isSel || paid}
              aria-label={`${SHORT[i]} ${year}`}
              onClick={() => tap(m)}
              className={cn(
                "relative flex min-h-20 flex-col items-start justify-between rounded-xl border-2 p-2.5 text-left transition-colors active:scale-[0.98]",
                disabled && "border-dashed opacity-40",
                !disabled && !paid && !isSel && "border-border bg-card hover:border-primary/40",
                m.state === "late" && !isSel && "border-danger/50 bg-danger-soft/40",
                isSel && "border-primary bg-primary/10",
                paid && "border-success/40 bg-success-soft",
              )}
            >
              <span className="flex w-full items-center justify-between">
                <span className="text-sm font-semibold">{SHORT[i]}</span>
                <span
                  className={cn(
                    "grid size-5 place-items-center rounded-md border-2",
                    paid && "border-success bg-success text-white",
                    isSel && "border-primary bg-primary text-primary-foreground",
                    !paid && !isSel && "border-muted-foreground/40",
                  )}
                  aria-hidden="true"
                >
                  {(paid || isSel) && <Check className="size-3.5" strokeWidth={3} />}
                </span>
              </span>
              <span className="text-xs tabular-nums">
                {disabled
                  ? "—"
                  : m.state === "paid"
                    ? "Payé"
                    : m.state === "advance"
                      ? "Payé d'avance"
                      : m.state === "partial" || (m.state === "late" && m.toPay < m.total)
                        ? `Reste ${formatCents(m.toPay)}`
                        : formatCents(m.toPay)}
              </span>
              {m.state === "late" && <span className="text-[10px] font-medium text-danger">En retard</span>}
            </button>
          );
        })}
      </div>

      {info && (
        <div className="rounded-lg bg-muted/50 px-3 py-2 text-sm">
          {infoPayments.length > 0 ? (
            <ul className="flex flex-col gap-1">
              {infoPayments.map((p) => (
                <li key={p.payment_id} className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Payé le {formatDate(p.paid_on)} · {receiptNo(p.receipt_no)}
                  </span>
                  <a href={`/api/receipts/${p.payment_id}`} target="_blank" rel="noopener" className={buttonVariants({ size: "sm", variant: "ghost" })}>
                    <FileText /> Reçu
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <p>Couvert par l&apos;avance déjà versée (imputée automatiquement le 1er du mois).</p>
          )}
          <p className="mt-1 text-xs text-muted-foreground">Pour annuler, utilisez « Annuler » dans l&apos;historique des paiements ci-dessous.</p>
        </div>
      )}

      {done && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-success-soft px-3 py-2 text-sm text-success">
          <span>
            {formatCents(done.total)} encaissés · {receiptNo(done.receipt)}
          </span>
          <a href={`/api/receipts/${done.id}`} target="_blank" rel="noopener" className={buttonVariants({ size: "sm", variant: "outline" })}>
            <FileText /> Voir le reçu
          </a>
        </div>
      )}
      <FormError message={error} />

      <div className="sticky bottom-20 z-10 flex flex-col gap-3 rounded-xl border bg-card p-3 shadow-lg md:bottom-4">
        <div className="flex items-baseline justify-between">
          <span className="text-sm text-muted-foreground">
            {selection.months.length === 0 ? "Cochez les mois payés" : `${selection.months.length} mois`}
            {selection.includesEarlier && " + arriérés"}
          </span>
          <span className="text-xl font-semibold tabular-nums">{formatCents(selection.total)}</span>
        </div>
        <div className="flex gap-1.5" role="radiogroup" aria-label="Mode de paiement">
          {METHODS.map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={method === m}
              onClick={() => setMethod(m)}
              className={cn(
                "flex-1 rounded-lg border px-2 py-1.5 text-xs font-medium",
                method === m ? "border-primary bg-primary text-primary-foreground" : "bg-card text-muted-foreground",
              )}
            >
              {METHOD_LABEL[m]}
            </button>
          ))}
        </div>
        <Button size="lg" onClick={pay} disabled={pending || selection.total <= 0 || notOpenYet}>
          {pending && <Loader2 className="animate-spin" />}
          {notOpenYet ? `Encaissements à partir du ${formatDate(props.start)}` : `Encaisser ${formatCents(selection.total)}`}
        </Button>
      </div>
    </div>
  );
}
