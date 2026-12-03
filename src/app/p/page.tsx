import type { Metadata } from "next";
import { cookies } from "next/headers";
import { FileText, Wifi, WifiOff } from "lucide-react";
import { DueStatusBadge } from "@/components/status";
import { COMPONENT_LABEL, METHOD_LABEL, formatDate, formatMonth } from "@/lib/format";
import { dbCents, formatMAD } from "@/lib/money";
import { BrandMark } from "@/components/brand";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { fetchPortalSituation } from "@/domains/portal/server";
import { PORTAL_COOKIE } from "@/domains/portal/token";
import { PortalMessage, TokenExchange } from "./token-exchange";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Mon espace" };

export default async function PortalPage() {
  const token = (await cookies()).get(PORTAL_COOKIE)?.value;
  const result = token ? await fetchPortalSituation(token) : null;

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-4 px-4 py-6">
      <header className="flex items-center gap-3">
        <BrandMark />
        <div className="leading-tight">
          <p className="text-xs text-muted-foreground">IMMEUBLE 31</p>
          <p className="text-sm font-semibold">Espace copropriétaire</p>
        </div>
      </header>

      {/* Toujours monté : un nouveau lien (#jeton) remplace la session existante */}
      {!result?.ok && <TokenExchange hasSession={false} quiet={result?.ok === false && result.error !== "invalid"} />}
      {result?.ok === false && result.error === "rate_limited" && (
        <PortalMessage title="Trop de tentatives" body="Réessayez dans quelques minutes." />
      )}
      {result?.ok === false && result.error === "unavailable" && (
        <PortalMessage title="Service momentanément indisponible" body="Réessayez dans quelques instants." />
      )}

      {result?.ok && (
        <>
          <TokenExchange hasSession />
          <Card>
            <CardHeader>
              <p className="text-sm text-muted-foreground">{result.data.building.name}</p>
              <CardTitle className="text-2xl">Appartement {result.data.apartment.number}</CardTitle>
              {result.data.apartment.owner_name && (
                <p className="text-sm text-muted-foreground">{result.data.apartment.owner_name}</p>
              )}
            </CardHeader>
            <CardContent className="flex items-center gap-2 text-sm">
              {result.data.apartment.fiber_active ? (
                <><Wifi className="size-4 text-success" /> Abonné à la fibre optique</>
              ) : (
                <><WifiOff className="size-4 text-muted-foreground" /> Non abonné à la fibre optique</>
              )}
            </CardContent>
          </Card>
          <PortalDetails data={result.data} />
        </>
      )}
      <p className="mt-auto pt-6 text-center text-xs text-muted-foreground">
        Lien personnel et confidentiel — ne le transférez pas.
      </p>
    </main>
  );
}

function PortalDetails({ data }: { data: import("@/domains/portal/server").PortalSituation }) {
  const { summary } = data;
  const arrears = dbCents(summary.arrears);
  const outstanding = dbCents(summary.outstanding);
  const months = [...new Set(data.dues.map((d) => d.month))];
  return (
    <>
      <Card className={arrears > 0 ? "border-danger/30" : outstanding > 0 ? "border-warning/30" : "border-success/30"}>
        <CardContent className="flex flex-col gap-1 p-5">
          <p className="text-sm text-muted-foreground">{arrears > 0 ? "Montant en retard" : outstanding > 0 ? "Reste à payer" : "Situation"}</p>
          <p className={`text-3xl font-semibold tabular-nums ${arrears > 0 ? "text-danger" : outstanding > 0 ? "text-warning" : "text-success"}`}>
            {arrears > 0 ? formatMAD(summary.arrears) : outstanding > 0 ? formatMAD(summary.outstanding) : "À jour"}
          </p>
          {arrears > 0 && outstanding > arrears && (
            <p className="text-xs text-muted-foreground">Reste à payer au total : {formatMAD(summary.outstanding)}</p>
          )}
          {dbCents(summary.credit) > 0 && (
            <p className="text-xs text-muted-foreground">Avance disponible : {formatMAD(summary.credit)}</p>
          )}
          <p className="pt-1 text-xs text-muted-foreground">Cotisations exigibles le 1er du mois, en retard à partir du 10.</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Mes cotisations</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {months.length === 0 && <p className="text-sm text-muted-foreground">Aucune cotisation pour le moment.</p>}
          {months.map((m) => (
            <div key={m} className="rounded-lg border p-3">
              <p className="mb-2 text-sm font-medium capitalize">{formatMonth(m)}</p>
              <ul className="flex flex-col gap-1.5">
                {data.dues
                  .filter((d) => d.month === m)
                  .map((d) => (
                    <li key={d.component} className="flex items-center justify-between gap-2 text-sm">
                      <span>
                        {COMPONENT_LABEL[d.component]} · {formatMAD(d.amount_due)}
                      </span>
                      <span className="flex items-center gap-2">
                        {dbCents(d.remaining) > 0 && dbCents(d.paid) > 0 && (
                          <span className="text-xs text-muted-foreground">reste {formatMAD(d.remaining)}</span>
                        )}
                        <DueStatusBadge status={d.status} />
                      </span>
                    </li>
                  ))}
              </ul>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Mes paiements</CardTitle>
        </CardHeader>
        <CardContent>
          {data.payments.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucun paiement enregistré.</p>
          ) : (
            <ul className="divide-y">
              {data.payments.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-2 py-2.5 text-sm">
                  <div>
                    <p className="font-medium tabular-nums">{formatMAD(p.amount)}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatDate(p.paid_on)} · {METHOD_LABEL[p.method]}
                    </p>
                  </div>
                  <a href={`/api/portal/receipts/${p.id}`} target="_blank" rel="noopener" className="flex items-center gap-1 text-xs font-medium text-primary hover:underline">
                    <FileText className="size-4" /> Reçu
                  </a>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {data.cash_balance !== null && (
        <Card>
          <CardContent className="flex items-center justify-between p-5 text-sm">
            <span className="text-muted-foreground">Solde de la caisse de l&apos;immeuble</span>
            <span className="font-semibold tabular-nums">{formatMAD(data.cash_balance)}</span>
          </CardContent>
        </Card>
      )}
    </>
  );
}
