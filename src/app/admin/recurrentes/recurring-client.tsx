"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { CalendarSync, Loader2, Pause, Play, SkipForward, Wallet } from "lucide-react";
import { FormError, FormSuccess } from "@/components/status";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { createRecurring, planRecurring, skipOccurrence, updateRecurring } from "@/domains/finance/actions";
import { formatDate } from "@/lib/format";
import { formatMAD } from "@/lib/money";

type Res = { ok: boolean; error?: string };
function useRun() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<Res>, after?: () => void) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (!r.ok) setError(r.error ?? "Erreur");
      else after?.();
    });
  return { pending, error, run };
}

export function PlanButton() {
  const { pending, error, run } = useRun();
  return (
    <div className="flex flex-col items-end gap-1">
      <Button variant="outline" disabled={pending} onClick={() => run(planRecurring)}>
        {pending ? <Loader2 className="animate-spin" /> : <CalendarSync />} Replanifier
      </Button>
      <FormError message={error} />
    </div>
  );
}

export function OccurrenceRow({ id, label, dueDate, amount, overdue }: { id: string; label: string; dueDate: string; amount: string; overdue: boolean }) {
  const { pending, error, run } = useRun();
  return (
    <li className="flex flex-wrap items-center gap-3 px-5 py-2.5 md:px-0">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">{label}</p>
        <p className="text-xs text-muted-foreground">
          {formatDate(dueDate)} · {formatMAD(amount)}
        </p>
        <FormError message={error} />
      </div>
      <Badge tone={overdue ? "danger" : "warning"}>{overdue ? "À régler" : "Prévue"}</Badge>
      <Link href={`/admin/depenses/nouvelle?occurrence=${id}`} className={buttonVariants({ size: "sm", variant: "outline" })}>
        <Wallet /> Payer
      </Link>
      <Button size="sm" variant="ghost" disabled={pending} onClick={() => confirm("Ignorer cette échéance ?") && run(() => skipOccurrence(id))}>
        <SkipForward /> Ignorer
      </Button>
    </li>
  );
}

export function RecurringRow(p: {
  id: string;
  label: string;
  amount: string;
  frequency: string;
  category: string;
  startDate: string;
  endDate: string | null;
  active: boolean;
}) {
  const { pending, error, run } = useRun();
  const [editing, setEditing] = useState(false);
  const [amount, setAmount] = useState(p.amount);
  return (
    <li className="flex flex-col gap-2 px-5 py-3 md:px-0">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className={`text-sm font-medium ${p.active ? "" : "text-muted-foreground"}`}>
            {p.label} · {formatMAD(p.amount)}
          </p>
          <p className="text-xs text-muted-foreground">
            {p.frequency} · {p.category} · depuis le {formatDate(p.startDate)}
            {p.endDate ? ` jusqu'au ${formatDate(p.endDate)}` : ""}
          </p>
        </div>
        <Badge tone={p.active ? "success" : "neutral"}>{p.active ? "Active" : "Arrêtée"}</Badge>
        <Button size="sm" variant="ghost" onClick={() => setEditing((v) => !v)}>
          Montant
        </Button>
        <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => updateRecurring(p.id, { active: !p.active }))}>
          {p.active ? <Pause /> : <Play />} {p.active ? "Arrêter" : "Reprendre"}
        </Button>
      </div>
      {editing && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-muted/40 p-3">
          <Input aria-label="Nouveau montant" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className="w-32" />
          <Button size="sm" disabled={pending} onClick={() => run(() => updateRecurring(p.id, { amount }), () => setEditing(false))}>
            Appliquer aux échéances futures
          </Button>
        </div>
      )}
      <FormError message={error} />
    </li>
  );
}

const AXIS_LABEL = { syndic: "Syndic", fibre: "Fibre", travaux: "Travaux", divers: "Divers" } as const;

export function RecurringForm({
  today,
  categories,
  suppliers,
}: {
  today: string;
  categories: { id: string; name: string; axis: string }[];
  suppliers: { id: string; name: string }[];
}) {
  const { pending, error, run } = useRun();
  const [ok, setOk] = useState(false);
  const [v, setV] = useState({ label: "", amount: "", categoryId: "", supplierId: "", axis: "syndic", frequency: "monthly", startDate: today, endDate: "" });
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setV((s) => ({ ...s, [k]: e.target.value }));
  return (
    <form
      className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
      onSubmit={(e) => {
        e.preventDefault();
        setOk(false);
        run(
          () =>
            createRecurring({
              ...v,
              supplierId: v.supplierId || undefined,
              endDate: v.endDate || undefined,
              axis: v.axis as "syndic",
              frequency: v.frequency as "monthly",
            }),
          () => {
            setOk(true);
            setV((s) => ({ ...s, label: "", amount: "" }));
          },
        );
      }}
    >
      <div className="flex flex-col gap-2 sm:col-span-2">
        <Label htmlFor="r-label">Libellé</Label>
        <Input id="r-label" value={v.label} onChange={set("label")} />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="r-amount">Montant (DH)</Label>
        <Input id="r-amount" inputMode="decimal" value={v.amount} onChange={set("amount")} />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="r-freq">Fréquence</Label>
        <Select id="r-freq" value={v.frequency} onChange={set("frequency")}>
          <option value="monthly">Mensuelle</option>
          <option value="quarterly">Trimestrielle</option>
          <option value="semiannual">Semestrielle</option>
          <option value="annual">Annuelle</option>
        </Select>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="r-cat">Catégorie</Label>
        <Select
          id="r-cat"
          value={v.categoryId}
          onChange={(e) => {
            const c = categories.find((x) => x.id === e.target.value);
            setV((s) => ({ ...s, categoryId: e.target.value, axis: c?.axis ?? s.axis }));
          }}
        >
          <option value="">Choisir…</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="r-axis">Axe</Label>
        <Select id="r-axis" value={v.axis} onChange={set("axis")}>
          {Object.entries(AXIS_LABEL).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </Select>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="r-sup">Fournisseur</Label>
        <Select id="r-sup" value={v.supplierId} onChange={set("supplierId")}>
          <option value="">—</option>
          {suppliers.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </Select>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="r-start">Première échéance</Label>
        <Input id="r-start" type="date" value={v.startDate} onChange={set("startDate")} />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="r-end">Fin (facultatif)</Label>
        <Input id="r-end" type="date" value={v.endDate} onChange={set("endDate")} />
      </div>
      <div className="flex flex-col gap-2 sm:col-span-2 lg:col-span-4">
        <FormError message={error} />
        <FormSuccess message={ok ? "Récurrence créée et planifiée." : null} />
        <Button type="submit" disabled={pending} className="w-fit">
          {pending && <Loader2 className="animate-spin" />} Créer la récurrence
        </Button>
      </div>
    </form>
  );
}
