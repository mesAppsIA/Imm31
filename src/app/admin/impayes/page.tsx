import type { Metadata } from "next";
import Link from "next/link";
import { MessageCircle, Plus } from "lucide-react";
import { Kpi, PageHeader } from "@/components/status";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { requireAdmin } from "@/domains/auth/session";
import { listBalances, listDues } from "@/domains/contributions/queries";
import { COMPONENT_LABEL, formatMonthShort } from "@/lib/format";
import { addCents, dbCents, formatCents, formatMAD } from "@/lib/money";
import { whatsappLink } from "@/lib/whatsapp";

export const metadata: Metadata = { title: "Impayés" };

export default async function ArrearsPage() {
  const { supabase } = await requireAdmin();
  const [balances, dues] = await Promise.all([listBalances(supabase), listDues(supabase, { openOnly: true })]);
  const late = balances.filter((b) => dbCents(b.arrears) > 0).sort((a, b) => dbCents(b.arrears) - dbCents(a.arrears));
  const total = addCents(...late.map((b) => dbCents(b.arrears)));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Impayés" description="Échéances non soldées après le 10 du mois. Relance en un clic par WhatsApp." />
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Total en retard" value={formatCents(total)} tone={total > 0 ? "danger" : "success"} />
        <Kpi label="Appartements concernés" value={`${late.length} / 15`} />
      </section>
      {late.length === 0 ? (
        <Card className="p-6 text-sm text-muted-foreground">Aucun impayé en retard. 🎉</Card>
      ) : (
        <Card className="overflow-hidden">
          <ul className="divide-y">
            {late.map((b) => {
              const lateDues = dues.filter((d) => d.apartment_id === b.apartment_id && d.status === "late").sort((x, y) => x.month.localeCompare(y.month));
              const detail = lateDues.map((d) => `${COMPONENT_LABEL[d.component]} ${formatMonthShort(d.month)} : ${formatMAD(d.remaining)}`).join(", ");
              const message =
                `Bonjour${b.owner_name ? ` ${b.owner_name}` : ""}, sauf erreur de notre part, il reste ${formatMAD(b.arrears)} ` +
                `à régler pour l'appartement ${b.number} (IMMEUBLE 31) : ${detail}. Merci de votre règlement. Le syndic.`;
              return (
                <li key={b.apartment_id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-danger-soft text-sm font-semibold text-danger">{b.number}</span>
                  <div className="min-w-0 flex-1">
                    <Link href={`/admin/appartements/${b.number}`} className="text-sm font-medium hover:underline">
                      {b.owner_name ?? `Appartement ${b.number}`}
                    </Link>
                    <p className="text-xs text-muted-foreground">{detail}</p>
                  </div>
                  <Badge tone="danger">{formatMAD(b.arrears)}</Badge>
                  <div className="flex gap-1">
                    <a
                      href={whatsappLink(b.phone, message)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={buttonVariants({ size: "sm", variant: "outline" })}
                      title={b.phone ? undefined : "Aucun téléphone : choisissez le contact dans WhatsApp"}
                    >
                      <MessageCircle /> Relancer
                    </a>
                    <Link href={`/admin/paiements/nouveau?appt=${b.number}`} className={buttonVariants({ size: "sm", variant: "ghost" })}>
                      <Plus /> Paiement
                    </Link>
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </div>
  );
}
