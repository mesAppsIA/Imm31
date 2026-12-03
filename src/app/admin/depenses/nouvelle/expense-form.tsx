"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { CheckCircle2, Loader2 } from "lucide-react";
import { FormError } from "@/components/status";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { recordExpense } from "@/domains/finance/actions";
import { AXES, METHODS, amountStr } from "@/domains/finance/schema";
import { METHOD_LABEL } from "@/lib/format";
import { UploadDocument } from "../upload-document";

export interface OccurrencePrefill {
  id: string;
  dueDate: string;
  amount: string;
  label: string;
  categoryId: string;
  supplierId: string | null;
  axis: string;
}
const AXIS_LABEL = { syndic: "Syndic", fibre: "Fibre", travaux: "Travaux", divers: "Divers" } as const;

const formSchema = z.object({
  label: z.string().trim().min(2, "Libellé obligatoire").max(160),
  amount: amountStr,
  expenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date invalide"),
  categoryId: z.string().min(1, "Catégorie obligatoire"),
  axis: z.enum(AXES),
  supplierId: z.string(),
  method: z.enum(METHODS),
  reference: z.string().max(120),
  comment: z.string().max(1000),
  draft: z.boolean(),
});
type Values = z.infer<typeof formSchema>;

export function ExpenseForm({
  today,
  categories,
  suppliers,
  occurrence,
}: {
  today: string;
  categories: { id: string; name: string; axis: string }[];
  suppliers: { id: string; name: string }[];
  occurrence?: OccurrencePrefill;
}) {
  const [key] = useState(() => crypto.randomUUID());
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ id: string; draft: boolean } | null>(null);
  const [pending, start] = useTransition();
  const { register, handleSubmit, formState, setValue } = useForm<Values>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      label: occurrence?.label ?? "",
      amount: occurrence?.amount ?? "",
      expenseDate: today,
      categoryId: occurrence?.categoryId ?? "",
      axis: (occurrence?.axis as Values["axis"]) ?? "syndic",
      supplierId: occurrence?.supplierId ?? "",
      method: "cash",
      reference: "",
      comment: "",
      draft: false,
    },
  });
  const e = formState.errors;

  const onSubmit = handleSubmit((v) =>
    start(async () => {
      setError(null);
      const r = await recordExpense({
        ...v,
        supplierId: v.supplierId || undefined,
        reference: v.reference || undefined,
        comment: v.comment || undefined,
        occurrenceId: occurrence?.id,
        idempotencyKey: key,
      });
      if (r.ok) setSaved({ id: r.data.expenseId, draft: v.draft });
      else setError(r.error);
    }),
  );

  if (saved) {
    return (
      <div className="flex flex-col gap-4" role="status">
        <p className="flex items-center gap-2 text-sm font-medium text-success">
          <CheckCircle2 className="size-5" /> {saved.draft ? "Brouillon enregistré (aucun débit de caisse)." : "Dépense validée et débitée de la caisse."}
        </p>
        <UploadDocument entityId={saved.id} />
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/depenses" className={buttonVariants({ variant: "outline" })}>
            Retour aux dépenses
          </Link>
          <a href="/admin/depenses/nouvelle" className={buttonVariants()}>
            Nouvelle dépense
          </a>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2" noValidate>
      <div className="flex flex-col gap-2 sm:col-span-2">
        <Label htmlFor="label">Libellé</Label>
        <Input id="label" aria-invalid={!!e.label} {...register("label")} />
        {e.label && <p className="text-xs text-danger">{e.label.message}</p>}
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="amount">Montant (DH)</Label>
        <Input id="amount" inputMode="decimal" aria-invalid={!!e.amount} {...register("amount")} />
        {e.amount && <p className="text-xs text-danger">{e.amount.message}</p>}
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="expenseDate">Date</Label>
        <Input id="expenseDate" type="date" max={today} {...register("expenseDate")} />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="categoryId">Catégorie</Label>
        <Select
          id="categoryId"
          aria-invalid={!!e.categoryId}
          {...register("categoryId", {
            onChange: (ev) => {
              const c = categories.find((x) => x.id === ev.target.value);
              if (c) setValue("axis", c.axis as Values["axis"]);
            },
          })}
        >
          <option value="">Choisir…</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
        {e.categoryId && <p className="text-xs text-danger">{e.categoryId.message}</p>}
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="axis">Axe analytique</Label>
        <Select id="axis" {...register("axis")}>
          {AXES.map((a) => (
            <option key={a} value={a}>
              {AXIS_LABEL[a]}
            </option>
          ))}
        </Select>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="supplierId">Fournisseur</Label>
        <Select id="supplierId" {...register("supplierId")}>
          <option value="">—</option>
          {suppliers.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </Select>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="method">Mode de paiement</Label>
        <Select id="method" {...register("method")}>
          {METHODS.map((m) => (
            <option key={m} value={m}>
              {METHOD_LABEL[m]}
            </option>
          ))}
        </Select>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="reference">Référence (facture, chèque…)</Label>
        <Input id="reference" {...register("reference")} />
      </div>
      <div className="flex flex-col gap-2 sm:col-span-2">
        <Label htmlFor="comment">Commentaire</Label>
        <Textarea id="comment" rows={2} {...register("comment")} />
      </div>
      <label className="flex items-center gap-2 text-sm sm:col-span-2">
        <input type="checkbox" className="size-4 accent-primary" {...register("draft")} /> Enregistrer comme brouillon (pas de débit de caisse)
      </label>
      <div className="flex flex-col gap-2 sm:col-span-2">
        <FormError message={error} />
        <Button type="submit" size="lg" disabled={pending} className="w-full sm:w-fit">
          {pending && <Loader2 className="animate-spin" />} Enregistrer la dépense
        </Button>
        <p className="text-xs text-muted-foreground">Le justificatif se dépose juste après l&apos;enregistrement.</p>
      </div>
    </form>
  );
}
