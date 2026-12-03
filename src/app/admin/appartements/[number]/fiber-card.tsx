"use client";
import { useState, useTransition } from "react";
import { Loader2, Wifi, WifiOff } from "lucide-react";
import { FormError } from "@/components/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { setFiber } from "@/domains/contributions/actions";
import { formatDate } from "@/lib/format";

interface Sub {
  id: string;
  start_date: string;
  end_date: string | null;
  note: string | null;
}

export function FiberCard({ apartment, today, subscriptions }: { apartment: number; today: string; subscriptions: Sub[] }) {
  const open = subscriptions.find((s) => !s.end_date);
  const active = !!open && open.start_date <= today;
  const [date, setDate] = useState(today);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const submit = () => {
    setError(null);
    start(async () => {
      const r = await setFiber({ apartment, active: !open, date });
      if (!r.ok) setError(r.error);
    });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          {active ? <Wifi className="size-4 text-success" /> : <WifiOff className="size-4 text-muted-foreground" />}
          Fibre optique
          <Badge tone={active ? "primary" : open ? "warning" : "neutral"}>{active ? "Active" : open ? "Programmée" : "Inactive"}</Badge>
        </CardTitle>
        <CardDescription>
          100 DH / mois, facturée pour chaque mois où l&apos;abonnement est actif le 1er. Aucun changement rétroactif.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-2">
            <Label htmlFor="fiber-date">{open ? "Date de fin" : "Date de début"}</Label>
            <Input id="fiber-date" type="date" min={today} value={date} onChange={(e) => setDate(e.target.value)} className="w-44" />
          </div>
          <Button variant={open ? "outline" : "default"} onClick={submit} disabled={pending || !date}>
            {pending && <Loader2 className="animate-spin" />}
            {open ? "Désactiver la fibre" : "Activer la fibre"}
          </Button>
        </div>
        <FormError message={error} />
        {subscriptions.length > 0 && (
          <div>
            <p className="mb-1 text-xs font-medium text-muted-foreground">Historique</p>
            <ul className="divide-y rounded-lg border text-sm">
              {subscriptions.map((s) => (
                <li key={s.id} className="flex justify-between px-3 py-2">
                  <span>Du {formatDate(s.start_date)}</span>
                  <span className="text-muted-foreground">{s.end_date ? `au ${formatDate(s.end_date)} (exclu)` : "en cours"}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
