"use client";
import {
  aptSummary, caisseBalances, dh, feeFor, kindSummary, monthLabel, sum, today, uid, ym,
} from "@/lib/calc";
import { Empty, fmtDate, Kpi, waLink, type TabProps } from "../ui";

export default function Dashboard({ data, update, go }: TabProps & { go: (t: "cotisations" | "depenses" | "apparts") => void }) {
  const now = ym();
  const balances = caisseBalances(data);
  const total = sum(Object.values(balances), (x) => x);
  const summaries = data.apartments.map((a) => aptSummary(data, a.num, now));
  const arrears = sum(summaries, (s) => s.totalArrears);
  const late = summaries.filter((s) => s.totalArrears > 0).sort((a, b) => b.totalArrears - a.totalArrears);

  const monthIn = sum(data.payments.filter((p) => p.date.startsWith(now)), (p) => p.amount);
  const monthOut = sum(data.expenses.filter((e) => e.date.startsWith(now)), (e) => e.amount);

  // Taux de recouvrement du mois courant (syndic + fibre)
  let expectedMonth = 0, paidMonth = 0;
  for (const a of data.apartments) {
    for (const k of ["syndic", "fibre"] as const) {
      const fee = feeFor(data, a.num, k);
      expectedMonth += fee;
      paidMonth += Math.min(fee, sum(data.payments.filter((p) => p.apt === a.num && p.kind === k && p.period === now), (p) => p.amount));
    }
  }
  const rate = expectedMonth ? Math.round((paidMonth / expectedMonth) * 100) : 0;
  const upToDate = data.apartments.filter((a) => kindSummary(data, a.num, "syndic", now).arrears === 0).length;

  const pendingRecurring = data.recurring.filter(
    (r) => r.active && !data.expenses.some((e) => e.recurringId === r.id && e.date.startsWith(now)),
  );

  const recent = [
    ...[...data.payments].reverse().map((p) => ({
      id: p.id, date: p.date, amount: p.amount,
      label: `Appt ${p.apt} · ${p.kind === "travaux" ? "Travaux" : `${p.kind === "syndic" ? "Syndic" : "Fibre"} ${p.period ? monthLabel(p.period) : ""}`}`,
    })),
    ...[...data.expenses].reverse().map((e) => ({ id: e.id, date: e.date, amount: -e.amount, label: e.label })),
  ]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 8);

  function recordRecurring() {
    update((d) => {
      for (const r of pendingRecurring) {
        const day = String(Math.min(r.day, 28)).padStart(2, "0");
        d.expenses.push({ id: uid(), date: `${now}-${day}`, label: r.label, category: r.category, amount: r.amount, caisseId: r.caisseId, recurringId: r.id });
      }
    });
  }

  return (
    <div className="stack-lg">
      <div className="kpis">
        <Kpi label="Solde des caisses" value={dh(total)} />
        <Kpi label="Impayés" value={dh(arrears)} tone={arrears > 0 ? "due" : "ok"} />
        <Kpi label={`Encaissé ${monthLabel(now)}`} value={dh(monthIn)} tone="ok" />
        <Kpi label={`Dépensé ${monthLabel(now)}`} value={dh(monthOut)} />
      </div>

      <section className="card">
        <div className="row-between">
          <h2>Cotisations de {monthLabel(now)}</h2>
          <button className="btn small" onClick={() => go("cotisations")}>Saisir →</button>
        </div>
        <div className="progress-big">
          <div className="bar thick"><i style={{ width: `${rate}%` }} /></div>
          <span><strong>{rate}%</strong> encaissé · {dh(paidMonth)} / {dh(expectedMonth)}</span>
        </div>
        <p className="muted small">{upToDate} / {data.apartments.length} appartements à jour du syndic</p>
      </section>

      {pendingRecurring.length > 0 && (
        <section className="card accent">
          <div className="row-between">
            <h2>Dépenses récurrentes à enregistrer</h2>
            <button className="btn primary small" onClick={recordRecurring}>Tout enregistrer</button>
          </div>
          <ul className="list">
            {pendingRecurring.map((r) => (
              <li key={r.id} className="row-between"><span>{r.label}</span><span>{dh(r.amount)}</span></li>
            ))}
          </ul>
        </section>
      )}

      <section className="card">
        <h2>Retards de paiement</h2>
        {late.length === 0 ? (
          <Empty>Tous les appartements sont à jour 🎉</Empty>
        ) : (
          <ul className="list">
            {late.map((s) => {
              const a = data.apartments.find((x) => x.num === s.num)!;
              const months = [...new Set([...s.syndic.lateMonths, ...s.fibre.lateMonths])].sort();
              const msg = `Bonjour${a.owner ? " " + a.owner : ""}, petit rappel du syndic de l'${data.settings.buildingName} : il reste ${dh(s.totalArrears)} à régler pour l'appartement ${a.num}${months.length ? ` (${months.map(monthLabel).join(", ")})` : ""}. Merci !`;
              return (
                <li key={s.num} className="row-between">
                  <span>
                    <strong>Appt {s.num}</strong> {a.owner && <span className="muted">· {a.owner}</span>}
                    <br />
                    <span className="muted small">
                      {s.syndic.lateMonths.length ? `${s.syndic.lateMonths.length} mois syndic` : ""}
                      {s.fibre.lateMonths.length ? ` · ${s.fibre.lateMonths.length} mois fibre` : ""}
                      {s.worksArrears ? ` · travaux ${dh(s.worksArrears)}` : ""}
                    </span>
                  </span>
                  <span className="row gap-s">
                    <strong className="due-text">{dh(s.totalArrears)}</strong>
                    <a className="btn small wa" href={waLink(a.phone, msg)} target="_blank" rel="noreferrer" title="Rappel WhatsApp">
                      Rappel
                    </a>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="card">
        <h2>Soldes</h2>
        <ul className="list">
          {data.caisses.map((c) => (
            <li key={c.id} className="row-between"><span>{c.name}</span><strong>{dh(balances[c.id] ?? 0)}</strong></li>
          ))}
        </ul>
      </section>

      <section className="card">
        <h2>Dernières opérations</h2>
        {recent.length === 0 ? (
          <Empty>Aucune opération pour l&apos;instant. Commencez par les cotisations.</Empty>
        ) : (
          <ul className="list">
            {recent.map((o) => (
              <li key={o.id} className="row-between">
                <span>{o.label}<br /><span className="muted small">{fmtDate(o.date)}</span></span>
                <strong className={o.amount >= 0 ? "ok-text" : ""}>{o.amount >= 0 ? "+" : "−"}{dh(Math.abs(o.amount))}</strong>
              </li>
            ))}
          </ul>
        )}
      </section>
      <p className="muted small center">Aujourd&apos;hui : {fmtDate(today())}</p>
    </div>
  );
}
