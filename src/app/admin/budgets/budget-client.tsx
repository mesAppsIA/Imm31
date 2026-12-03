"use client";
import { useState, useTransition } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { FormError, FormSuccess } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { deleteBudgetLine, setBudgetLine } from "@/domains/finance/actions";

const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

export function BudgetLineForm({ year, categories }: { year: number; categories: { id: string; name: string }[] }) {
  const [v, setV] = useState({ categoryId: "", month: "", amount: "" });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="flex flex-wrap items-end gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        setMsg(null);
        start(async () => {
          const r = await setBudgetLine({ year, categoryId: v.categoryId, month: v.month ? Number(v.month) : null, amount: v.amount });
          setMsg(r.ok ? { ok: true, text: "Budget enregistré." } : { ok: false, text: r.error });
          if (r.ok) setV((s) => ({ ...s, amount: "" }));
        });
      }}
    >
      <div className="flex flex-col gap-2">
        <Label htmlFor="b-cat">Catégorie</Label>
        <Select id="b-cat" value={v.categoryId} onChange={(e) => setV((s) => ({ ...s, categoryId: e.target.value }))} className="w-48">
          <option value="">Choisir…</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="b-month">Période</Label>
        <Select id="b-month" value={v.month} onChange={(e) => setV((s) => ({ ...s, month: e.target.value }))} className="w-40">
          <option value="">Année {year}</option>
          {MONTHS.map((m, i) => (
            <option key={m} value={i + 1}>
              {m}
            </option>
          ))}
        </Select>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="b-amount">Montant (DH)</Label>
        <Input id="b-amount" inputMode="decimal" value={v.amount} onChange={(e) => setV((s) => ({ ...s, amount: e.target.value }))} className="w-32" />
      </div>
      <Button type="submit" disabled={pending}>
        {pending && <Loader2 className="animate-spin" />} Enregistrer
      </Button>
      <div className="basis-full">
        <FormError message={msg && !msg.ok ? msg.text : null} />
        <FormSuccess message={msg?.ok ? msg.text : null} />
      </div>
    </form>
  );
}

export function DeleteLine({ id }: { id: string }) {
  const [pending, start] = useTransition();
  return (
    <Button
      size="icon"
      variant="ghost"
      aria-label="Supprimer la ligne de budget"
      disabled={pending}
      onClick={() => confirm("Supprimer cette ligne de budget ?") && start(async () => void (await deleteBudgetLine(id)))}
    >
      {pending ? <Loader2 className="animate-spin" /> : <Trash2 />}
    </Button>
  );
}
