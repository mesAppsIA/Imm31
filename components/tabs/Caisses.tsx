"use client";
import { useState } from "react";
import { caisseBalances, dh, monthLabel, sum, today, uid, ym } from "@/lib/calc";
import { CaisseSelect, Empty, Field, fmtDate, Segmented, type TabProps } from "../ui";

interface Line {
  id: string;
  date: string;
  label: string;
  amount: number;
  caisseId: string;
  kind: "payment" | "expense" | "movement";
}

export default function Caisses({ data, update }: TabProps) {
  const balances = caisseBalances(data);
  const [filter, setFilter] = useState("");
  const [month, setMonth] = useState(ym());

  const lines: Line[] = [];
  for (const p of data.payments) {
    lines.push({
      id: p.id, date: p.date, amount: p.amount, caisseId: p.caisseId, kind: "payment",
      label: `Appt ${p.apt} · ${p.kind === "travaux" ? `Travaux ${data.works.find((w) => w.id === p.workId)?.title ?? ""}` : `${p.kind === "syndic" ? "Syndic" : "Fibre"} ${p.period ? monthLabel(p.period) : ""}`}`,
    });
  }
  for (const e of data.expenses) lines.push({ id: e.id, date: e.date, amount: -e.amount, caisseId: e.caisseId, kind: "expense", label: e.label });
  for (const m of data.movements) {
    if (m.type === "recette") lines.push({ id: m.id, date: m.date, amount: m.amount, caisseId: m.caisseId, kind: "movement", label: m.label || "Recette" });
    else {
      const to = data.caisses.find((c) => c.id === m.toCaisseId)?.name;
      const fr = data.caisses.find((c) => c.id === m.caisseId)?.name;
      lines.push({ id: m.id + ":out", date: m.date, amount: -m.amount, caisseId: m.caisseId, kind: "movement", label: `Transfert → ${to}` });
      if (m.toCaisseId) lines.push({ id: m.id + ":in", date: m.date, amount: m.amount, caisseId: m.toCaisseId, kind: "movement", label: `Transfert ← ${fr}` });
    }
  }
  const shown = lines
    .filter((l) => (!filter || l.caisseId === filter) && (!month || l.date.startsWith(month)))
    .sort((a, b) => b.date.localeCompare(a.date));

  function removeMovement(id: string) {
    const mid = id.split(":")[0];
    if (!confirm("Supprimer ce mouvement ?")) return;
    update((d) => { d.movements = d.movements.filter((m) => m.id !== mid); });
  }

  return (
    <div className="stack-lg">
      <div className="kpis">
        {data.caisses.map((c) => (
          <button key={c.id} className={`kpi clickable ${filter === c.id ? "selected" : ""}`} onClick={() => setFilter(filter === c.id ? "" : c.id)}>
            <span>{c.name}</span>
            <strong>{dh(balances[c.id] ?? 0)}</strong>
          </button>
        ))}
        <div className="kpi ok"><span>Total</span><strong>{dh(sum(Object.values(balances), (x) => x))}</strong></div>
      </div>

      <MovementForm data={data} update={update} />

      <section className="card">
        <div className="row-between wrap">
          <h2>Journal {filter ? `· ${data.caisses.find((c) => c.id === filter)?.name}` : ""}</h2>
          <input type="month" className="compact" value={month} onChange={(e) => setMonth(e.target.value)} />
        </div>
        {shown.length === 0 ? (
          <Empty>Aucune opération.</Empty>
        ) : (
          <ul className="list">
            {shown.map((l) => (
              <li key={l.id} className="row-between">
                <span>
                  {l.label}
                  <br />
                  <span className="muted small">{fmtDate(l.date)} · {data.caisses.find((c) => c.id === l.caisseId)?.name}</span>
                </span>
                <span className="row gap-s">
                  <strong className={l.amount >= 0 ? "ok-text" : ""}>{l.amount >= 0 ? "+" : "−"}{dh(Math.abs(l.amount))}</strong>
                  {l.kind === "movement" && <button className="icon-btn" onClick={() => removeMovement(l.id)}>✕</button>}
                </span>
              </li>
            ))}
            <li className="row-between total">
              <span>Entrées {dh(sum(shown.filter((l) => l.amount > 0), (l) => l.amount))} · Sorties {dh(-sum(shown.filter((l) => l.amount < 0), (l) => l.amount))}</span>
              <strong>{dh(sum(shown, (l) => l.amount))}</strong>
            </li>
          </ul>
        )}
        <button className="link-btn" onClick={() => setMonth(month ? "" : ym())}>
          {month ? "Voir tout l'historique" : "Revenir au mois courant"}
        </button>
      </section>
    </div>
  );
}

function MovementForm({ data, update }: TabProps) {
  const [type, setType] = useState<"recette" | "transfert">("transfert");
  const [form, setForm] = useState({
    date: today(), label: "", amount: "", caisseId: data.caisses[0]?.id ?? "", toCaisseId: data.caisses[1]?.id ?? data.caisses[0]?.id ?? "",
  });
  const amount = Number(form.amount.replace(",", "."));
  const valid = amount > 0 && (type === "recette" ? !!form.label : form.caisseId !== form.toCaisseId);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid) return;
    update((d) => {
      d.movements.push({
        id: uid(), type, date: form.date, amount, caisseId: form.caisseId,
        label: type === "recette" ? form.label.trim() : form.label.trim() || "Transfert",
        ...(type === "transfert" ? { toCaisseId: form.toCaisseId } : {}),
      });
    });
    setForm((f) => ({ ...f, label: "", amount: "" }));
  }

  return (
    <details className="card collapsible">
      <summary>⇄ Transfert entre caisses / autre recette</summary>
      <Segmented
        options={[{ value: "transfert", label: "Transfert (ex. dépôt banque)" }, { value: "recette", label: "Autre recette" }]}
        value={type}
        onChange={setType}
      />
      <form onSubmit={submit} className="form-grid">
        <Field label={type === "transfert" ? "De" : "Caisse"}>
          <CaisseSelect data={data} value={form.caisseId} onChange={(v) => setForm({ ...form, caisseId: v })} />
        </Field>
        {type === "transfert" && (
          <Field label="Vers">
            <CaisseSelect data={data} value={form.toCaisseId} onChange={(v) => setForm({ ...form, toCaisseId: v })} />
          </Field>
        )}
        <Field label="Montant (DH)">
          <input inputMode="decimal" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder="0" />
        </Field>
        <Field label="Date">
          <input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
        </Field>
        <Field label={type === "recette" ? "Libellé" : "Note (optionnel)"} grow>
          <input value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder={type === "recette" ? "Ex. Remboursement, location…" : ""} />
        </Field>
        <div className="field end">
          <button className="btn primary" disabled={!valid}>Valider</button>
        </div>
      </form>
    </details>
  );
}
