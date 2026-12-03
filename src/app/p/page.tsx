import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Wifi, WifiOff } from "lucide-react";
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
          <p className="text-center text-xs text-muted-foreground">
            Le détail de vos cotisations et paiements sera disponible prochainement.
          </p>
        </>
      )}
      <p className="mt-auto pt-6 text-center text-xs text-muted-foreground">
        Lien personnel et confidentiel — ne le transférez pas.
      </p>
    </main>
  );
}
