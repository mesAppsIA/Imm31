import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { verifyAptToken } from "@/lib/auth";
import { APT_COUNT } from "@/lib/defaults";
import { load } from "@/lib/store";
import {
  aptSummary, caisseBalances, cellStatus, dh, feeFor, monthLabel, monthsOf, MONTHS,
  paidFor, spentByCategory, sum, ym,
} from "@/lib/calc";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Mes cotisations – Immeuble 31" };

type Props = {
  params: Promise<{ num: string }>;
  searchParams: Promise<{ k?: string; y?: string }>;
};

const LABEL: Record<string, string> = {
  paid: "Payé", partial: "Partiel", late: "Impayé", future: "À venir", na: "—", before: "—",
};

export default async function AppartPage({ params, searchParams }: Props) {
  const { num: raw } = await params;
  const { k, y } = await searchParams;
  const num = Number(raw);
  if (!Number.isInteger(num) || num < 1 || num > APT_COUNT || !verifyAptToken(num, k)) notFound();

  const { data } = await load();
  const now = ym();
  const currentYear = new Date().getFullYear();
  const startYear = Number(data.settings.startMonth.slice(0, 4));
  const year = Math.min(Math.max(Number(y) || currentYear, startYear), currentYear + 1);
  const apt = data.apartments.find((a) => a.num === num)!;
  const s = aptSummary(data, num, now);
  const months = monthsOf(year);
  const kinds: ("syndic" | "fibre")[] = apt.fibre ? ["syndic", "fibre"] : ["syndic"];
  const balances = caisseBalances(data);
  const totalCash = sum(Object.values(balances), (x) => x);
  const spent = Object.entries(spentByCategory(data, year)).sort((a, b) => b[1] - a[1]);
  const totalSpent = sum(spent, ([, v]) => v);
  const years = [];
  for (let yy = startYear; yy <= currentYear + 1; yy++) years.push(yy);
  const href = (yy: number) => `/appart/${num}?k=${k}&y=${yy}`;
  const myPayments = data.payments
    .filter((p) => p.apt === num)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 12);

  return (
    <main className="resident">
      <header className="resident-head">
        <div className="brand-mark small">31</div>
        <div>
          <p className="muted small">{data.settings.buildingName}</p>
          <h1>Appartement {num}</h1>
          {apt.owner && <p className="muted">{apt.owner}</p>}
        </div>
      </header>

      <section className={`card status-card ${s.totalArrears > 0 ? "due" : "ok"}`}>
        {s.totalArrears > 0 ? (
          <>
            <p className="small">Reste à payer</p>
            <p className="big">{dh(s.totalArrears)}</p>
            <p className="small">
              {s.syndic.lateMonths.length > 0 && <>Syndic : {s.syndic.lateMonths.length} mois · </>}
              {s.fibre.lateMonths.length > 0 && <>Fibre : {s.fibre.lateMonths.length} mois · </>}
              {s.worksArrears > 0 && <>Travaux : {dh(s.worksArrears)}</>}
            </p>
          </>
        ) : (
          <>
            <p className="small">Situation au {monthLabel(now)}</p>
            <p className="big">À jour ✓</p>
            <p className="small">Merci pour votre contribution !</p>
          </>
        )}
      </section>

      <div className="tabs-inline">
        {years.map((yy) => (
          <a key={yy} href={href(yy)} className={`chip ${yy === year ? "active" : ""}`}>{yy}</a>
        ))}
      </div>

      {kinds.map((kind) => (
        <section key={kind} className="card">
          <div className="row-between">
            <h2>{kind === "syndic" ? "Frais de syndic" : "Fibre optique"}</h2>
            <span className="muted small">{dh(feeFor(data, num, kind))} / mois</span>
          </div>
          <div className="month-grid">
            {months.map((m, i) => {
              const st = cellStatus(data, num, kind, m, now);
              const paid = paidFor(data, num, kind, m);
              return (
                <div key={m} className={`month ${st}`} title={paid ? dh(paid) : ""}>
                  <span className="m">{MONTHS[i]}</span>
                  <span className="s">{LABEL[st]}</span>
                </div>
              );
            })}
          </div>
          <p className="muted small">
            Payé {year} : {dh(sum(months, (m) => paidFor(data, num, kind, m)))}
          </p>
        </section>
      ))}

      {s.works.length > 0 && (
        <section className="card">
          <h2>Gros travaux – appels de fonds</h2>
          <ul className="list">
            {s.works.map((w) => (
              <li key={w.workId} className="row-between">
                <span>{w.title}</span>
                <span className={w.paid >= w.due ? "ok-text" : "due-text"}>
                  {dh(w.paid)} / {dh(w.due)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {myPayments.length > 0 && (
        <section className="card">
          <h2>Derniers paiements</h2>
          <ul className="list">
            {myPayments.map((p) => (
              <li key={p.id} className="row-between">
                <span>
                  {p.kind === "travaux"
                    ? `Travaux – ${data.works.find((w) => w.id === p.workId)?.title ?? ""}`
                    : `${p.kind === "syndic" ? "Syndic" : "Fibre"} – ${monthLabel(p.period!)}`}
                  <br />
                  <span className="muted small">{new Date(p.date).toLocaleDateString("fr-FR")}</span>
                </span>
                <strong>{dh(p.amount)}</strong>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card">
        <h2>Transparence – l&apos;immeuble</h2>
        <div className="kpis two">
          <div className="kpi"><span>Solde des caisses</span><strong>{dh(totalCash)}</strong></div>
          <div className="kpi"><span>Dépenses {year}</span><strong>{dh(totalSpent)}</strong></div>
        </div>
        {spent.length > 0 && (
          <ul className="list">
            {spent.map(([cat, v]) => (
              <li key={cat}>
                <div className="row-between"><span>{cat}</span><span>{dh(v)}</span></div>
                <div className="bar"><i style={{ width: `${(v / totalSpent) * 100}%` }} /></div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="muted small center">Lien personnel – ne pas partager. Pour toute question, contactez le syndic.</p>
    </main>
  );
}
