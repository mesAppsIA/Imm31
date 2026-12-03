"use client";
import { useState, useTransition } from "react";
import { Check, Copy, Link2, Loader2, MessageCircle, RefreshCw, ShieldOff } from "lucide-react";
import { FormError } from "@/components/status";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { issuePortalLink, revokePortalLink } from "@/domains/apartments/actions";
import { whatsappLink } from "@/lib/whatsapp";

export function PortalLinkCard({
  apartment,
  ownerName,
  phone,
  activeSince,
}: {
  apartment: number;
  ownerName: string | null;
  phone: string | null;
  activeSince: string | null;
}) {
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const issue = () => {
    if (activeSince && !confirm("Générer un nouveau lien ? L'ancien cessera immédiatement de fonctionner.")) return;
    setError(null);
    start(async () => {
      const r = await issuePortalLink(apartment);
      if (r.ok) setLink(`${window.location.origin}/p#${r.data.token}`);
      else setError(r.error);
    });
  };
  const revoke = () => {
    if (!confirm("Révoquer le lien ? Le copropriétaire n'aura plus accès à son espace.")) return;
    setError(null);
    start(async () => {
      const r = await revokePortalLink(apartment);
      if (r.ok) setLink(null);
      else setError(r.error);
    });
  };
  const copy = async () => {
    if (!link) return;
    await navigator.clipboard.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  const message = link
    ? `Bonjour${ownerName ? ` ${ownerName}` : ""}, voici votre lien personnel pour consulter les cotisations de l'appartement ${apartment} (IMMEUBLE 31) : ${link}\nCe lien est confidentiel, merci de ne pas le partager.`
    : "";

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Link2 className="size-4" /> Lien privé
          <Badge tone={activeSince || link ? "success" : "neutral"}>{activeSince || link ? "Actif" : "Aucun lien"}</Badge>
        </CardTitle>
        <CardDescription>
          {activeSince ? `Lien actif depuis le ${activeSince}. ` : ""}
          Le lien n&apos;est affiché qu&apos;une seule fois : il n&apos;est pas conservé en clair.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {link && (
          <div className="flex flex-col gap-2 rounded-lg border border-success/30 bg-success-soft/40 p-3">
            <p className="text-xs font-medium text-success">Nouveau lien — copiez-le maintenant</p>
            <Input readOnly value={link} aria-label="Lien privé" onFocus={(e) => e.currentTarget.select()} className="font-mono text-xs" />
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={copy}>
                {copied ? <Check /> : <Copy />} {copied ? "Copié" : "Copier"}
              </Button>
              <a className={buttonVariants({ size: "sm", variant: "outline" })} href={whatsappLink(phone, message)} target="_blank" rel="noopener noreferrer">
                <MessageCircle /> Envoyer par WhatsApp
              </a>
            </div>
          </div>
        )}
        <FormError message={error} />
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={issue} disabled={pending}>
            {pending ? <Loader2 className="animate-spin" /> : <RefreshCw />}
            {activeSince || link ? "Régénérer le lien" : "Générer le lien"}
          </Button>
          {(activeSince || link) && (
            <Button size="sm" variant="outline" onClick={revoke} disabled={pending}>
              <ShieldOff /> Révoquer
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
