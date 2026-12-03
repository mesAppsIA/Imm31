"use client";
import { useState } from "react";
import { dh, monthLabel, sum, today, uid, ym } from "@/lib/calc";
import type { Recurring } from "@/lib/types";
import { CaisseSelect, CategorySelect, Empty, Field, fmtDate, NumberInput, TextInput, type TabProps } from "../ui";

export default function Depenses({ data, update }: TabProps) {
  const [month, setMonth] = useState(ym());
  const [cat, setCat] = useState("");
  const list = data.expenses
    .filter((e) => (!month || e.date.startsWith(month)) && (!cat || e.category === cat))
    .sort((a, b) => b.date.localeCompare(a.date));

  return (
    <div className="stack-lg">
      <AddExpense data={data} update={update} />
      <RecurringSection data={data} update={update} />

      <section className="card">
        <div className="row-between wrap">
          <h2>Dépenses {month ? `de ${monthLabel(month)}` : "(toutes)"}</h2>
          <div className="row gap-s">
            <input type="month" className="compact" value={month} onChange={(e) => setMonth(e.target.value)} />
            <select className="compact" value={cat} onChange={(e) => setCat(e.target.value)}>
              <option value="">Toutes catégories</option>
              {data.settings.categories.map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>
        </div>
        {list.length === 0 ? (
          <Empty>Aucune dépense sur cette période.</Empty>
        ) : (
          <ul className="list">
            {list.map((e) => (
              <li key={e.id} className="row-between">
                <span>
                  {e.label}
                  {e.recurringId && <span className="tag">récurrente</span>}
                  {e.workId && <span className="tag">travaux</span>}
                  <br />
                  <span className="muted small">
                    {fmtDate(e.date)} · {e.category} · {data.caisses.find((c) => c.id === e.caisseId)?.name}
                  </span>
                </span>
                <span className="row gap-s">
                  <strong>{dh(e.amount)}</strong>
                  <button
                    className="icon-btn"
                    title="Supprimer"
                    onClick={() => confirm(`Supprimer « ${e.label} » ?`) && update((d) => { d.expenses = d.expenses.filter((x) => x.id !== e.id); })}
                  >✕</button>
                </span>
              </li>
            ))}
            <li className="row-between total"><span>Total</span><strong>{dh(sum(list, (e) => e.amount))}</strong></li>
          </ul>
        )}
        <button className="link-btn" onClick={() => setMonth(month ? "" : ym())}>
          {month ? "Voir toutes les dépenses" : "Revenir au mois courant"}
        </button>
      </section>
    </div>
  );
}

function AddExpense({ data, update }: TabProps) {
  const [form, setForm] = useState({
    date: today(), label: "", category: data.settings.categories[0] ?? "Divers", amount: "", caisseId: data.settings.defaultCaisseId, workId: "",
  });
  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));
  const amount = Number(form.amount.replace(",", "."));

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.label || !(amount > 0)) return;
    update((d) => {
      d.expenses.push({
        id: uid(), date: form.date, label: form.label.trim(), category: form.category, amount,
        caisseId: form.caisseId, ...(form.workId ? { workId: form.workId } : {}),
      });
    });
    setForm((f) => ({ ...f, label: "", amount: "", workId: "" }));
  }

  return (
    <section className="card">
      <h2>Nouvelle dépense</h2>
      <form onSubmit={submit} className="form-grid">
        <Field label="Libellé" grow>
          <input value={form.label} onChange={(e) => set("label", e.target.value)} placeholder="Ex. Facture électricité parties communes" />
        </Field>
        <Field label="Montant (DH)">
          <input inputMode="decimal" value={form.amount} onChange={(e) => set("amount", e.target.value)} placeholder="0" />
        </Field>
        <Field label="Catégorie">
          <CategorySelect data={data} value={form.category} onChange={(v) => set("category", v)} />
        </Field>
        <Field label="Date">
          <input type="date" value={form.date} onChange={(e) => set("date", e.target.value)} />
        </Field>
        <Field label="Payé depuis">
          <CaisseSelect data={data} value={form.caisseId} onChange={(v) => set("caisseId", v)} />
        </Field>
        {data.works.length > 0 && (
          <Field label="Gros travaux (optionnel)">
            <select value={form.workId} onChange={(e) => set("workId", e.target.value)}>
              <option value="">—</option>
              {data.works.map((w) => <option key={w.id} value={w.id}>{w.title}</option>)}
            </select>
          </Field>
        )}
        <div className="field grow end">
          <button className="btn primary" disabled={!form.label || !(amount > 0)}>Ajouter</button>
        </div>
      </form>
    </section>
  );
}

