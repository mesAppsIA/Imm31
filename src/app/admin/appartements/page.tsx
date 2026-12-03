import type { Metadata } from "next";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { requireAdmin } from "@/domains/auth/session";
import { listApartments } from "@/domains/apartments/queries";

export const metadata: Metadata = { title: "Appartements" };

const STATUS: Record<string, string> = { owner_occupied: "Occupé (propriétaire)", rented: "Loué", vacant: "Vacant" };

export default async function ApartmentsPage() {
  const { supabase } = await requireAdmin();
  const apartments = await listApartments(supabase);
  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Appartements</h1>
        <p className="text-sm text-muted-foreground">Les 15 lots de l&apos;immeuble. Fiches détaillées en phase 2.</p>
      </header>
      <Card className="overflow-hidden">
        <ul className="divide-y">
          {apartments.map((a) => (
            <li key={a.id} className="flex items-center gap-4 px-4 py-3">
              <span className="grid size-9 place-items-center rounded-lg bg-secondary text-sm font-semibold text-secondary-foreground">
                {a.number}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{a.owner_name ?? `Appartement ${a.number}`}</p>
                <p className="text-xs text-muted-foreground">{STATUS[a.status]}</p>
              </div>
              <div className="flex flex-wrap justify-end gap-1.5">
                <Badge tone={a.fiber_active ? "primary" : "neutral"}>{a.fiber_active ? "Fibre" : "Sans fibre"}</Badge>
                <Badge tone={a.portal_active ? "success" : "neutral"}>{a.portal_active ? "Lien actif" : "Aucun lien"}</Badge>
              </div>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
