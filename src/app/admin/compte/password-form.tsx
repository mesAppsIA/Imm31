"use client";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { FormError, FormSuccess } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { changePassword } from "@/domains/auth/actions";
import { passwordSchema, type PasswordInput } from "@/domains/auth/schema";

export function PasswordForm() {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const { register, handleSubmit, formState, reset } = useForm<PasswordInput>({
    resolver: zodResolver(passwordSchema),
    defaultValues: { current: "", next: "", confirm: "" },
  });
  const e = formState.errors;
  const onSubmit = handleSubmit((v) => {
    setMsg(null);
    start(async () => {
      const r = await changePassword(v);
      if (r.ok) {
        reset();
        setMsg({ ok: true, text: "Mot de passe modifié." });
      } else setMsg({ ok: false, text: r.error });
    });
  });
  const field = (id: "current" | "next" | "confirm", label: string, auto: string) => (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} type="password" autoComplete={auto} aria-invalid={!!e[id]} {...register(id)} />
      {e[id] && <p className="text-xs text-danger">{e[id]?.message}</p>}
    </div>
  );
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      {field("current", "Mot de passe actuel", "current-password")}
      {field("next", "Nouveau mot de passe", "new-password")}
      {field("confirm", "Confirmation", "new-password")}
      <FormError message={msg && !msg.ok ? msg.text : null} />
      <FormSuccess message={msg?.ok ? msg.text : null} />
      <Button type="submit" disabled={pending} className="w-fit">
        {pending && <Loader2 className="animate-spin" />} Modifier
      </Button>
    </form>
  );
}
