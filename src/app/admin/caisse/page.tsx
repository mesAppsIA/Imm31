import type { Metadata } from "next";
import Link from "next/link";
import { Kpi, PageHeader } from "@/components/status";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { requireAdmin } from "@/domains/auth/session";
import { todayCasablanca } from "@/domains/apartments/queries";
import { AXIS_LABEL, KIND_LABEL, listJournal, type Axis } from "@/domains/finance/queries";
import { addMonths, formatDate, monthOf } from "@/lib/format";
import { addCents, dbCents, formatCents, formatMAD } from "@/lib/money";
import { MonthNav, parseMonth } from "../_components/month-nav";
import { MovementForm, ReverseButton } from "./cash-client";

export const metadata: Metadata = { title: "Caisse" };

const AXES: Axis[] = ["syndic", "fibre", "travaux", "divers"];

export default async function CashPage({ searchParams }: { searchParams: Promise<{ mois?: string; axe?: string }> }) {
  const sp = await searchParams;
  const { supabase } = await requireAdmin();
  const today = todayCasablanca();
  const month = parseMonth(sp.mois, monthOf(today));
  const axis = AXES.includes(sp.axe as Axis) ? (sp.axe as Axis) : undefined;
  const [{ data: cash, error }, rows] = await Promise.all([
    supabase.from("cash_balance").select("opening_balance, opening_date, total_in, total_out, balance").single(),
    listJournal(supabase, month, addMonths(month, 1), axis),
  ]);
  if (error) throw new Error(error.message);
  const sum = (dir: "in" | "out") => addCents(...rows.filter((r) => r.direction === dir).map((r) => dbCents(r.amount)));
  const balance = dbCents(cash.balance);
  const extra = axis ? `&axe=${axis}` : "";

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Caisse" description="Caisse unique. Solde = solde initial + entrées − sorties. Aucune suppression : corrections par contrepassation.">
        <MonthNav base="/admin/caisse" month={month} extra={extra} />
      </PageHeader>
      {balance < 0 && (
        <p role="alert" className="rounded-lg bg-danger-soft px-4 py-3 text-sm text-danger">
          Solde négatif : vérifiez les saisies ou enregistrez l&apos;apport correspondant.
        </p>
      )}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Solde actuel" value={formatMAD(cash.balance)} tone={balance < 0 ? "danger" : undefined} hint={`Initial ${formatMAD(cash.opening_balance)} au ${formatDate(cash.opening_date)}`} />
        <Kpi label="Entrées du mois" value={formatCents(sum("in"))} tone="success" hint={axis ? `Axe ${AXIS_LABEL[axis]}` : "Tous axes"} />
        <Kpi label="Sorties du mois" value={formatCents(sum("out"))} hint={axis ? `Axe ${AXIS_LABEL[axis]}` : "Tous axes"} />
        <Kpi label="Total des entrées / sorties" value={`${formatMAD(cash.total_in)} / ${formatMAD(cash.total_out)}`} />
      </section>

      <div className="flex flex-wrap gap-2 text-sm">
        <span className="py-1 text-muted-foreground">Axe :</span>
        <Link href={`/admin/caisse?mois=${month.slice(0, 7)}`}>
          <Badge tone={!axis ? "primary" : "neutral"}>Tous</Badge>
        </Link>
        {AXES.map((a) => (
          <Link key={a} href={`/admin/caisse?mois=${month.slice(0, 7)}&axe=${a}`}>
            <Badge tone={axis === a ? "primary" : "neutral"}>{AXIS_LABEL[a]}</Badge>
          </Link>
        ))}
      </div>

      <Card className="overflow-hidden">
        <Table>
          <THead>
            <tr>
              <TH>Date</TH>
              <TH>Libellé</TH>
              <TH>Type</TH>
              <TH>Axe</TH>
              <TH className="text-right">Entrée</TH>
              <TH className="text-right">Sortie</TH>
              <TH className="text-right">Solde</TH>
              <TH><span className="sr-only">Actions</span></TH>
            </tr>
          </THead>
          <TBody>
            {rows.length === 0 && (
              <tr>
                <TD colSpan={8} className="text-muted-foreground">
                  Aucun mouvement ce mois-ci.
                </TD>
              </tr>
            )}
            {rows.map((r) => (
              <TR key={r.id} className={r.reversed ? "text-muted-foreground" : ""}>
                <TD className="whitespace-nowrap">{formatDate(r.movement_date)}</TD>
                <TD className="min-w-56">
                  <span className={r.reversed ? "line-through" : ""}>{r.description}</span>
                </TD>
                <TD className="whitespace-nowrap text-xs">{KIND_LABEL[r.kind] ?? r.kind}</TD>
                <TD className="text-xs">{AXIS_LABEL[r.axis]}</TD>
                <TD className="text-right text-success tabular-nums">{r.direction === "in" ? formatMAD(r.amount) : ""}</TD>
                <TD className="text-right tabular-nums">{r.direction === "out" ? formatMAD(r.amount) : ""}</TD>
                <TD className="text-right font-medium tabular-nums">{axis ? "—" : formatMAD(r.balance_after)}</TD>
                <TD className="text-right">
                  {(r.kind === "other_income" || r.kind === "adjustment") && !r.reversed && <ReverseButton id={r.id} />}
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Autre mouvement</CardTitle>
          <CardDescription>
            Recette diverse (ex. remboursement) ou écart de caisse constaté. Les cotisations et dépenses se saisissent depuis leurs pages.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <MovementForm today={today} />
        </CardContent>
      </Card>
    </div>
  );
}
