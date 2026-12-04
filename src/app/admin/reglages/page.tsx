import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, FolderCog, History, KeyRound, PiggyBank } from "lucide-react";
import { PageHeader } from "@/components/status";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAdmin } from "@/domains/auth/session";
import { todayCasablanca } from "@/domains/apartments/queries";
import { addMonths, formatMonth, monthOf } from "@/lib/format";
import { formatMAD } from "@/lib/money";
import { RuleForm } from "../tarifs/rule-form";
import { FiberSwitches, type FiberRow } from "./fiber-switches";

export const metadata: Metadata = { title: "Réglages" };

export default async function SettingsPage() {
  const { supabase } = await requireAdmin();
  const today = todayCasablanca();
  const [rules, apts, fibers] = await Promise.all([
    supabase.from("contribution_rules").select("component, amount, effective_from, effective_to").order("effective_from"),
    supabase.from("apartments").select("id, number, owner_name").order("number"),
    supabase.from("fiber_subscriptions").select("apartment_id, start_date, end_date"),
  ]);
  for (const r of [rules, apts, fibers]) if (r.error) throw new Error(r.error.message);

  // Tarif applicable au mois en cours (ou au premier mois de cotisation s'il est à venir)
  const ref = monthOf(today);
  const current = (c: "syndic" | "fibre") => {
    const list = (rules.data ?? []).filter((r) => r.component === c);
    return list.find((r) => r.effective_from <= ref && (!r.effective_to || r.effective_to > ref)) ?? list.find((r) => r.effective_from > ref);
  };
  const upcoming = (rules.data ?? []).filter((r) => r.effective_from > ref && current(r.component as "syndic" | "fibre") !== r);

  const rows: FiberRow[] = (apts.data ?? []).map((a) => {
    const open = (fibers.data ?? []).find((f) => f.apartment_id === a.id && (!f.end_date || f.end_date > today));
    return { number: a.number, owner: a.owner_name, open: !!open, since: open?.start_date ?? null };
  });
  const syndic = current("syndic");
  const fibre = current("fibre");

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Réglages" description="Montants des cotisations et abonnements fibre." />

      <Card>
        <CardHeader>
          <CardTitle>Cotisations mensuelles</CardTitle>
          <CardDescription>Le syndic est obligatoire pour les 15 appartements, la fibre seulement pour les abonnés.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border p-4">
              <p className="text-sm text-muted-foreground">Syndic</p>
              <p className="text-2xl font-semibold tabular-nums">{formatMAD(syndic?.amount)}</p>
              <p className="text-xs text-muted-foreground">par mois</p>
            </div>
            <div className="rounded-xl border p-4">
              <p className="text-sm text-muted-foreground">Fibre</p>
              <p className="text-2xl font-semibold tabular-nums">{formatMAD(fibre?.amount)}</p>
              <p className="text-xs text-muted-foreground">par mois, si abonné</p>
            </div>
          </div>
          {upcoming.length > 0 && (
            <ul className="text-sm">
              {upcoming.map((r) => (
                <li key={`${r.component}-${r.effective_from}`} className="capitalize">
                  {r.component} : {formatMAD(r.amount)} à partir de {formatMonth(r.effective_from)}
                </li>
              ))}
            </ul>
          )}
          <details className="rounded-xl border p-4">
            <summary className="cursor-pointer text-sm font-medium">Modifier un montant</summary>
            <p className="mt-2 mb-3 text-xs text-muted-foreground">
              Le nouveau montant s&apos;applique à partir du mois choisi. Les mois déjà ouverts gardent leur montant.
            </p>
            <RuleForm minMonth={addMonths(monthOf(today), 1)} />
          </details>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Fibre par appartement</CardTitle>
          <CardDescription>Activez ou arrêtez l&apos;abonnement. Aucun changement sur les mois déjà facturés.</CardDescription>
        </CardHeader>
        <CardContent>
          <FiberSwitches rows={rows} today={today} />
        </CardContent>
      </Card>

      <Card className="overflow-hidden">
        <ul className="divide-y">
          {[
            { href: "/admin/compte", label: "Mon compte (mot de passe)", icon: <KeyRound /> },
            { href: "/admin/categories", label: "Catégories de dépenses", icon: <FolderCog /> },
            { href: "/admin/budgets", label: "Budgets", icon: <PiggyBank /> },
            { href: "/admin/tarifs", label: "Historique des tarifs", icon: <History /> },
          ].map((l) => (
            <li key={l.href}>
              <Link href={l.href} className="flex items-center gap-3 px-4 py-3 text-sm font-medium hover:bg-muted/40 [&_svg]:size-4">
                {l.icon}
                <span className="flex-1">{l.label}</span>
                <ChevronRight className="text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
