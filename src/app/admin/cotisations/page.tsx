import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { DueStatusBadge, Kpi, PageHeader } from "@/components/status";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { requireAdmin } from "@/domains/auth/session";
import { todayCasablanca } from "@/domains/apartments/queries";
import { getBuilding, listDues, listPeriods, type DueRow } from "@/domains/contributions/queries";
import { addMonths, formatMonth, monthOf } from "@/lib/format";
import { addCents, dbCents, formatCents, formatMAD } from "@/lib/money";
import { GenerateMonthButton } from "../_components/generate-month";

export const metadata: Metadata = { title: "Cotisations" };

export default async function ContributionsPage({ searchParams }: { searchParams: Promise<{ mois?: string }> }) {
  const { supabase } = await requireAdmin();
  const building = await getBuilding(supabase);
  const today = todayCasablanca();
  const q = (await searchParams).mois;
  const fallback = today < building.contributions_start ? building.contributions_start : monthOf(today);
  const month = q && /^\d{4}-\d{2}$/.test(q) ? `${q}-01` : fallback;

  const [dues, periods] = await Promise.all([listDues(supabase, { month }), listPeriods(supabase)]);
  const generated = periods.includes(month);
  const canGenerate = month >= building.contributions_start && month <= addMonths(monthOf(today), 1);

  const byApt = new Map<number, { syndic?: DueRow; fibre?: DueRow }>();
  for (const d of dues) byApt.set(d.apartment_number, { ...byApt.get(d.apartment_number), [d.component]: d });
  const sum = (k: "amount_due" | "paid" | "remaining") => addCents(...dues.map((d) => dbCents(d[k])));
  const expected = sum("amount_due");
  const paid = sum("paid");
  const nav = (n: number) => `/admin/cotisations?mois=${addMonths(month, n).slice(0, 7)}`;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Cotisations" description="Syndic 200 DH obligatoire · Fibre 100 DH pour les abonnés · Exigible le 1er, en retard à partir du 10.">
        <Link href={nav(-1)} className={buttonVariants({ variant: "outline", size: "icon" })} aria-label="Mois précédent">
          <ChevronLeft />
        </Link>
        <span className="flex h-9 items-center rounded-lg border bg-card px-3 text-sm font-medium capitalize">{formatMonth(month)}</span>
        <Link href={nav(1)} className={buttonVariants({ variant: "outline", size: "icon" })} aria-label="Mois suivant">
          <ChevronRight />
        </Link>
      </PageHeader>

      {!generated ? (
        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-5">
            <p className="text-sm text-muted-foreground">
              {month < building.contributions_start
                ? `Les cotisations commencent en ${formatMonth(building.contributions_start)}.`
                : `Les échéances de ${formatMonth(month)} ne sont pas générées.`}
            </p>
            {canGenerate && <GenerateMonthButton month={month} />}
          </CardContent>
        </Card>
      ) : (
        <>
          <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi label="Attendu" value={formatCents(expected)} hint={`${dues.length} échéances`} />
            <Kpi label="Encaissé" value={formatCents(paid)} tone="success" />
            <Kpi label="Reste dû" value={formatCents(sum("remaining"))} tone={sum("remaining") > 0 ? "warning" : undefined} />
            <Kpi label="Recouvrement" value={expected > 0 ? `${Math.round((paid / expected) * 100)} %` : "—"} />
          </section>
          <Card className="overflow-hidden">
            <Table>
              <THead>
                <tr>
                  <TH>Appt</TH>
                  <TH>Syndic</TH>
                  <TH>Fibre</TH>
                  <TH className="text-right">Dû</TH>
                  <TH className="text-right">Reste</TH>
                </tr>
              </THead>
              <TBody>
                {[...byApt.entries()]
                  .sort(([a], [b]) => a - b)
                  .map(([n, r]) => {
                    const due = addCents(dbCents(r.syndic?.amount_due), dbCents(r.fibre?.amount_due));
                    const rest = addCents(dbCents(r.syndic?.remaining), dbCents(r.fibre?.remaining));
                    return (
                      <TR key={n}>
                        <TD>
                          <Link href={`/admin/appartements/${n}`} className="font-medium hover:underline">
                            {n}
                          </Link>
                        </TD>
                        <TD>{r.syndic ? <DueStatusBadge status={r.syndic.status} /> : "—"}</TD>
                        <TD>{r.fibre ? <DueStatusBadge status={r.fibre.status} /> : <span className="text-xs text-muted-foreground">Non abonné</span>}</TD>
                        <TD className="text-right tabular-nums">{formatCents(due)}</TD>
                        <TD className="text-right font-medium tabular-nums">
                          {rest > 0 ? (
                            <Link href={`/admin/paiements/nouveau?appt=${n}`} className="hover:underline">
                              {formatCents(rest)}
                            </Link>
                          ) : (
                            formatMAD(0)
                          )}
                        </TD>
                      </TR>
                    );
                  })}
              </TBody>
            </Table>
          </Card>
        </>
      )}
    </div>
  );
}
