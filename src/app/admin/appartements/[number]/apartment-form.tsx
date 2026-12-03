"use client";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { FormError, FormSuccess } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { updateApartment } from "@/domains/apartments/actions";
import { apartmentSchema, type ApartmentInput } from "@/domains/apartments/schema";

export function ApartmentForm({ apartment }: { apartment: ApartmentInput }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const { register, handleSubmit, formState } = useForm<ApartmentInput>({
    resolver: zodResolver(apartmentSchema) as never,
    defaultValues: apartment,
  });
  const e = formState.errors;
  const onSubmit = handleSubmit((values) => {
    setMsg(null);
    start(async () => {
      const r = await updateApartment({ ...values, number: apartment.number });
      setMsg(r.ok ? { ok: true, text: "Fiche enregistrée." } : { ok: false, text: r.error });
    });
  });
  return (
    <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2" noValidate>
      <div className="flex flex-col gap-2 sm:col-span-2">
        <Label htmlFor="owner_name">Copropriétaire</Label>
        <Input id="owner_name" autoComplete="off" {...register("owner_name")} />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="phone">Téléphone</Label>
        <Input id="phone" type="tel" inputMode="tel" aria-invalid={!!e.phone} {...register("phone")} />
        {e.phone && <p className="text-xs text-danger">{e.phone.message}</p>}
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="email">E-mail</Label>
        <Input id="email" type="email" aria-invalid={!!e.email} {...register("email")} />
        {e.email && <p className="text-xs text-danger">{e.email.message}</p>}
      </div>
      <div className="flex flex-col gap-2 sm:col-span-2">
        <Label htmlFor="status">Occupation</Label>
        <Select id="status" {...register("status")}>
          <option value="owner_occupied">Occupé par le propriétaire</option>
          <option value="rented">Loué</option>
          <option value="vacant">Vacant</option>
        </Select>
      </div>
      <div className="flex flex-col gap-2 sm:col-span-2">
        <Label htmlFor="notes">Notes</Label>
        <Textarea id="notes" rows={2} {...register("notes")} />
      </div>
      <div className="flex flex-col gap-2 sm:col-span-2">
        <FormError message={msg && !msg.ok ? msg.text : null} />
        <FormSuccess message={msg?.ok ? msg.text : null} />
        <Button type="submit" disabled={pending} className="w-fit">
          {pending && <Loader2 className="animate-spin" />} Enregistrer
        </Button>
      </div>
    </form>
  );
}
