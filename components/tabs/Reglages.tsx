"use client";
import { useRef, useState } from "react";
import { caisseBalances, dh, uid } from "@/lib/calc";
import type { AppData } from "@/lib/types";
import { Field, NumberInput, TextInput, type TabProps } from "../ui";

export default function Reglages({ data, update, storage }: TabProps & { storage: string }) {
  const [newCat, setNewCat] = useState("");
  const [newCaisse, setNewCaisse] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const balances = caisseBalances(data);
  const s = data.settings;

  const setS = (p: Partial<AppData["settings"]>) => update((d) => { Object.assign(d.settings, p); });

  function exportJson() {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `syndic-imm31-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  function exportCsv() {
    const rows = [["type", "date", "appartement", "libellé", "catégorie", "mois", "montant", "caisse"]];
    const cn = (id: string) => data.caisses.find((c) => c.id === id)?.name ?? id;
    for (const p of data.payments) rows.push(["recette", p.date, String(p.apt), p.kind, "", p.period ?? "", String(p.amount), cn(p.caisseId)]);
    for (const e of data.expenses) rows.push(["dépense", e.date, "", e.label, e.category, "", String(-e.amount), cn(e.caisseId)]);
    const csv = rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(";")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv" }));
    a.download = `operations-imm31-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  }

  async function importJson(f: File) {
    try {
      const d = JSON.parse(await f.text()) as AppData;
      if (!Array.isArray(d.apartments) || !d.settings) throw new Error();
      if (!confirm("Remplacer TOUTES les données actuelles par celles du fichier ?")) return;
      update((draft) => { Object.assign(draft, d); });
    } catch {
      alert("Fichier invalide.");
    }
  }

  async function logout() {
    await fetch("/api/logout", { method: "POST" });
    window.location.href = "/login";
  }

  const caisseUsed = (id: string) =>
    data.payments.some((p) => p.caisseId === id) || data.expenses.some((e) => e.caisseId === id) ||
    data.movements.some((m) => m.caisseId === id || m.toCaisseId === id) || data.recurring.some((r) => r.caisseId === id);

  return (
    <div className="stack-lg">
      <section className="card">
        <h2>Immeuble & cotisations</h2>
        <div className="form-grid">
          <Field label="Nom de l'immeuble" grow>
            <TextInput value={s.buildingName} onCommit={(v) => v && setS({ buildingName: v })} />
          </Field>
          <Field label="Frais de syndic (DH/mois)">
            <NumberInput value={s.fraisSyndic} onCommit={(n) => setS({ fraisSyndic: n })} />
          </Field>
          <Field label="Frais fibre (DH/mois)">
            <NumberInput value={s.fraisFibre} onCommit={(n) => setS({ fraisFibre: n })} />
          </Field>
          <Field label="Début des cotisations">
            <input type="month" value={s.startMonth} onChange={(e) => e.target.value && setS({ startMonth: e.target.value })} />
          </Field>
        </div>
        <p className="muted small">Les retards sont calculés à partir du mois de début.</p>
      </section>

      <section className="card">
        <h2>Caisses</h2>
        <ul className="list">
          {data.caisses.map((c) => (
            <li key={c.id} className="caisse-row">
              <TextInput value={c.name} onCommit={(v) => v && update((d) => { d.caisses.find((x) => x.id === c.id)!.name = v; })} />
              <Field label="Solde initial">
                <NumberInput value={c.initial} onCommit={(n) => update((d) => { d.caisses.find((x) => x.id === c.id)!.initial = n; })} />
              </Field>
              <span className="muted small">Solde : {dh(balances[c.id] ?? 0)}</span>
              <label className="row gap-s small">
                <input type="radio" name="defcaisse" checked={s.defaultCaisseId === c.id} onChange={() => setS({ defaultCaisseId: c.id })} />
                par défaut
              </label>
              {!caisseUsed(c.id) && data.caisses.length > 1 && (
                <button className="icon-btn" onClick={() => update((d) => {
                  d.caisses = d.caisses.filter((x) => x.id !== c.id);
                  if (d.settings.defaultCaisseId === c.id) d.settings.defaultCaisseId = d.caisses[0].id;
                })}>✕</button>
              )}
            </li>
          ))}
        </ul>
        <form className="row gap-s" onSubmit={(e) => {
          e.preventDefault();
          if (!newCaisse.trim()) return;
          update((d) => { d.caisses.push({ id: uid(), name: newCaisse.trim(), initial: 0 }); });
          setNewCaisse("");
        }}>
          <input value={newCaisse} onChange={(e) => setNewCaisse(e.target.value)} placeholder="Nouvelle caisse" />
          <button className="btn">Ajouter</button>
        </form>
      </section>

      <section className="card">
        <h2>Catégories de dépenses</h2>
        <div className="chips">
          {s.categories.map((c) => (
            <span key={c} className="chip">
              {c}
              <button onClick={() => update((d) => { d.settings.categories = d.settings.categories.filter((x) => x !== c); })} aria-label={`Retirer ${c}`}>×</button>
            </span>
          ))}
        </div>
        <form className="row gap-s" onSubmit={(e) => {
          e.preventDefault();
          const v = newCat.trim();
          if (!v || s.categories.includes(v)) return;
          update((d) => { d.settings.categories.push(v); });
          setNewCat("");
        }}>
          <input value={newCat} onChange={(e) => setNewCat(e.target.value)} placeholder="Nouvelle catégorie" />
          <button className="btn">Ajouter</button>
        </form>
      </section>

      <section className="card">
        <h2>Sauvegarde</h2>
        <p className="muted small">Stockage : <b>{storage}</b>. Pensez à exporter une sauvegarde de temps en temps.</p>
        <div className="row gap-s wrap">
          <button className="btn" onClick={exportJson}>Exporter (JSON)</button>
          <button className="btn" onClick={exportCsv}>Exporter les opérations (Excel/CSV)</button>
          <button className="btn ghost" onClick={() => fileRef.current?.click()}>Importer…</button>
          <input ref={fileRef} type="file" accept="application/json" hidden onChange={(e) => e.target.files?.[0] && importJson(e.target.files[0])} />
        </div>
      </section>

      <button className="btn ghost danger" onClick={logout}>Se déconnecter</button>
    </div>
  );
}
