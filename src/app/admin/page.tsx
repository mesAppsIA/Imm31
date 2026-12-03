import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Kpi, PageHeader } from "@/components/status";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { requireAdmin } from "@/domains/auth/session";
import { todayCasablanca } from "@/domains/apartments/queries";
import { getBuilding, listBalances, listDues, listPeriods } from "@/domains/contributions/queries";
import { addMonths, formatMonth, monthOf } from "@/lib/format";
import { addCents, dbCents, formatCents, formatMAD, type Cents } from "@/lib/money";
import { GenerateMonthButton } from "./_components/generate-month";

export const metadata: Metadata = { title: "Tableau de bord" };

const sum = (values: (number | string)[]) => addCents(...values.map((v) => dbCents(v)));

export default async function DashboardPage() {
  const { supabase } = await requireAdmin();
  const today = todayCasablanca();
  const month = monthOf(today);
  const [{ data: cash, error }, building, periods, monthDues, balances] = await Promise.all([
    supabase.from("cash_balance").select("opening_balance, total_in, total_out, balance").single(),
    getBuilding(supabase),
    listPeriods(supabase),
    listDues(supabase, { month }),
    listBalances(supabase),
  ]);
  if (error) throw new Error(error.message);

  const expected = sum(monthDues.map((d) => d.amount_due));
  const collected = sum(monthDues.map((d) => d.paid));
  const rest = (expected - collected) as Cents;
  const rate = expected > 0 ? Math.round((collected / expected) * 100) : null;
  const arrears = sum(balances.map((b) => b.arrears));
  const lateApts = balances.filter((b) => dbCents(b.arrears) > 0);
  const credit = sum(balances.map((b) => b.credit));
  const started = today >= building.contributions_start;
  const nextToGenerate = started
    ? periods.includes(month) ? null : month
    : addMonths(today, 1) >= building.contributions_start && !periods.includes(building.contributions_start)
      ? building.contributions_start
      : null;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Tableau de bord" description={started ? formatMonth(month) : `Cotisations à partir de ${formatMonth(building.contributions_start)}`} />

      {nextToGenerate && (
        <Card className="border-warning/40 bg-warning-soft/40">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
            <p className="text-sm">
              Les échéances de <strong>{formatMonth(nextToGenerate)}</strong> ne sont pas encore générées.
              {started ? " Elles le seront automatiquement chaque nuit." : ""}
            </p>
            <GenerateMonthButton month={nextToGenerate} />
          </CardContent>
        </Card>
      )}

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Attendu ce mois" value={formatCents(expected)} hint={`${monthDues.length} échéance(s)`} />
        <Kpi label="Encaissé ce mois" value={formatCents(collected)} tone="success" hint={rate === null ? "—" : `Taux de recouvrement ${rate} %`} />
        <Kpi label="Reste à encaisser" value={formatCents(rest)} tone={rest > 0 ? "warning" : undefined} />
        <Kpi label="Impayés (en retard)" value={formatCents(arrears)} tone={arrears > 0 ? "danger" : undefined} hint={`${lateApts.length} appartement(s)`} />
        <Kpi label="Solde de la caisse" value={formatMAD(cash.balance)} hint={`Solde initial ${formatMAD(cash.opening_balance)}`} />
        <Kpi label="Encaissements (total)" value={formatMAD(cash.total_in)} />
        <Kpi label="Décaissements (total)" value={formatMAD(cash.total_out)} />
        <Kpi label="Avances détenues" value={formatCents(credit)} hint="Paiements non encore affectés" />
      </section>

      <Card>
        <CardHeader className="flex-row items-center justify-between">
          <CardTitle>Appartements en retard</CardTitle>
          <Link href="/admin/impayes" className={buttonVariants({ variant: "ghost", size: "sm" })}>
            Relances <ArrowRight />
          </Link>
        </CardHeader>
        <CardContent>
          {lateApts.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucun impayé en retard.</p>
          ) : (
            <ul className="divide-y">
              {lateApts.map((b) => (
                <li key={b.apartment_id} className="flex items-center justify-between py-2 text-sm">
                  <Link href={`/admin/appartements/${b.number}`} className="hover:underline">
                    Appartement {b.number}
                    {b.owner_name ? ` — ${b.owner_name}` : ""}
                  </Link>
                  <span className="font-medium text-danger tabular-nums">{formatMAD(b.arrears)}</span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
