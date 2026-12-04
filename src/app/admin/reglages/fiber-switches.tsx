"use client";
import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { FormError } from "@/components/status";
import { setFiber } from "@/domains/contributions/actions";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface FiberRow {
  number: number;
  owner: string | null;
  /** Abonnement en cours ou programmé */
  open: boolean;
  since: string | null;
}

export function FiberSwitches({ rows, today }: { rows: FiberRow[]; today: string }) {
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, start] = useTransition();

  const toggle = (r: FiberRow) => {
    const msg = r.open
      ? `Arrêter la fibre de l'appartement ${r.number} à partir d'aujourd'hui ? Les mois déjà facturés ne changent pas.`
      : `Activer la fibre pour l'appartement ${r.number} ? Elle sera facturée à partir du 1er du mois suivant (jamais rétroactivement).`;
    if (!confirm(msg)) return;
    setError(null);
    setBusy(r.number);
    start(async () => {
      const res = await setFiber({ apartment: r.number, active: !r.open, date: today });
      if (!res.ok) setError(`Appartement ${r.number} : ${res.error}`);
      setBusy(null);
    });
  };

  return (
    <div className="flex flex-col gap-3">
      <FormError message={error} />
      <ul className="divide-y rounded-xl border">
        {rows.map((r) => (
          <li key={r.number} className="flex items-center gap-3 px-3 py-2.5">
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-secondary text-sm font-semibold">{r.number}</span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{r.owner ?? `Appartement ${r.number}`}</p>
              <p className="text-xs text-muted-foreground">{r.open ? `Fibre depuis le ${formatDate(r.since!)}` : "Sans fibre"}</p>
            </div>
            {busy === r.number && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
            <button
              type="button"
              role="switch"
              aria-checked={r.open}
              aria-label={`Fibre appartement ${r.number}`}
              disabled={busy !== null}
              onClick={() => toggle(r)}
              className={cn(
                "relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-50",
                r.open ? "bg-primary" : "bg-muted-foreground/30",
              )}
            >
              <span className={cn("absolute top-0.5 size-6 rounded-full bg-white shadow transition-all", r.open ? "left-[1.375rem]" : "left-0.5")} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
