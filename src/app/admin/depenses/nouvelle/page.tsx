import type { Metadata } from "next";
import { z } from "zod";
import { PageHeader } from "@/components/status";
import { Card, CardContent } from "@/components/ui/card";
import { requireAdmin } from "@/domains/auth/session";
import { todayCasablanca } from "@/domains/apartments/queries";
import { listCategories, listSuppliers } from "@/domains/finance/queries";
import { ExpenseForm, type OccurrencePrefill } from "./expense-form";

export const metadata: Metadata = { title: "Nouvelle dépense" };

export default async function NewExpensePage({ searchParams }: { searchParams: Promise<{ occurrence?: string }> }) {
  const { supabase } = await requireAdmin();
  const occId = z.uuid().safeParse((await searchParams).occurrence);
  const [categories, suppliers] = await Promise.all([listCategories(supabase), listSuppliers(supabase)]);
  let occurrence: OccurrencePrefill | undefined;
  if (occId.success) {
    const { data } = await supabase
      .from("recurring_occurrences")
      .select("id, due_date, amount, status, recurring_expenses(label, category_id, supplier_id, axis)")
      .eq("id", occId.data)
      .eq("status", "planned")
      .maybeSingle();
    const r = data?.recurring_expenses as unknown as { label: string; category_id: string; supplier_id: string | null; axis: string } | null;
    if (data && r) occurrence = { id: data.id, dueDate: data.due_date, amount: String(data.amount), label: r.label, categoryId: r.category_id, supplierId: r.supplier_id, axis: r.axis };
  }
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Nouvelle dépense" description={occurrence ? `Paiement de l'échéance récurrente « ${occurrence.label} »` : "Validée immédiatement (débit de caisse), ou enregistrée comme brouillon."} />
      <Card>
        <CardContent className="p-5">
          <ExpenseForm
            today={todayCasablanca()}
            categories={categories.filter((c) => !c.archived_at).map((c) => ({ id: c.id, name: c.name, axis: c.default_axis }))}
            suppliers={suppliers.map((s) => ({ id: s.id, name: s.name }))}
            occurrence={occurrence}
          />
        </CardContent>
      </Card>
    </div>
  );
}
