import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

export type Axis = "syndic" | "fibre" | "travaux" | "divers";
export const AXIS_LABEL: Record<Axis, string> = { syndic: "Syndic", fibre: "Fibre", travaux: "Travaux", divers: "Divers" };
export const KIND_LABEL: Record<string, string> = {
  contribution_payment: "Cotisation",
  project_payment: "Appel de fonds",
  other_income: "Recette diverse",
  expense: "Dépense",
  reversal: "Contrepassation",
  adjustment: "Écart de caisse",
};
export const FREQ_LABEL = { monthly: "Mensuelle", quarterly: "Trimestrielle", semiannual: "Semestrielle", annual: "Annuelle" } as const;

const must = <T>(r: { data: T | null; error: { message: string } | null }): T => {
  if (r.error) throw new Error(r.error.message);
  return r.data as T;
};

export interface Category {
  id: string;
  name: string;
  default_axis: Axis;
  archived_at: string | null;
}
export interface Supplier {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  notes: string | null;
}
export const listCategories = async (s: SupabaseClient): Promise<Category[]> =>
  must(await s.from("expense_categories").select("id, name, default_axis, archived_at").order("sort_order").order("name"));
export const listSuppliers = async (s: SupabaseClient): Promise<Supplier[]> =>
  must(await s.from("suppliers").select("id, name, phone, email, notes").order("name"));

export interface ExpenseRow {
  id: string;
  label: string;
  amount: number;
  expense_date: string;
  axis: Axis;
  method: string;
  reference: string | null;
  comment: string | null;
  status: "draft" | "validated" | "cancelled";
  cancel_reason: string | null;
  created_by: string | null;
  recurring_occurrence_id: string | null;
  expense_categories: { name: string } | null;
  suppliers: { name: string } | null;
}
export async function listExpenses(s: SupabaseClient, from: string, to: string): Promise<ExpenseRow[]> {
  const rows = must(
    await s
      .from("expenses")
      .select("id, label, amount, expense_date, axis, method, reference, comment, status, cancel_reason, created_by, recurring_occurrence_id, expense_categories(name), suppliers(name)")
      .gte("expense_date", from)
      .lt("expense_date", to)
      .order("expense_date", { ascending: false })
      .order("created_at", { ascending: false }),
  );
  return rows as unknown as ExpenseRow[];
}

export interface DocumentRow {
  id: string;
  entity_id: string;
  file_name: string;
}
export async function listDocuments(s: SupabaseClient, entityType: string, ids: string[]): Promise<DocumentRow[]> {
  if (!ids.length) return [];
  return must(
    await s.from("documents").select("id, entity_id, file_name").eq("entity_type", entityType).in("entity_id", ids).is("deleted_at", null),
  );
}

export interface JournalRow {
  id: string;
  seq: number;
  movement_date: string;
  direction: "in" | "out";
  amount: number;
  kind: string;
  axis: Axis;
  description: string;
  reversed: boolean;
  reverses_id: string | null;
  balance_after: number;
}
export async function listJournal(s: SupabaseClient, from: string, to: string, axis?: Axis): Promise<JournalRow[]> {
  let q = s
    .from("cash_journal")
    .select("id, seq, movement_date, direction, amount, kind, axis, description, reversed, reverses_id, balance_after")
    .gte("movement_date", from)
    .lt("movement_date", to);
  if (axis) q = q.eq("axis", axis);
  return must(await q.order("movement_date", { ascending: false }).order("seq", { ascending: false }).limit(1000));
}

export interface BudgetRow {
  year: number;
  month: number | null;
  category_id: string;
  category_name: string;
  budget: number;
  spent: number;
  percent: number | null;
  alert: "ok" | "warning" | "critical" | "over";
}
export const listBudgetConsumption = async (s: SupabaseClient, year: number): Promise<BudgetRow[]> =>
  must(await s.from("budget_consumption").select("*").eq("year", year).order("category_name").order("month", { nullsFirst: true }));

export const ALERT: Record<BudgetRow["alert"], { label: string; tone: "success" | "warning" | "danger" }> = {
  ok: { label: "OK", tone: "success" },
  warning: { label: "≥ 75 %", tone: "warning" },
  critical: { label: "≥ 90 %", tone: "danger" },
  over: { label: "Dépassé", tone: "danger" },
};
