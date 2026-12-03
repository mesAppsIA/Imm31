import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Component, DueStatus, PaymentMethod } from "@/lib/format";

export interface DueRow {
  due_id: string;
  apartment_id: string;
  apartment_number: number;
  month: string;
  component: Component;
  amount: number;
  adjustments: number;
  amount_due: number;
  paid: number;
  remaining: number;
  status: DueStatus;
  late_from: string;
}
export interface BalanceRow {
  apartment_id: string;
  number: number;
  owner_name: string | null;
  phone: string | null;
  total_due: number;
  total_allocated: number;
  outstanding: number;
  arrears: number;
  late_count: number;
  total_received: number;
  credit: number;
}
export interface PaymentRow {
  id: string;
  receipt_no: number;
  apartment_id: string;
  amount: number;
  paid_on: string;
  method: PaymentMethod;
  reference: string | null;
  note: string | null;
  status: "pending" | "validated" | "cancelled";
  cancel_reason: string | null;
  cancelled_at: string | null;
  created_at: string;
  apartments?: { number: number } | null;
}

const must = <T>(r: { data: T | null; error: { message: string } | null }): T => {
  if (r.error) throw new Error(r.error.message);
  return r.data as T;
};

export async function listDues(
  supabase: SupabaseClient,
  filter: { month?: string; apartmentNumber?: number; openOnly?: boolean } = {},
): Promise<DueRow[]> {
  let q = supabase.from("due_balances").select("*");
  if (filter.month) q = q.eq("month", filter.month);
  if (filter.apartmentNumber) q = q.eq("apartment_number", filter.apartmentNumber);
  if (filter.openOnly) q = q.gt("remaining", 0);
  return must(await q.order("month", { ascending: false }).order("apartment_number").order("component", { ascending: true }));
}

export async function listBalances(supabase: SupabaseClient): Promise<BalanceRow[]> {
  return must(await supabase.from("apartment_balances").select("*").order("number"));
}

export async function listPayments(
  supabase: SupabaseClient,
  filter: { apartmentId?: string; limit?: number } = {},
): Promise<PaymentRow[]> {
  let q = supabase
    .from("payment_transactions")
    .select("id, receipt_no, apartment_id, amount, paid_on, method, reference, note, status, cancel_reason, cancelled_at, created_at, apartments(number)");
  if (filter.apartmentId) q = q.eq("apartment_id", filter.apartmentId);
  const rows = must(await q.order("paid_on", { ascending: false }).order("receipt_no", { ascending: false }).limit(filter.limit ?? 100));
  return rows as unknown as PaymentRow[];
}

export async function listPeriods(supabase: SupabaseClient): Promise<string[]> {
  const rows = must(await supabase.from("contribution_periods").select("month").order("month", { ascending: false }));
  return (rows as { month: string }[]).map((r) => r.month);
}

export async function getBuilding(supabase: SupabaseClient) {
  return must(
    await supabase.from("buildings").select("id, name, contributions_start, due_day, late_from_day").single(),
  ) as { id: string; name: string; contributions_start: string; due_day: number; late_from_day: number };
}
