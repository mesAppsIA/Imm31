"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/domains/auth/session";
import { getBuilding } from "@/domains/contributions/queries";
import { dbError, fail, ok, type ActionResult } from "@/lib/action";
import { toCents, toDecimal } from "@/lib/money";
import {
  budgetLineSchema,
  categorySchema,
  expenseSchema,
  movementSchema,
  reasonSchema,
  recurringSchema,
  supplierSchema,
  type BudgetLineInput,
  type ExpenseInput,
  type MovementInput,
  type RecurringInput,
} from "./schema";

const dec = (v: string) => toDecimal(toCents(v));
const done = () => revalidatePath("/admin", "layout");
const first = (e: z.ZodError) => e.issues[0]?.message ?? "Saisie invalide.";
const uuid = z.uuid();

export async function recordExpense(input: ExpenseInput): Promise<ActionResult<{ expenseId: string; duplicate: boolean }>> {
  const p = expenseSchema.safeParse(input);
  if (!p.success) return fail(first(p.error));
  const v = p.data;
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase.rpc("admin_record_expense", {
    p_label: v.label,
    p_amount: dec(v.amount),
    p_expense_date: v.expenseDate,
    p_category_id: v.categoryId,
    p_idempotency_key: v.idempotencyKey,
    p_axis: v.axis ?? null,
    p_supplier_id: v.supplierId ?? null,
    p_method: v.method,
    p_reference: v.reference || null,
    p_comment: v.comment || null,
    p_validate: !v.draft,
    p_occurrence_id: v.occurrenceId ?? null,
  });
  if (error) return fail(dbError(error));
  done();
  const r = data as { expense_id: string; duplicate: boolean };
  return ok({ expenseId: r.expense_id, duplicate: r.duplicate });
}

async function rpcVoid(fn: string, args: Record<string, unknown>): Promise<ActionResult> {
  const { supabase } = await requireAdmin();
  const { error } = await supabase.rpc(fn, args);
  if (error) return fail(dbError(error));
  done();
  return ok(undefined);
}

export async function validateExpense(id: string) {
  if (!uuid.safeParse(id).success) return fail("Dépense invalide.");
  return rpcVoid("admin_validate_expense", { p_expense_id: id });
}
export async function deleteExpenseDraft(id: string) {
  if (!uuid.safeParse(id).success) return fail("Dépense invalide.");
  return rpcVoid("admin_delete_expense_draft", { p_expense_id: id });
}
export async function cancelExpense(id: string, reason: string) {
  const r = reasonSchema.safeParse(reason);
  if (!uuid.safeParse(id).success || !r.success) return fail(r.success ? "Dépense invalide." : first(r.error));
  return rpcVoid("admin_cancel_expense", { p_expense_id: id, p_reason: r.data });
}

export async function recordMovement(input: MovementInput) {
  const p = movementSchema.safeParse(input);
  if (!p.success) return fail(first(p.error));
  const v = p.data;
  return rpcVoid("admin_record_cash_movement", {
    p_kind: v.kind,
    p_direction: v.kind === "other_income" ? "in" : v.direction,
    p_amount: dec(v.amount),
    p_date: v.date,
    p_axis: v.axis,
    p_description: v.description,
    p_idempotency_key: v.idempotencyKey,
  });
}
export async function reverseMovement(id: string, reason: string) {
  const r = reasonSchema.safeParse(reason);
  if (!uuid.safeParse(id).success || !r.success) return fail(r.success ? "Mouvement invalide." : first(r.error));
  return rpcVoid("admin_reverse_movement", { p_movement_id: id, p_reason: r.data });
}

// --- Récurrentes ------------------------------------------------------------
export async function createRecurring(input: RecurringInput): Promise<ActionResult> {
  const p = recurringSchema.safeParse(input);
  if (!p.success) return fail(first(p.error));
  const v = p.data;
  if (v.endDate && v.endDate < v.startDate) return fail("La date de fin précède la date de début.");
  const { supabase } = await requireAdmin();
  const building = await getBuilding(supabase);
  const { error } = await supabase.from("recurring_expenses").insert({
    building_id: building.id,
    label: v.label,
    amount: dec(v.amount),
    category_id: v.categoryId,
    supplier_id: v.supplierId ?? null,
    axis: v.axis,
    frequency: v.frequency,
    start_date: v.startDate,
    end_date: v.endDate ?? null,
  });
  if (error) return fail(dbError(error));
  return planRecurring();
}

