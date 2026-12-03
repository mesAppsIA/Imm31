import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Kpi, PageHeader } from "@/components/status";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAdmin } from "@/domains/auth/session";
import { todayCasablanca } from "@/domains/apartments/queries";
import { ALERT, listBudgetConsumption, listCategories } from "@/domains/finance/queries";
import { addCents, dbCents, formatCents, formatMAD } from "@/lib/money";
import { BudgetLineForm, DeleteLine } from "./budget-client";

export const metadata: Metadata = { title: "Budgets" };

const MONTHS = ["", "janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

export default async function BudgetsPage({ searchParams }: { searchParams: Promise<{ annee?: string }> }) {
  const { supabase } = await requireAdmin();
  const q = Number((await searchParams).annee);
  const year = Number.isInteger(q) && q >= 2020 && q <= 2100 ? q : Number(todayCasablanca().slice(0, 4)) < 2027 ? 2027 : Number(todayCasablanca().slice(0, 4));
  const [rows, categories, lines] = await Promise.all([
    listBudgetConsumption(supabase, year),
    listCategories(supabase),
    supabase.from("budget_lines").select("id, category_id, month, budgets!inner(year)").eq("budgets.year", year),
  ]);
  const annual = rows.filter((r) => r.month === null);
  const monthly = rows.filter((r) => r.month !== null);
  const totalBudget = addCents(...annual.map((r) => dbCents(r.budget)));
  const totalSpent = addCents(...annual.map((r) => dbCents(r.spent)));
  const lineId = (cat: string, month: number | null) => (lines.data ?? []).find((l) => l.category_id === cat && l.month === month)?.id;

  const bar = (r: (typeof rows)[number]) => {
    const pct = Math.min(100, Number(r.percent ?? (dbCents(r.spent) > 0 ? 100 : 0)));
    const color = r.alert === "ok" ? "bg-success" : r.alert === "warning" ? "bg-warning" : "bg-danger";
    return (
      <div className="h-2 w-full overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div className={`h-full ${color}`} style={{ width: `${pct}%` }} />
      </div>
    );
  };
  const row = (r: (typeof rows)[number], label: string) => (
    <li key={`${r.category_id}-${r.month}`} className="flex flex-col gap-1.5 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="font-medium capitalize">{label}</span>
        <span className="flex items-center gap-2">
          <span className="tabular-nums">
            {formatMAD(r.spent)} / {formatMAD(r.budget)}
            {r.percent !== null && <span className="text-muted-foreground"> · {r.percent} %</span>}
          </span>
          <Badge tone={ALERT[r.alert].tone}>{ALERT[r.alert].label}</Badge>
          {lineId(r.category_id, r.month) && <DeleteLine id={lineId(r.category_id, r.month)!} />}
        </span>
      </div>
      {bar(r)}
    </li>
  );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Budgets" description="Budget annuel et mensuel par catégorie. Alertes à 75 %, 90 % et 100 % des dépenses validées.">
        <Link href={`/admin/budgets?annee=${year - 1}`} className={buttonVariants({ variant: "outline", size: "icon" })} aria-label="Année précédente">
          <ChevronLeft />
        </Link>
        <span className="flex h-9 items-center rounded-lg border bg-card px-3 text-sm font-medium">{year}</span>
        <Link href={`/admin/budgets?annee=${year + 1}`} className={buttonVariants({ variant: "outline", size: "icon" })} aria-label="Année suivante">
          <ChevronRight />
        </Link>
      </PageHeader>
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label={`Budget ${year}`} value={formatCents(totalBudget)} />
        <Kpi label="Dépensé" value={formatCents(totalSpent)} tone={totalSpent > totalBudget && totalBudget > 0 ? "danger" : undefined} />
        <Kpi label="Disponible" value={formatCents((totalBudget - totalSpent) as typeof totalBudget)} />
        <Kpi label="Alertes" value={String(rows.filter((r) => r.alert !== "ok").length)} tone={rows.some((r) => r.alert !== "ok") ? "warning" : "success"} />
      </section>
      <Card>
        <CardHeader>
          <CardTitle>Annuel par catégorie</CardTitle>
          <CardDescription>Sans ligne annuelle, le budget annuel est la somme des lignes mensuelles.</CardDescription>
        </CardHeader>
        <CardContent>
          {annual.length === 0 ? <p className="text-sm text-muted-foreground">Aucun budget pour {year}.</p> : <ul className="divide-y">{annual.map((r) => row(r, r.category_name))}</ul>}
        </CardContent>
      </Card>
      {monthly.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Lignes mensuelles</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y">{monthly.map((r) => row(r, `${r.category_name} — ${MONTHS[r.month!]}`))}</ul>
          </CardContent>
        </Card>
      )}
      <Card>
        <CardHeader>
          <CardTitle>Définir une ligne de budget</CardTitle>
          <CardDescription>Une ligne existante (même catégorie, même période) est mise à jour.</CardDescription>
        </CardHeader>
        <CardContent>
          <BudgetLineForm year={year} categories={categories.filter((c) => !c.archived_at).map((c) => ({ id: c.id, name: c.name }))} />
        </CardContent>
      </Card>
    </div>
  );
}
