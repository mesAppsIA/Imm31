"use client";
import { useState } from "react";
import { dh, inYear, monthsOf, spentByCategory, sum } from "@/lib/calc";
import { Bar, Kpi, NumberInput, YearSelect, type TabProps } from "../ui";

export default function Budget({ data, update }: TabProps) {
  const [year, setYear] = useState(new Date().getFullYear());
  const key = String(year);
  const budget = data.budgets[key] ?? {};
  const spent = spentByCategory(data, year);
  const cats = [...new Set([...data.settings.categories, ...Object.keys(budget), ...Object.keys(spent)])];
  const totalBudget = sum(cats, (c) => budget[c] ?? 0);
  const totalSpent = sum(cats, (c) => spent[c] ?? 0);

  // Recettes prévues : mois de l'année à partir du mois de démarrage
  const months = monthsOf(year).filter((m) => m >= data.settings.startMonth);
  const fibreCount = data.apartments.filter((a) => a.fibre).length;
  const expectedIncome = months.length * (data.apartments.length * data.settings.fraisSyndic + fibreCount * data.settings.fraisFibre);
  const collected = sum(data.payments.filter((p) => p.kind !== "travaux" && p.period?.startsWith(`${year}-`)), (p) => p.amount);
  const otherIncome = sum(data.payments.filter((p) => p.kind === "travaux" && inYear(p.date, year)), (p) => p.amount)
    + sum(data.movements.filter((m) => m.type === "recette" && inYear(m.date, year)), (m) => m.amount);

  function setBudget(cat: string, n: number) {
    update((d) => {
      d.budgets[key] = { ...(d.budgets[key] ?? {}), [cat]: n };
    });
  }

  function copyPrevious() {
    const prev = data.budgets[String(year - 1)];
    if (!prev) return alert(`Aucun budget pour ${year - 1}.`);
    update((d) => { d.budgets[key] = { ...prev }; });
  }

  return (
    <div className="stack-lg">
      <div className="toolbar">
        <h2 className="no-margin">Budget {year}</h2>
        <YearSelect value={year} onChange={setYear} from={Number(data.settings.startMonth.slice(0, 4))} />
      </div>

      <div className="kpis">
        <Kpi label="Recettes prévues" value={dh(expectedIncome)} />
        <Kpi label="Cotisations encaissées" value={dh(collected)} tone="ok" />
        <Kpi label="Dépenses budgétées" value={dh(totalBudget)} />
        <Kpi label="Résultat prévisionnel" value={dh(expectedIncome - totalBudget)} tone={expectedIncome - totalBudget >= 0 ? "ok" : "due"} />
      </div>

      <section className="card">
        <div className="row-between">
          <h2>Dépenses par catégorie</h2>
          {totalBudget === 0 && data.budgets[String(year - 1)] && (
            <button className="btn small" onClick={copyPrevious}>Copier le budget {year - 1}</button>
          )}
        </div>
        <p className="muted small">Saisissez le budget annuel de chaque poste. La barre compare au réel dépensé.</p>
        <ul className="list budget-list">
          {cats.map((c) => {
            const b = budget[c] ?? 0;
            const s = spent[c] ?? 0;
            return (
              <li key={c}>
                <div className="budget-row">
                  <span className="cat">{c}</span>
                  <span className="budget-input"><NumberInput value={b} onCommit={(n) => setBudget(c, n)} /></span>
                </div>
                <Bar value={s} max={b || s} over={b > 0 && s > b} />
                <div className="row-between muted small">
                  <span>Dépensé {dh(s)}</span>
                  {b > 0 && <span className={s > b ? "due-text" : ""}>{s > b ? `Dépassement ${dh(s - b)}` : `Reste ${dh(b - s)}`}</span>}
                </div>
              </li>
            );
          })}
          <li className="row-between total">
            <span>Total dépensé / budgété</span>
            <strong className={totalSpent > totalBudget && totalBudget > 0 ? "due-text" : ""}>{dh(totalSpent)} / {dh(totalBudget)}</strong>
          </li>
        </ul>
      </section>

      <section className="card">
        <h2>Synthèse {year}</h2>
        <ul className="list">
          <li className="row-between"><span>Cotisations encaissées (syndic + fibre)</span><strong>{dh(collected)}</strong></li>
          <li className="row-between"><span>Appels de fonds travaux & autres recettes</span><strong>{dh(otherIncome)}</strong></li>
          <li className="row-between"><span>Dépenses réelles</span><strong>− {dh(totalSpent)}</strong></li>
          <li className="row-between total"><span>Résultat réel</span><strong className={collected + otherIncome - totalSpent >= 0 ? "ok-text" : "due-text"}>{dh(collected + otherIncome - totalSpent)}</strong></li>
        </ul>
      </section>
    </div>
  );
}
