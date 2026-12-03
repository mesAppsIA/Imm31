import { z } from "zod";

export const amountStr = z
  .string()
  .trim()
  .regex(/^\d+(?:[.,]\d{1,2})?$/, "Montant invalide (ex. 500 ou 150,50)")
  .refine((v) => Number(v.replace(",", ".")) > 0, "Le montant doit être positif");
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date invalide");
const optText = (max: number) => z.string().trim().max(max).optional();
export const AXES = ["syndic", "fibre", "travaux", "divers"] as const;
export const METHODS = ["cash", "transfer", "cheque", "deposit", "other"] as const;

export const expenseSchema = z.object({
  label: z.string().trim().min(2, "Libellé obligatoire").max(160),
  amount: amountStr,
  expenseDate: isoDate,
  categoryId: z.uuid({ error: "Catégorie obligatoire" }),
  axis: z.enum(AXES).optional(),
  supplierId: z.uuid().optional(),
  method: z.enum(METHODS),
  reference: optText(120),
  comment: optText(1000),
  draft: z.boolean(),
  occurrenceId: z.uuid().optional(),
  idempotencyKey: z.uuid(),
});
export type ExpenseInput = z.input<typeof expenseSchema>;

export const movementSchema = z.object({
  kind: z.enum(["other_income", "adjustment"]),
  direction: z.enum(["in", "out"]),
  amount: amountStr,
  date: isoDate,
  axis: z.enum(AXES),
  description: z.string().trim().min(3, "Libellé obligatoire").max(200),
  idempotencyKey: z.uuid(),
});
export type MovementInput = z.input<typeof movementSchema>;

export const reasonSchema = z.string().trim().min(3, "Motif obligatoire (3 caractères minimum)").max(300);

export const recurringSchema = z.object({
  label: z.string().trim().min(2, "Libellé obligatoire").max(160),
  amount: amountStr,
  categoryId: z.uuid({ error: "Catégorie obligatoire" }),
  supplierId: z.uuid().optional(),
  axis: z.enum(AXES),
  frequency: z.enum(["monthly", "quarterly", "semiannual", "annual"]),
  startDate: isoDate,
  endDate: isoDate.optional(),
});
export type RecurringInput = z.input<typeof recurringSchema>;

export const budgetLineSchema = z.object({
  year: z.coerce.number().int().min(2020).max(2100),
  categoryId: z.uuid({ error: "Catégorie obligatoire" }),
  month: z.coerce.number().int().min(1).max(12).nullable(),
  amount: z.string().trim().regex(/^\d+(?:[.,]\d{1,2})?$/, "Montant invalide"),
});
export type BudgetLineInput = z.input<typeof budgetLineSchema>;

export const categorySchema = z.object({
  id: z.uuid().optional(),
  name: z.string().trim().min(2, "Nom obligatoire").max(60),
  axis: z.enum(AXES),
  archived: z.boolean().optional(),
});

export const supplierSchema = z.object({
  id: z.uuid().optional(),
  name: z.string().trim().min(2, "Nom obligatoire").max(120),
  phone: z.string().trim().max(30).optional(),
  email: z.union([z.literal(""), z.email("E-mail invalide")]).optional(),
  notes: z.string().trim().max(500).optional(),
});
