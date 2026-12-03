import type { Metadata } from "next";
import { PageHeader } from "@/components/status";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAdmin } from "@/domains/auth/session";
import { todayCasablanca } from "@/domains/apartments/queries";
import { FREQ_LABEL, listCategories, listSuppliers } from "@/domains/finance/queries";
import { RecurringForm, RecurringRow, OccurrenceRow, PlanButton } from "./recurring-client";

export const metadata: Metadata = { title: "Dépenses récurrentes" };

export default async function RecurringPage() {
  const { supabase } = await requireAdmin();
  const today = todayCasablanca();
  const [rec, occ, categories, suppliers] = await Promise.all([
    supabase.from("recurring_expenses").select("id, label, amount, frequency, start_date, end_date, active, axis, expense_categories(name)").order("active", { ascending: false }).order("label"),
    supabase
      .from("recurring_occurrences")
      .select("id, due_date, amount, status, recurring_expenses(label)")
      .eq("status", "planned")
      .order("due_date")
      .limit(60),
    listCategories(supabase),
    listSuppliers(supabase),
  ]);
  if (rec.error) throw new Error(rec.error.message);
  if (occ.error) throw new Error(occ.error.message);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Dépenses récurrentes" description="Prévisionnel : une échéance prévue ne débite jamais la caisse. Elle devient une dépense quand vous la payez.">
        <PlanButton />
      </PageHeader>
      <Card>
        <CardHeader>
          <CardTitle>Échéances à venir et en attente</CardTitle>
          <CardDescription>Planifiées automatiquement sur 90 jours.</CardDescription>
        </CardHeader>
        <CardContent className="px-0 md:px-5">
          {occ.data.length === 0 ? (
            <p className="px-5 text-sm text-muted-foreground md:px-0">Aucune échéance prévue.</p>
          ) : (
            <ul className="divide-y">
              {occ.data.map((o) => (
                <OccurrenceRow
                  key={o.id}
                  id={o.id}
                  label={(o.recurring_expenses as unknown as { label: string } | null)?.label ?? "—"}
                  dueDate={o.due_date}
                  amount={String(o.amount)}
                  overdue={o.due_date < today}
                />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Récurrences</CardTitle>
        </CardHeader>
        <CardContent className="px-0 md:px-5">
          {rec.data.length === 0 ? (
            <p className="px-5 text-sm text-muted-foreground md:px-0">Aucune récurrence.</p>
          ) : (
            <ul className="divide-y">
              {rec.data.map((r) => (
                <RecurringRow
                  key={r.id}
                  id={r.id}
                  label={r.label}
                  amount={String(r.amount)}
                  frequency={FREQ_LABEL[r.frequency as keyof typeof FREQ_LABEL]}
                  category={(r.expense_categories as unknown as { name: string } | null)?.name ?? ""}
                  startDate={r.start_date}
                  endDate={r.end_date}
                  active={r.active}
                />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Nouvelle récurrence</CardTitle>
        </CardHeader>
        <CardContent>
          <RecurringForm
            today={today}
            categories={categories.filter((c) => !c.archived_at).map((c) => ({ id: c.id, name: c.name, axis: c.default_axis }))}
            suppliers={suppliers.map((s) => ({ id: s.id, name: s.name }))}
          />
        </CardContent>
      </Card>
    </div>
  );
}
