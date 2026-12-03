import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { Kpi, PageHeader } from "@/components/status";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { requireAdmin } from "@/domains/auth/session";
import { todayCasablanca } from "@/domains/apartments/queries";
import { listDocuments, listExpenses } from "@/domains/finance/queries";
import { addMonths, monthOf } from "@/lib/format";
import { addCents, dbCents, formatCents } from "@/lib/money";
import { MonthNav, parseMonth } from "../_components/month-nav";
import { ExpenseList } from "./expense-list";

export const metadata: Metadata = { title: "Dépenses" };

export default async function ExpensesPage({ searchParams }: { searchParams: Promise<{ mois?: string }> }) {
  const { supabase } = await requireAdmin();
  const month = parseMonth((await searchParams).mois, monthOf(todayCasablanca()));
  const expenses = await listExpenses(supabase, month, addMonths(month, 1));
  const docs = await listDocuments(supabase, "expense", expenses.map((e) => e.id));
  const validated = expenses.filter((e) => e.status === "validated");
  const total = addCents(...validated.map((e) => dbCents(e.amount)));
  const drafts = expenses.filter((e) => e.status === "draft");
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Dépenses" description="Une dépense validée débite la caisse ; elle ne se modifie pas, elle s'annule par contrepassation.">
        <MonthNav base="/admin/depenses" month={month} />
        <Link href="/admin/depenses/nouvelle" className={buttonVariants()}>
          <Plus /> Nouvelle dépense
        </Link>
      </PageHeader>
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Dépenses validées" value={formatCents(total)} hint={`${validated.length} dépense(s)`} />
        <Kpi label="Brouillons" value={String(drafts.length)} hint={formatCents(addCents(...drafts.map((e) => dbCents(e.amount))))} tone={drafts.length ? "warning" : undefined} />
      </section>
      <Card>
        <CardContent className="px-0 pt-2 md:px-5">
          <ExpenseList
            expenses={expenses}
            docs={Object.fromEntries(expenses.map((e) => [e.id, docs.filter((d) => d.entity_id === e.id).map((d) => ({ id: d.id, name: d.file_name }))]))}
          />
        </CardContent>
      </Card>
    </div>
  );
}