export async function updateRecurring(id: string, patch: { amount?: string; active?: boolean; endDate?: string | null }) {
  if (!uuid.safeParse(id).success) return fail("Récurrence invalide.");
  const values: Record<string, unknown> = {};
  if (patch.amount !== undefined) {
    const a = z.string().regex(/^\d+(?:[.,]\d{1,2})?$/).safeParse(patch.amount.trim());
    if (!a.success || toCents(a.data) <= 0) return fail("Montant invalide.");
    values.amount = dec(a.data);
  }
  if (patch.active !== undefined) values.active = patch.active;
  if (patch.endDate !== undefined) values.end_date = patch.endDate;
  const { supabase } = await requireAdmin();
  const { error } = await supabase.from("recurring_expenses").update(values).eq("id", id);
  if (error) return fail(dbError(error));
  return planRecurring();
}

export async function planRecurring(): Promise<ActionResult> {
  return rpcVoid("admin_plan_recurring", {});
}
export async function skipOccurrence(id: string) {
  if (!uuid.safeParse(id).success) return fail("Échéance invalide.");
  return rpcVoid("admin_skip_occurrence", { p_occurrence_id: id });
}

// --- Budgets ----------------------------------------------------------------
export async function setBudgetLine(input: BudgetLineInput): Promise<ActionResult> {
  const p = budgetLineSchema.safeParse(input);
  if (!p.success) return fail(first(p.error));
  const v = p.data;
  const { supabase } = await requireAdmin();
  const building = await getBuilding(supabase);
  let { data: budget } = await supabase.from("budgets").select("id").eq("year", v.year).maybeSingle();
  if (!budget) {
    const r = await supabase.from("budgets").insert({ building_id: building.id, year: v.year }).select("id").single();
    if (r.error) return fail(dbError(r.error));
    budget = r.data;
  }
  let q = supabase.from("budget_lines").select("id").eq("budget_id", budget.id).eq("category_id", v.categoryId);
  q = v.month === null ? q.is("month", null) : q.eq("month", v.month);
  const { data: existing } = await q.maybeSingle();
  const amount = dec(v.amount);
  const r = existing
    ? await supabase.from("budget_lines").update({ amount }).eq("id", existing.id)
    : await supabase.from("budget_lines").insert({ budget_id: budget.id, category_id: v.categoryId, month: v.month, amount });
  if (r.error) return fail(dbError(r.error));
  done();
  return ok(undefined);
}

export async function deleteBudgetLine(id: string): Promise<ActionResult> {
  if (!uuid.safeParse(id).success) return fail("Ligne invalide.");
  const { supabase } = await requireAdmin();
  const { error } = await supabase.from("budget_lines").delete().eq("id", id);
  if (error) return fail(dbError(error));
  done();
  return ok(undefined);
}

// --- Catégories et fournisseurs ----------------------------------------------
export async function saveCategory(input: z.input<typeof categorySchema>): Promise<ActionResult> {
  const p = categorySchema.safeParse(input);
  if (!p.success) return fail(first(p.error));
  const v = p.data;
  const { supabase } = await requireAdmin();
  const values = { name: v.name, default_axis: v.axis, archived_at: v.archived ? new Date().toISOString() : null };
  const r = v.id
    ? await supabase.from("expense_categories").update(values).eq("id", v.id)
    : await supabase.from("expense_categories").insert({ ...values, building_id: (await getBuilding(supabase)).id, sort_order: 100 });
  if (r.error) return fail(dbError(r.error));
  done();
  return ok(undefined);
}

export async function saveSupplier(input: z.input<typeof supplierSchema>): Promise<ActionResult> {
  const p = supplierSchema.safeParse(input);
  if (!p.success) return fail(first(p.error));
  const v = p.data;
  const { supabase } = await requireAdmin();
  const values = { name: v.name, phone: v.phone || null, email: v.email || null, notes: v.notes || null };
  const r = v.id
    ? await supabase.from("suppliers").update(values).eq("id", v.id)
    : await supabase.from("suppliers").insert({ ...values, building_id: (await getBuilding(supabase)).id });
  if (r.error) return fail(dbError(r.error));
  done();
  return ok(undefined);
}
