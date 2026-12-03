"use client";
import { useState } from "react";
import { dh, sum, today, uid } from "@/lib/calc";
import type { Work, WorkStatus } from "@/lib/types";
import { Bar, CaisseSelect, Empty, Field, NumberInput, TextInput, type TabProps } from "../ui";

const STATUSES: WorkStatus[] = ["prévu", "en cours", "terminé"];

export default function Travaux({ data, update }: TabProps) {
  const [caisseId, setCaisseId] = useState(data.settings.defaultCaisseId);
  const [form, setForm] = useState({ title: "", budget: "", quote: "", description: "" });

  function add(e: React.FormEvent) {
    e.preventDefault();
    if (!form.title) return;
    update((d) => {
      d.works.unshift({
        id: uid(), title: form.title.trim(), description: form.description.trim(),
        budget: Number(form.budget) || 0, quotePerApt: Number(form.quote) || 0, status: "prévu", startDate: today(),
      });
    });
    setForm({ title: "", budget: "", quote: "", description: "" });
  }

  const patch = (id: string, p: Partial<Work>) =>
    update((d) => {
      const w = d.works.find((x) => x.id === id);
      if (w) Object.assign(w, p);
    });

  function remove(w: Work) {
    const linked = data.expenses.filter((e) => e.workId === w.id).length + data.payments.filter((p) => p.workId === w.id).length;
    if (!confirm(`Supprimer le chantier « ${w.title} » ?${linked ? `\n${linked} opération(s) liée(s) : les dépenses seront conservées, les appels de fonds encaissés seront supprimés.` : ""}`)) return;
    update((d) => {
      d.works = d.works.filter((x) => x.id !== w.id);
      d.payments = d.payments.filter((p) => p.workId !== w.id);
      for (const e of d.expenses) if (e.workId === w.id) delete e.workId;
    });
  }

  function toggleShare(w: Work, apt: number) {
    const paid = sum(data.payments.filter((p) => p.workId === w.id && p.apt === apt), (p) => p.amount);
    if (paid >= w.quotePerApt) {
      if (!confirm(`Annuler la participation de l'appt ${apt} (${dh(paid)}) ?`)) return;
      update((d) => { d.payments = d.payments.filter((p) => !(p.workId === w.id && p.apt === apt)); });
    } else {
      update((d) => {
        d.payments.push({ id: uid(), apt, kind: "travaux", workId: w.id, amount: w.quotePerApt - paid, date: today(), caisseId });
      });
    }
  }

  return (
    <div className="stack-lg">
      <details className="card collapsible">
        <summary>➕ Nouveau chantier</summary>
        <form onSubmit={add} className="form-grid">
          <Field label="Intitulé" grow>
            <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Ex. Étanchéité de la terrasse" />
          </Field>
          <Field label="Budget estimé (DH)">
            <input inputMode="decimal" value={form.budget} onChange={(e) => setForm({ ...form, budget: e.target.value })} placeholder="0" />
          </Field>
          <Field label="Appel de fonds / appt (DH)">
            <input inputMode="decimal" value={form.quote} onChange={(e) => setForm({ ...form, quote: e.target.value })} placeholder="0 = payé par la caisse" />
          </Field>
          <Field label="Description" grow>
            <input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Entreprise, devis, détails…" />
          </Field>
          <div className="field end"><button className="btn primary" disabled={!form.title}>Créer</button></div>
        </form>
        {Number(form.budget) > 0 && (
          <p className="muted small">
            Astuce : {dh(Number(form.budget))} ÷ {data.apartments.length} appts = {dh(Number(form.budget) / data.apartments.length)} par appartement.
          </p>
        )}
      </details>

      {data.works.length === 0 && <Empty>Aucun gros travaux enregistré.</Empty>}

      {data.works.map((w) => {
        const spent = sum(data.expenses.filter((e) => e.workId === w.id), (e) => e.amount);
        const collected = sum(data.payments.filter((p) => p.workId === w.id), (p) => p.amount);
        const expected = w.quotePerApt * data.apartments.length;
        return (
          <section key={w.id} className="card">
            <div className="row-between wrap">
              <div className="grow">
                <TextInput value={w.title} onCommit={(v) => v && patch(w.id, { title: v })} />
              </div>
              <div className="row gap-s">
                <select className={`compact status-${w.status.replace(" ", "-")}`} value={w.status} onChange={(e) => patch(w.id, { status: e.target.value as WorkStatus })}>
                  {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
                <button className="icon-btn" onClick={() => remove(w)} title="Supprimer">✕</button>
              </div>
            </div>
            <TextInput value={w.description} onCommit={(v) => patch(w.id, { description: v })} placeholder="Description…" />

            <div className="form-grid tight">
              <Field label="Budget (DH)"><NumberInput value={w.budget} onCommit={(n) => patch(w.id, { budget: n })} /></Field>
              <Field label="Appel de fonds / appt"><NumberInput value={w.quotePerApt} onCommit={(n) => patch(w.id, { quotePerApt: n })} /></Field>
              <Field label="Début"><input type="date" value={w.startDate} onChange={(e) => patch(w.id, { startDate: e.target.value })} /></Field>
            </div>

            <div className="stack-s">
              <div className="row-between small"><span>Dépensé</span><span>{dh(spent)} / {dh(w.budget)}</span></div>
              <Bar value={spent} max={w.budget || spent} />
              {w.quotePerApt > 0 && (
                <>
                  <div className="row-between small"><span>Fonds collectés</span><span>{dh(collected)} / {dh(expected)}</span></div>
                  <Bar value={collected} max={expected} />
                </>
              )}
            </div>

            {w.quotePerApt > 0 && (
              <>
                <div className="row-between wrap">
                  <h3>Participation par appartement</h3>
                  <span className="row gap-s small">Encaisser dans <CaisseSelect data={data} value={caisseId} onChange={setCaisseId} /></span>
                </div>
                <div className="apt-chips">
                  {data.apartments.map((a) => {
                    const paid = sum(data.payments.filter((p) => p.workId === w.id && p.apt === a.num), (p) => p.amount);
                    const st = paid >= w.quotePerApt ? "paid" : paid > 0 ? "partial" : "late";
                    return (
                      <button key={a.num} className={`apt-chip ${st}`} onClick={() => toggleShare(w, a.num)} title={a.owner}>
                        <strong>{a.num}</strong>
                        <span>{st === "paid" ? "✓" : paid > 0 ? dh(paid) : "—"}</span>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
            <p className="muted small">Pour imputer une facture à ce chantier, choisissez-le dans « Nouvelle dépense ».</p>
          </section>
        );
      })}
    </div>
  );
}
