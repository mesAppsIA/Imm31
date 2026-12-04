import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Plus } from "lucide-react";
import { Kpi, PageHeader } from "@/components/status";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAdmin } from "@/domains/auth/session";
import { todayCasablanca } from "@/domains/apartments/queries";
import { getBuilding, listBalances, listDues, listPayments } from "@/domains/contributions/queries";
import { formatDate } from "@/lib/format";
import { formatMAD } from "@/lib/money";
import type { GridRule } from "@/domains/contributions/grid";
import { ApartmentForm } from "./apartment-form";
import { DuesTable } from "./dues-table";
import { FiberCard } from "./fiber-card";
import { MonthGrid, type MonthPayment } from "./month-grid";
import { PaymentsList } from "./payments-list";
import { PortalLinkCard } from "./portal-link-card";

export async function generateMetadata({ params }: { params: Promise<{ number: string }> }): Promise<Metadata> {
  return { title: `Appartement ${(await params).number}` };
}

export default async function ApartmentPage({ params }: { params: Promise<{ number: string }> }) {
  const n = Number((await params).number);
  if (!Number.isInteger(n) || n < 1 || n > 15) notFound();
  const { supabase } = await requireAdmin();

  const { data: apt, error } = await supabase
    .from("apartments")
    .select("id, number, owner_name, phone, email, status, notes")
    .eq("number", n)
    .single();
  if (error || !apt) notFound();

  const [fibers, tokens, dues, payments, balances, rules, building] = await Promise.all([
    supabase.from("fiber_subscriptions").select("id, start_date, end_date, note, created_at").eq("apartment_id", apt.id).order("start_date", { ascending: false }),
    supabase.from("portal_tokens").select("created_at, revoked_at").eq("apartment_id", apt.id).order("created_at", { ascending: false }).limit(5),
    listDues(supabase, { apartmentNumber: n }),
    listPayments(supabase, { apartmentId: apt.id, limit: 200 }),
    listBalances(supabase),
    supabase.from("contribution_rules").select("component, amount, effective_from, effective_to"),
    getBuilding(supabase),
  ]);
  for (const r of [fibers, tokens, rules]) if (r.error) throw new Error(r.error.message);
  const balance = balances.find((b) => b.apartment_id === apt.id);
  const activeToken = (tokens.data ?? []).find((t) => !t.revoked_at);

  // Paiements imputés sur chaque mois (pour afficher le reçu d'un mois coché)
  const dueMonth = new Map(dues.map((d) => [d.due_id, d.month]));
  const allocs = dueMonth.size
    ? await supabase
        .from("payment_allocations")
        .select("due_id, payment_transactions!inner(id, receipt_no, paid_on, status)")
        .in("due_id", [...dueMonth.keys()])
    : { data: [], error: null };
  if (allocs.error) throw new Error(allocs.error.message);
  const monthPayments = new Map<string, MonthPayment>();
  for (const a of (allocs.data ?? []) as unknown as { due_id: string; payment_transactions: { id: string; receipt_no: number; paid_on: string; status: string } }[]) {
    const p = a.payment_transactions;
    const month = dueMonth.get(a.due_id);
    if (!month || p.status === "cancelled") continue;
    monthPayments.set(`${month}|${p.id}`, { month, payment_id: p.id, receipt_no: p.receipt_no, paid_on: p.paid_on });
  }

  return (
    <div className="flex flex-col gap-6">
      <Link href="/admin/appartements" className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Appartements
      </Link>
      <PageHeader title={`Appartement ${n}`} description={apt.owner_name ?? "Copropriétaire non renseigné"}>
        <Link href={`/admin/paiements/nouveau?appt=${n}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
          <Plus /> Autre montant
        </Link>
      </PageHeader>

      <Card>
        <CardHeader>
          <CardTitle>Cotisations</CardTitle>
          <CardDescription>Cochez les mois payés : le total se calcule, puis « Encaisser ». Un reçu est créé.</CardDescription>
        </CardHeader>
        <CardContent>
          <MonthGrid
            apartment={n}
            today={todayCasablanca()}
            start={building.contributions_start}
            dues={dues}
            rules={(rules.data ?? []) as GridRule[]}
            fibers={(fibers.data ?? []).map((f) => ({ start_date: f.start_date, end_date: f.end_date }))}
            credit={balance?.credit ?? 0}
            payments={[...monthPayments.values()]}
          />
        </CardContent>
      </Card>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="En retard" value={formatMAD(balance?.arrears)} tone={Number(balance?.arrears) > 0 ? "danger" : undefined} />
        <Kpi label="Reste à payer" value={formatMAD(balance?.outstanding)} tone={Number(balance?.outstanding) > 0 ? "warning" : undefined} />
        <Kpi label="Avance" value={formatMAD(balance?.credit)} />
        <Kpi label="Total versé" value={formatMAD(balance?.total_received)} tone="success" />
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Fiche</CardTitle>
            <CardDescription>Coordonnées du copropriétaire (modifications journalisées).</CardDescription>
          </CardHeader>
          <CardContent>
            <ApartmentForm
              apartment={{
                number: apt.number,
                owner_name: apt.owner_name ?? "",
                phone: apt.phone ?? "",
                email: apt.email ?? "",
                status: apt.status,
                notes: apt.notes ?? "",
              }}
            />
          </CardContent>
        </Card>
        <div className="flex flex-col gap-6">
          <FiberCard apartment={n} today={todayCasablanca()} subscriptions={fibers.data ?? []} />
          <PortalLinkCard
            apartment={n}
            ownerName={apt.owner_name}
            phone={apt.phone}
            activeSince={activeToken ? formatDate(activeToken.created_at) : null}
          />
        </div>
      </div>

      <Card className="overflow-hidden">
        <CardHeader>
          <CardTitle>Échéances</CardTitle>
          <CardDescription>Montants figés à la génération. Les corrections passent par une régularisation motivée.</CardDescription>
        </CardHeader>
        <CardContent className="px-0 md:px-5">
          <DuesTable dues={dues} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Paiements</CardTitle>
          <CardDescription>Un paiement n&apos;est jamais supprimé : l&apos;annulation crée une contrepassation en caisse.</CardDescription>
        </CardHeader>
        <CardContent className="px-0 md:px-5">
          <PaymentsList payments={payments} />
        </CardContent>
      </Card>
    </div>
  );
}
