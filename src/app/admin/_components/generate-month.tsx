"use client";
import { useState, useTransition } from "react";
import { CalendarPlus, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { generateMonth } from "@/domains/contributions/actions";
import { formatMonth } from "@/lib/format";

export function GenerateMonthButton({ month, variant = "default" }: { month: string; variant?: "default" | "outline" }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <div className="flex flex-col items-start gap-1">
      <Button
        variant={variant}
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await generateMonth(month);
            setMsg(r.ok ? { ok: true, text: `${r.data.created} échéance(s) créée(s)` } : { ok: false, text: r.error });
          })
        }
      >
        {pending ? <Loader2 className="animate-spin" /> : <CalendarPlus />}
        Générer {formatMonth(month)}
      </Button>
      {msg && (
        <p role={msg.ok ? "status" : "alert"} className={`text-xs ${msg.ok ? "text-success" : "text-danger"}`}>
          {msg.text}
        </p>
      )}
    </div>
  );
}
