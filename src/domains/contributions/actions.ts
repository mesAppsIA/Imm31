"use server";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/domains/auth/session";
import { dbError, fail, ok, type ActionResult } from "@/lib/action";
import { toCents, toDecimal } from "@/lib/money";
import { adjustSchema, cancelSchema, fiberSchema, monthSchema, paymentSchema, ruleSchema, type PaymentInput } from "./schema";

const dec = (v: string) => toDecimal(toCents(v));

export async function generateMonth(month: string): Promise<ActionResult<{ created: number }>> {
  const parsed = monthSchema.safeParse(month);
  if (!parsed.success) return fail("Mois invalide.");
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase.rpc("admin_generate_month", { p_month: parsed.data });
  if (error) return fail(dbError(error));
  revalidatePath("/admin", "layout");
  return ok({ created: data as number });
}

export async function recordPayment(
  input: PaymentInput,
): Promise<ActionResult<{ paymentId: string; receiptNo: number; duplicate: boolean }>> {
  const parsed = paymentSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Saisie invalide.");
  const p = parsed.data;
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase.rpc("admin_record_payment", {
    p_apartment_number: p.apartment,
    p_amount: dec(p.amount),
    p_paid_on: p.paidOn,
    p_method: p.method,
    p_idempotency_key: p.idempotencyKey,
    p_reference: p.reference || null,
    p_note: p.note || null,
    p_allocations: p.allocations?.length ? p.allocations.map((a) => ({ due_id: a.due_id, amount: dec(a.amount) })) : null,
  });
  if (error) return fail(dbError(error));
  const r = data as { payment_id: string; receipt_no: number; duplicate: boolean };
  revalidatePath("/admin", "layout");
  return ok({ paymentId: r.payment_id, receiptNo: r.receipt_no, duplicate: r.duplicate });
}

export async function cancelPayment(input: { paymentId: string; reason: string }): Promise<ActionResult> {
  const parsed = cancelSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Saisie invalide.");
  const { supabase } = await requireAdmin();
  const { error } = await supabase.rpc("admin_cancel_payment", {
    p_payment_id: parsed.data.paymentId,
    p_reason: parsed.data.reason,
  });
  if (error) return fail(dbError(error));
  revalidatePath("/admin", "layout");
  return ok(undefined);
}

export async function adjustDue(input: { dueId: string; amount: string; reason: string }): Promise<ActionResult> {
  const parsed = adjustSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Saisie invalide.");
  const { supabase } = await requireAdmin();
  const { error } = await supabase.rpc("admin_adjust_due", {
    p_due_id: parsed.data.dueId,
    p_amount: dec(parsed.data.amount),
    p_reason: parsed.data.reason,
  });
  if (error) return fail(dbError(error));
  revalidatePath("/admin", "layout");
  return ok(undefined);
}

export async function setFiber(input: { apartment: number; active: boolean; date: string; note?: string }): Promise<ActionResult> {
  const parsed = fiberSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Saisie invalide.");
  const { supabase } = await requireAdmin();
  const { error } = await supabase.rpc("admin_set_fiber", {
    p_apartment_number: parsed.data.apartment,
    p_active: parsed.data.active,
    p_date: parsed.data.date,
    p_note: parsed.data.note || null,
  });
  if (error) return fail(dbError(error));
  revalidatePath("/admin", "layout");
  return ok(undefined);
}

export async function setRule(input: { component: "syndic" | "fibre"; amount: string; effectiveFrom: string }): Promise<ActionResult> {
  const parsed = ruleSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Saisie invalide.");
  const { supabase } = await requireAdmin();
  const { error } = await supabase.rpc("admin_set_rule", {
    p_component: parsed.data.component,
    p_amount: dec(parsed.data.amount),
    p_effective_from: parsed.data.effectiveFrom,
  });
  if (error) return fail(dbError(error));
  revalidatePath("/admin", "layout");
  return ok(undefined);
}
