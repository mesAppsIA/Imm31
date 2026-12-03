"use client";
import { useEffect, useRef, useState } from "react";
import {
  buildMonthPayments, cellStatus, dh, feeFor, firstUnpaid, monthLabel, monthsOf, MONTHS,
  paidFor, sum, today, ym,
} from "@/lib/calc";
import { CaisseSelect, Field, Segmented, YearSelect, type TabProps } from "../ui";

type K = "syndic" | "fibre";

export default function Cotisations({ data, update }: TabProps) {
  const [kind, setKind] = useState<K>("syndic");
  const [year, setYear] = useState(new Date().getFullYear());
  const [caisseId, setCaisseId] = useState(data.settings.defaultCaisseId);
  const now = ym();
  const months = monthsOf(year);
  const startYear = Number(data.settings.startMonth.slice(0, 4));
  const scroller = useRef<HTMLDivElement>(null);

  // Sur mobile, amène le mois courant dans la zone visible
  useEffect(() => {
    const el = scroller.current;
    const cur = el?.querySelector<HTMLElement>("thead th.current");
    if (el && cur && el.scrollWidth > el.clientWidth) el.scrollLeft = Math.max(0, cur.offsetLeft - el.clientWidth / 2);
  }, [year]);

  function toggle(apt: number, period: string) {
    const fee = feeFor(data, apt, kind);
    const paid = paidFor(data, apt, kind, period);
    if (fee <= 0 && paid <= 0) return;
    if (paid >= fee) {
      if (!confirm(`Annuler le paiement ${kind} de l'appt ${apt} pour ${monthLabel(period)} (${dh(paid)}) ?`)) return;
      update((d) => {
        d.payments = d.payments.filter((p) => !(p.apt === apt && p.kind === kind && p.period === period));
      });
    } else {
      update((d) => {
        d.payments.push(...buildMonthPayments(d, apt, kind, period, 1, { date: today(), caisseId }));
      });
    }
  }

  return (
    <div className="stack-lg">
      <div className="toolbar">
        <Segmented
          options={[
            { value: "syndic", label: `Syndic · ${data.settings.fraisSyndic} DH` },
            { value: "fibre", label: `Fibre · ${data.settings.fraisFibre} DH` },
          ]}
          value={kind}
          onChange={setKind}
        />
        <YearSelect value={year} onChange={setYear} from={startYear} />
      </div>

      <QuickPay data={data} update={update} kind={kind} caisseId={caisseId} setCaisseId={setCaisseId} />

      <section className="card flush">
        <p className="muted small pad">Touchez une case pour encaisser le mois (ou l&apos;annuler). Encaissé dans : <b>{data.caisses.find((c) => c.id === caisseId)?.name}</b></p>
        <div className="grid-scroll" ref={scroller}>
          <table className="pay-grid">
            <thead>
              <tr>
                <th className="sticky">Appt</th>
                {MONTHS.map((m, i) => (
                  <th key={m} className={months[i] === now ? "current" : ""}>{m}</th>
                ))}
                <th>Total</th>
              </tr>
            </thead>
            <tbody>
              {data.apartments.map((a) => {
                const total = sum(months, (m) => paidFor(data, a.num, kind, m));
                return (
                  <tr key={a.num}>
                    <th className="sticky">
                      <span className="apt-num">{a.num}</span>
                      {a.owner && <span className="owner">{a.owner}</span>}
                    </th>
                    {months.map((m) => {
                      const st = cellStatus(data, a.num, kind, m, now);
                      return (
                        <td key={m}>
                          <button
                            className={`cell ${st} ${m === now ? "current" : ""}`}
                            onClick={() => toggle(a.num, m)}
                            disabled={st === "na"}
                            aria-label={`Appt ${a.num} ${monthLabel(m)}`}
                          >
                            {st === "paid" ? "✓" : st === "partial" ? "½" : st === "late" ? "!" : st === "na" ? "–" : ""}
                          </button>
                        </td>
                      );
                    })}
                    <td className="num">{total ? total.toLocaleString("fr-FR") : "–"}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <th className="sticky">Total</th>
                {months.map((m) => (
                  <td key={m} className="num">
                    {(() => {
                      const t = sum(data.apartments, (a) => paidFor(data, a.num, kind, m));
                      return t ? (t / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 1 }) + "k" : "–";
                    })()}
                  </td>
                ))}
                <td className="num">
                  <strong>{sum(data.apartments, (a) => sum(months, (m) => paidFor(data, a.num, kind, m))).toLocaleString("fr-FR")}</strong>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
        <div className="legend pad">
          <span><i className="cell paid" /> Payé</span>
          <span><i className="cell partial" /> Partiel</span>
          <span><i className="cell late" /> En retard</span>
          <span><i className="cell future" /> À venir</span>
        </div>
      </section>
    </div>
  );
}

function QuickPay({
  data, update, kind, caisseId, setCaisseId,
}: TabProps & { kind: K; caisseId: string; setCaisseId: (s: string) => void }) {
  const [apt, setApt] = useState(1);
  const [count, setCount] = useState(1);
  const [from, setFrom] = useState<string>("");
  const [date, setDate] = useState(today());
  const start = from || firstUnpaid(data, apt, kind);
  const preview = buildMonthPayments(data, apt, kind, start, count, { date, caisseId });
  const total = sum(preview, (p) => p.amount);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!preview.length) return;
    update((d) => {
      d.payments.push(...buildMonthPayments(d, apt, kind, start, count, { date, caisseId }));
    });
    setFrom("");
    setCount(1);
  }

  return (
    <details className="card collapsible">
      <summary>➕ Encaisser plusieurs mois</summary>
      <form onSubmit={submit} className="form-grid">
        <Field label="Appartement">
          <select value={apt} onChange={(e) => { setApt(Number(e.target.value)); setFrom(""); }}>
            {data.apartments.map((a) => (
              <option key={a.num} value={a.num}>Appt {a.num}{a.owner ? ` – ${a.owner}` : ""}</option>
            ))}
          </select>
        </Field>
        <Field label="À partir de">
          <input type="month" value={start} onChange={(e) => setFrom(e.target.value)} />
        </Field>
        <Field label="Nombre de mois">
          <select value={count} onChange={(e) => setCount(Number(e.target.value))}>
            {[1, 2, 3, 4, 5, 6, 9, 12].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </Field>
        <Field label="Date">
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Caisse">
          <CaisseSelect data={data} value={caisseId} onChange={setCaisseId} />
        </Field>
        <div className="field grow end">
          <button className="btn primary" disabled={!preview.length}>
            Encaisser {dh(total)}
          </button>
        </div>
      </form>
      {preview.length > 0 && (
        <p className="muted small">
          {preview.map((p) => monthLabel(p.period!)).join(", ")}
        </p>
      )}
    </details>
  );
}
