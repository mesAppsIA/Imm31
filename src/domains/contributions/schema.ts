import { z } from "zod";

const amount = z
  .string()
  .trim()
  .regex(/^\d+(?:[.,]\d{1,2})?$/, "Montant invalide (ex. 300 ou 150,50)")
  .refine((v) => Number(v.replace(",", ".")) > 0, "Le montant doit être positif");
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date invalide");

export const paymentSchema = z.object({
  apartment: z.coerce.number().int().min(1).max(15),
  amount,
  paidOn: isoDate,
  method: z.enum(["cash", "transfer", "cheque", "deposit", "other"]),
  reference: z.string().trim().max(120).optional(),
  note: z.string().trim().max(500).optional(),
  idempotencyKey: z.uuid(),
  allocations: z.array(z.object({ due_id: z.uuid(), amount })).max(60).optional(),
});
export type PaymentInput = z.input<typeof paymentSchema>;

export const cancelSchema = z.object({
  paymentId: z.uuid(),
  reason: z.string().trim().min(3, "Motif obligatoire (3 caractères minimum)").max(300),
});

export const adjustSchema = z.object({
  dueId: z.uuid(),
  amount: z
    .string()
    .trim()
    .regex(/^-?\d+(?:[.,]\d{1,2})?$/, "Montant invalide (négatif pour une remise)")
    .refine((v) => Number(v.replace(",", ".")) !== 0, "Montant non nul requis"),
  reason: z.string().trim().min(3, "Motif obligatoire").max(300),
});

export const fiberSchema = z.object({
  apartment: z.coerce.number().int().min(1).max(15),
  active: z.boolean(),
  date: isoDate,
  note: z.string().trim().max(200).optional(),
});

export const monthSchema = z.string().regex(/^\d{4}-\d{2}-01$/, "Mois invalide");

export const ruleSchema = z.object({
  component: z.enum(["syndic", "fibre"]),
  amount,
  effectiveFrom: monthSchema,
});
