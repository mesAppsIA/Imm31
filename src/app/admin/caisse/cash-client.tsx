"use client";
import { useState, useTransition } from "react";
import { Loader2, Undo2 } from "lucide-react";
import { FormError, FormSuccess } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { recordMovement, reverseMovement } from "@/domains/finance/actions";

export function ReverseButton({ id }: { id: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="inline-flex flex-col items-end">
      <Button
        size="icon"
        variant="ghost"
        aria-label="Contrepasser"
        disabled={pending}
        onClick={() => {
          const reason = prompt("Motif de la contrepassation (obligatoire) :");
          if (!reason) return;
          start(async () => {
            const r = await reverseMovement(id, reason);
            setError(r.ok ? null : r.error);
          });
        }}
      >
        {pending ? <Loader2 className="animate-spin" /> : <Undo2 />}
      </Button>
      {error && <span className="text-xs text-danger">{error}</span>}
    </span>
  );
}

export function MovementForm({ today }: { today: string }) {
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [v, setV] = useState({ kind: "other_income", direction: "in", amount: "", date: today, axis: "divers", description: "" });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setV((s) => ({ ...s, [k]: e.target.value }));
  return (
    <form
      className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
      onSubmit={(e) => {
        e.preventDefault();
        setMsg(null);
        start(async () => {
          const r = await recordMovement({
            kind: v.kind as "other_income",
            direction: (v.kind === "other_income" ? "in" : v.direction) as "in",
            amount: v.amount,
            date: v.date,
            axis: v.axis as "divers",
            description: v.description,
            idempotencyKey: key,
          });
          if (r.ok) {
            setMsg({ ok: true, text: "Mouvement enregistré." });
            setKey(crypto.randomUUID());
            setV((s) => ({ ...s, amount: "", description: "" }));
          } else setMsg({ ok: false, text: r.error });
        });
      }}
    >
      <div className="flex flex-col gap-2">
        <Label htmlFor="m-kind">Type</Label>
        <Select id="m-kind" value={v.kind} onChange={set("kind")}>
          <option value="other_income">Recette diverse</option>
          <option value="adjustment">Écart de caisse</option>
        </Select>
      </div>
      {v.kind === "adjustment" && (
        <div className="flex flex-col gap-2">
          <Label htmlFor="m-dir">Sens</Label>
          <Select id="m-dir" value={v.direction} onChange={set("direction")}>
            <option value="in">Excédent (entrée)</option>
            <option value="out">Manquant (sortie)</option>
          </Select>
        </div>
      )}
      <div className="flex flex-col gap-2">
        <Label htmlFor="m-amount">Montant (DH)</Label>
        <Input id="m-amount" inputMode="decimal" value={v.amount} onChange={set("amount")} />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="m-date">Date</Label>
        <Input id="m-date" type="date" max={today} value={v.date} onChange={set("date")} />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="m-axis">Axe</Label>
        <Select id="m-axis" value={v.axis} onChange={set("axis")}>
          <option value="syndic">Syndic</option>
          <option value="fibre">Fibre</option>
          <option value="travaux">Travaux</option>
          <option value="divers">Divers</option>
        </Select>
      </div>
      <div className="flex flex-col gap-2 sm:col-span-2 lg:col-span-3">
        <Label htmlFor="m-desc">Libellé</Label>
        <Input id="m-desc" value={v.description} onChange={set("description")} />
      </div>
      <div className="flex flex-col gap-2 sm:col-span-2 lg:col-span-3">
        <FormError message={msg && !msg.ok ? msg.text : null} />
        <FormSuccess message={msg?.ok ? msg.text : null} />
        <Button type="submit" disabled={pending} className="w-fit">
          {pending && <Loader2 className="animate-spin" />} Enregistrer
        </Button>
      </div>
    </form>
  );
}
