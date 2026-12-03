"use client";
import { useEffect, useState } from "react";
import { aptSummary, dh } from "@/lib/calc";
import type { Apartment } from "@/lib/types";
import { TextInput, waLink, type TabProps } from "../ui";

export default function Apparts({ data, update, links }: TabProps & { links: Record<number, string> }) {
  const [origin, setOrigin] = useState("");
  const [copied, setCopied] = useState<number | null>(null);
  useEffect(() => setOrigin(window.location.origin), []);

  const patch = (num: number, p: Partial<Apartment>) =>
    update((d) => {
      const a = d.apartments.find((x) => x.num === num);
      if (a) Object.assign(a, p);
    });

  async function copy(num: number) {
    const url = origin + links[num];
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      prompt("Copiez le lien :", url);
    }
    setCopied(num);
    setTimeout(() => setCopied(null), 1500);
  }

  return (
    <div className="stack-lg">
      <p className="muted">
        Chaque appartement a un <b>lien personnel</b> pour consulter ses cotisations, sans mot de passe. Envoyez-le par WhatsApp.
      </p>
      <div className="apt-cards">
        {data.apartments.map((a) => {
          const s = aptSummary(data, a.num);
          const url = origin + links[a.num];
          const msg = `Bonjour${a.owner ? " " + a.owner : ""}, voici votre lien personnel pour suivre les cotisations de l'appartement ${a.num} (${data.settings.buildingName}) : ${url}`;
          return (
            <section key={a.num} className="card apt-card">
              <div className="row-between">
                <div className="row gap-s">
                  <span className="apt-badge">{a.num}</span>
                  <strong>Appartement {a.num}</strong>
                </div>
                <span className={`tag ${s.totalArrears > 0 ? "due" : "ok"}`}>
                  {s.totalArrears > 0 ? `Doit ${dh(s.totalArrears)}` : "À jour"}
                </span>
              </div>
              <div className="form-grid tight two">
                <TextInput value={a.owner} placeholder="Nom du propriétaire" onCommit={(v) => patch(a.num, { owner: v })} />
                <TextInput value={a.phone} type="tel" placeholder="Téléphone (06…)" onCommit={(v) => patch(a.num, { phone: v })} />
              </div>
              <label className="row gap-s small check">
                <input type="checkbox" checked={a.fibre} onChange={(e) => patch(a.num, { fibre: e.target.checked })} />
                Abonné à la fibre ({dh(data.settings.fraisFibre)}/mois)
              </label>
              <div className="row gap-s wrap">
                <button className="btn small" onClick={() => copy(a.num)}>{copied === a.num ? "✓ Copié" : "Copier le lien"}</button>
                <a className="btn small wa" href={waLink(a.phone, msg)} target="_blank" rel="noreferrer">Envoyer WhatsApp</a>
                <a className="btn small ghost" href={links[a.num]} target="_blank" rel="noreferrer">Voir la page ↗</a>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
