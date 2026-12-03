import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { PageHeader } from "@/components/status";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { requireAdmin } from "@/domains/auth/session";
import { listApartments } from "@/domains/apartments/queries";
import { listBalances } from "@/domains/contributions/queries";
import { dbCents, formatMAD } from "@/lib/money";

export const metadata: Metadata = { title: "Appartements" };

const STATUS: Record<string, string> = { owner_occupied: "Occupé (propriétaire)", rented: "Loué", vacant: "Vacant" };

export default async function ApartmentsPage() {
  const { supabase } = await requireAdmin();
  const [apartments, balances] = await Promise.all([listApartments(supabase), listBalances(supabase)]);
  const byId = new Map(balances.map((b) => [b.apartment_id, b]));
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Appartements" description="Les 15 lots de l'immeuble : fiche, fibre, lien privé et situation." />
      <Card className="overflow-hidden">
        <ul className="divide-y">
          {apartments.map((a) => {
            const b = byId.get(a.id);
            const arrears = dbCents(b?.arrears);
            const outstanding = dbCents(b?.outstanding);
            const credit = dbCents(b?.credit);
            return (
              <li key={a.id}>
                <Link href={`/admin/appartements/${a.number}`} className="flex items-center gap-4 px-4 py-3 hover:bg-muted/40">
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-secondary text-sm font-semibold text-secondary-foreground">
                    {a.number}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{a.owner_name ?? `Appartement ${a.number}`}</p>
                    <p className="text-xs text-muted-foreground">{STATUS[a.status]}</p>
                  </div>
                  <div className="flex flex-wrap justify-end gap-1.5">
                    {arrears > 0 ? (
                      <Badge tone="danger">Retard {formatMAD(b?.arrears)}</Badge>
                    ) : outstanding > 0 ? (
                      <Badge tone="warning">À payer {formatMAD(b?.outstanding)}</Badge>
                    ) : (
                      <Badge tone="success">À jour</Badge>
                    )}
                    {credit > 0 && <Badge tone="neutral">Avance {formatMAD(b?.credit)}</Badge>}
                    <Badge tone={a.fiber_active ? "primary" : "neutral"} className="hidden sm:inline-flex">
                      {a.fiber_active ? "Fibre" : "Sans fibre"}
                    </Badge>
                    <Badge tone={a.portal_active ? "success" : "neutral"} className="hidden sm:inline-flex">
                      {a.portal_active ? "Lien actif" : "Aucun lien"}
                    </Badge>
                  </div>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                </Link>
              </li>
            );
          })}
        </ul>
      </Card>
    </div>
  );
}