function RecurringSection({ data, update }: TabProps) {
  const now = ym();
  const done = (r: Recurring) => data.expenses.some((e) => e.recurringId === r.id && e.date.startsWith(now));
  const [form, setForm] = useState({ label: "", amount: "", category: data.settings.categories[0] ?? "Divers", day: "1" });

  function record(r: Recurring) {
    update((d) => {
      const day = String(Math.min(r.day, 28)).padStart(2, "0");
      d.expenses.push({ id: uid(), date: `${now}-${day}`, label: r.label, category: r.category, amount: r.amount, caisseId: r.caisseId, recurringId: r.id });
    });
  }

  function add(e: React.FormEvent) {
    e.preventDefault();
    const amount = Number(form.amount.replace(",", "."));
    if (!form.label || !(amount > 0)) return;
    update((d) => {
      d.recurring.push({
        id: uid(), label: form.label.trim(), amount, category: form.category,
        caisseId: d.settings.defaultCaisseId, day: Math.min(28, Math.max(1, Number(form.day) || 1)), active: true,
      });
    });
    setForm((f) => ({ ...f, label: "", amount: "" }));
  }

  const patch = (id: string, p: Partial<Recurring>) =>
    update((d) => {
      const r = d.recurring.find((x) => x.id === id);
      if (r) Object.assign(r, p);
    });

  return (
    <section className="card">
      <h2>Dépenses récurrentes (mensuelles)</h2>
      <p className="muted small">Ménage, gardien, ascenseur, électricité… Enregistrez-les d&apos;un clic chaque mois.</p>
      {data.recurring.length === 0 ? (
        <Empty>Aucune dépense récurrente.</Empty>
      ) : (
        <ul className="list">
          {data.recurring.map((r) => (
            <li key={r.id} className={`recurring ${r.active ? "" : "inactive"}`}>
              <div className="rec-main">
                <TextInput value={r.label} onCommit={(v) => v && patch(r.id, { label: v })} />
                <span className="muted small">{r.category} · le {r.day} du mois</span>
              </div>
              <div className="rec-amount"><NumberInput value={r.amount} onCommit={(n) => patch(r.id, { amount: n })} /></div>
              <div className="row gap-s">
                {r.active && (done(r) ? (
                  <span className="tag ok">✓ {monthLabel(now)}</span>
                ) : (
                  <button className="btn small primary" onClick={() => record(r)}>Enregistrer</button>
                ))}
                <label className="switch" title={r.active ? "Active" : "Inactive"}>
                  <input type="checkbox" checked={r.active} onChange={(e) => patch(r.id, { active: e.target.checked })} />
                  <i />
                </label>
                <button
                  className="icon-btn"
                  title="Supprimer"
                  onClick={() => confirm(`Supprimer la dépense récurrente « ${r.label} » ? (les dépenses déjà enregistrées sont conservées)`) && update((d) => { d.recurring = d.recurring.filter((x) => x.id !== r.id); })}
                >✕</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} className="form-grid tight">
        <Field label="Nouvelle récurrente" grow>
          <input value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder="Ex. Femme de ménage" />
        </Field>
        <Field label="Montant">
          <input inputMode="decimal" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder="0" />
        </Field>
        <Field label="Catégorie">
          <CategorySelect data={data} value={form.category} onChange={(v) => setForm({ ...form, category: v })} />
        </Field>
        <Field label="Jour">
          <input type="number" min={1} max={28} value={form.day} onChange={(e) => setForm({ ...form, day: e.target.value })} />
        </Field>
        <div className="field end">
          <button className="btn">Ajouter</button>
        </div>
      </form>
    </section>
  );
}
