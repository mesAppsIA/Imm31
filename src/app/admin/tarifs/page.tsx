import type { Metadata } from "next";
import { PageHeader } from "@/components/status";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { requireAdmin } from "@/domains/auth/session";
import { todayCasablanca } from "@/domains/apartments/queries";
import { COMPONENT_LABEL, addMonths, formatMonth, monthOf, type Component } from "@/lib/format";
import { formatMAD } from "@/lib/money";
import { RuleForm } from "./rule-form";

export const metadata: Metadata = { title: "Tarifs" };

export default async function RulesPage() {
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase
    .from("contribution_rules")
    .select("id, component, amount, effective_from, effective_to")
    .order("component")
    .order("effective_from", { ascending: false });
  if (error) throw new Error(error.message);
  const today = todayCasablanca();
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Tarifs" description="Historique des tarifs. Un changement s'applique à partir d'un 1er du mois, jamais rétroactivement." />
      <Card className="overflow-hidden">
        <Table>
          <THead>
            <tr>
              <TH>Composante</TH>
              <TH className="text-right">Montant mensuel</TH>
              <TH>Du</TH>
              <TH>Au</TH>
              <TH />
            </tr>
          </THead>
          <TBody>
            {(data ?? []).map((r) => {
              const current = r.effective_from <= today && (!r.effective_to || r.effective_to > today);
              return (
                <TR key={r.id}>
                  <TD>{COMPONENT_LABEL[r.component as Component]}</TD>
                  <TD className="text-right tabular-nums">{formatMAD(r.amount)}</TD>
                  <TD className="capitalize">{formatMonth(r.effective_from)}</TD>
                  <TD className="capitalize">{r.effective_to ? formatMonth(addMonths(r.effective_to, -1)) : "—"}</TD>
                  <TD>{current ? <Badge tone="success">En vigueur</Badge> : r.effective_from > today ? <Badge>À venir</Badge> : null}</TD>
                </TR>
              );
            })}
          </TBody>
        </Table>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Nouveau tarif</CardTitle>
          <CardDescription>Les échéances déjà générées gardent leur montant. Le syndic reste obligatoire pour les 15 appartements.</CardDescription>
        </CardHeader>
        <CardContent>
          <RuleForm minMonth={addMonths(monthOf(today), 1)} />
        </CardContent>
      </Card>
    </div>
  );
}
