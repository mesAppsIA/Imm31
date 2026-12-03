"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";

/**
 * Lit le jeton dans le fragment de l'URL (#…), qui n'est jamais transmis au serveur ni dans le Referer,
 * l'échange contre un cookie sécurisé, puis l'efface de la barre d'adresse.
 */
export function TokenExchange({ hasSession, quiet = false }: { hasSession: boolean; quiet?: boolean }) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "exchanging" | "error" | "rate_limited">("idle");

  useEffect(() => {
    const token = window.location.hash.slice(1);
    if (!token) {
      // Cookie périmé (lien révoqué) : on le supprime
      if (!hasSession) fetch("/api/portal/session", { method: "DELETE", credentials: "same-origin" }).catch(() => {});
      return;
    }
    history.replaceState(null, "", window.location.pathname);
    setState("exchanging");
    fetch("/api/portal/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
      credentials: "same-origin",
    })
      .then((r) => {
        if (r.ok) {
          setState("idle");
          router.refresh();
        } else setState(r.status === 429 ? "rate_limited" : "error");
      })
      .catch(() => setState("error"));
  }, [router, hasSession]);

  if (state === "exchanging")
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> Ouverture de votre espace…
      </div>
    );
  if (state === "rate_limited") return <PortalMessage title="Trop de tentatives" body="Réessayez dans quelques minutes." />;
  if (state === "error" || (!hasSession && !quiet))
    return (
      <PortalMessage
        title="Lien invalide ou expiré"
        body="Ce lien n'est pas (ou plus) valable. Demandez votre lien personnel au syndic."
      />
    );
  return null;
}

export function PortalMessage({ title, body }: { title: string; body: string }) {
  return (
    <div className="rounded-2xl border bg-card p-6 text-center shadow-xs">
      <h1 className="text-lg font-semibold">{title}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{body}</p>
    </div>
  );
}
