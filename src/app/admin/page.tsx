import type { Metadata } from "next";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAdmin } from "@/domains/auth/session";
import { listApartments } from "@/domains/apartments/queries";
import { formatMAD } from "@/lib/money";

export const metadata: Metadata = { title: "Tableau de bord" };

export default async function DashboardPage() {
  const { supabase } = await requireAdmin();
  const [{ data: cash, error }, apartments] = await Promise.all([
    supabase.from("cash_balance").select("name, opening_balance, total_in, total_out, balance").single(),
    listApartments(supabase),
  ]);
  if (error) throw new Error(error.message);
  const fiber = apartments.filter((a) => a.fiber_active).length;

  const kpis = [
    { label: "Solde de la caisse", value: formatMAD(cash.balance), hint: `Solde initial ${formatMAD(cash.opening_balance)}` },
    { label: "Encaissements", value: formatMAD(cash.total_in), hint: "Validés, depuis l'ouverture" },
    { label: "Décaissements", value: formatMAD(cash.total_out), hint: "Validés, depuis l'ouverture" },
    { label: "Abonnés fibre", value: `${fiber} / 15`, hint: `${15 - fiber} sans fibre` },
  ];

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Tableau de bord</h1>
        <p className="text-sm text-muted-foreground">Données réelles de la base. Les modules financiers arrivent en phases 2 et 3.</p>
      </header>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {kpis.map((k) => (
          <Card key={k.label}>
            <CardHeader className="pb-1">
              <CardDescription>{k.label}</CardDescription>
              <CardTitle className="text-xl tabular-nums md:text-2xl">{k.value}</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-xs text-muted-foreground">{k.hint}</p>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
