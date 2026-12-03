import type { Metadata } from "next";
import { PageHeader } from "@/components/status";
import { Card, CardContent } from "@/components/ui/card";
import { requireAdmin } from "@/domains/auth/session";
import { todayCasablanca } from "@/domains/apartments/queries";
import { listBalances, listDues } from "@/domains/contributions/queries";
import { PaymentForm } from "./payment-form";

export const metadata: Metadata = { title: "Nouveau paiement" };

export default async function NewPaymentPage({ searchParams }: { searchParams: Promise<{ appt?: string }> }) {
  const { supabase } = await requireAdmin();
  const appt = Number((await searchParams).appt);
  const [dues, balances] = await Promise.all([listDues(supabase, { openOnly: true }), listBalances(supabase)]);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Nouveau paiement"
        description="Le paiement est validé immédiatement. Par défaut, il couvre les échéances les plus anciennes ; le surplus devient une avance."
      />
      <Card>
        <CardContent className="p-5">
          <PaymentForm
            today={todayCasablanca()}
            initialApartment={Number.isInteger(appt) && appt >= 1 && appt <= 15 ? appt : undefined}
            openDues={dues.map((d) => ({
              due_id: d.due_id,
              apartment: d.apartment_number,
              month: d.month,
              component: d.component,
              remaining: String(d.remaining),
              status: d.status,
            }))}
            apartments={balances.map((b) => ({ number: b.number, owner: b.owner_name, credit: String(b.credit) }))}
          />
        </CardContent>
      </Card>
    </div>
  );
}
