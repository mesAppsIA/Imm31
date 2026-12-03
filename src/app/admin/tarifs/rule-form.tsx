"use client";
import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { FormError, FormSuccess } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { setRule } from "@/domains/contributions/actions";

export function RuleForm({ minMonth }: { minMonth: string }) {
  const [component, setComponent] = useState<"syndic" | "fibre">("syndic");
  const [amount, setAmount] = useState("");
  const [month, setMonth] = useState(minMonth.slice(0, 7));
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="flex flex-wrap items-end gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        setMsg(null);
        if (!confirm("Confirmer le nouveau tarif ? Il ne pourra pas être supprimé.")) return;
        start(async () => {
          const r = await setRule({ component, amount, effectiveFrom: `${month}-01` });
          setMsg(r.ok ? { ok: true, text: "Tarif enregistré." } : { ok: false, text: r.error });
        });
      }}
    >
      <div className="flex flex-col gap-2">
        <Label htmlFor="component">Composante</Label>
        <Select id="component" value={component} onChange={(e) => setComponent(e.target.value as "syndic" | "fibre")} className="w-36">
          <option value="syndic">Syndic</option>
          <option value="fibre">Fibre</option>
        </Select>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="rule-amount">Montant (DH)</Label>
        <Input id="rule-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className="w-32" />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="rule-month">À partir de</Label>
        <Input id="rule-month" type="month" min={minMonth.slice(0, 7)} value={month} onChange={(e) => setMonth(e.target.value)} className="w-44" />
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
