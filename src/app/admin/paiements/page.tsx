import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/status";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { requireAdmin } from "@/domains/auth/session";
import { listPayments } from "@/domains/contributions/queries";
import { PaymentsList } from "../_components/payments-list";

export const metadata: Metadata = { title: "Paiements" };

export default async function PaymentsPage() {
  const { supabase } = await requireAdmin();
  const payments = await listPayments(supabase, { limit: 200 });
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Paiements" description="200 derniers paiements. Chaque paiement est validé à la saisie et tracé en caisse.">
        <Link href="/admin/paiements/nouveau" className={buttonVariants()}>
          <Plus /> Nouveau paiement
        </Link>
      </PageHeader>
      <Card>
        <CardContent className="px-0 pt-2 md:px-5">
          <PaymentsList payments={payments} showApartment />
        </CardContent>
      </Card>
    </div>
  );
}
