import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addMonths, aptSummary, buildMonthPayments, caisseBalances, cellStatus, firstUnpaid, monthRange,
} from "../lib/calc.ts";
import { defaultData } from "../lib/defaults.ts";

const base = () => {
  const d = defaultData(new Date(2026, 5, 15));
  d.settings.startMonth = "2026-01";
  return d;
};

test("addMonths / monthRange", () => {
  assert.equal(addMonths("2026-11", 3), "2027-02");
  assert.equal(addMonths("2026-01", -1), "2025-12");
  assert.deepEqual(monthRange("2026-11", "2027-01"), ["2026-11", "2026-12", "2027-01"]);
  assert.deepEqual(monthRange("2026-05", "2026-04"), []);
});

test("arriérés : rien payé sur 6 mois", () => {
  const d = base();
  const s = aptSummary(d, 1, "2026-06");
  assert.equal(s.syndic.arrears, 6 * 200);
  assert.equal(s.fibre.arrears, 6 * 100);
  assert.equal(s.totalArrears, 1800);
  assert.equal(s.syndic.lateMonths.length, 6);
});

test("paiement de plusieurs mois et avance", () => {
  const d = base();
  d.payments.push(...buildMonthPayments(d, 2, "syndic", "2026-01", 8, { date: "2026-06-01", caisseId: "caisse" }));
  const s = aptSummary(d, 2, "2026-06");
  assert.equal(s.syndic.arrears, 0);
  assert.equal(s.syndic.advance, 400);
  assert.equal(firstUnpaid(d, 2, "syndic"), "2026-09");
  assert.equal(cellStatus(d, 2, "syndic", "2026-08", "2026-06"), "paid");
  assert.equal(cellStatus(d, 2, "syndic", "2026-09", "2026-06"), "future");
  assert.equal(cellStatus(d, 2, "fibre", "2026-03", "2026-06"), "late");
});

test("paiement partiel puis complément", () => {
  const d = base();
  d.payments.push({ id: "p", apt: 3, kind: "syndic", period: "2026-01", amount: 120, date: "2026-01-05", caisseId: "caisse" });
  assert.equal(cellStatus(d, 3, "syndic", "2026-01", "2026-06"), "partial");
  const extra = buildMonthPayments(d, 3, "syndic", "2026-01", 1, { date: "2026-02-01", caisseId: "caisse" });
  assert.equal(extra[0].amount, 80);
});

test("fibre non souscrite = pas d'arriéré", () => {
  const d = base();
  d.apartments[4].fibre = false;
  assert.equal(aptSummary(d, 5, "2026-06").fibre.arrears, 0);
  assert.equal(cellStatus(d, 5, "fibre", "2026-02", "2026-06"), "na");
});

test("appel de fonds travaux", () => {
  const d = base();
  d.works.push({ id: "w", title: "Terrasse", description: "", budget: 30000, status: "prévu", startDate: "2026-03-01", quotePerApt: 2000 });
  d.payments.push({ id: "t", apt: 1, kind: "travaux", workId: "w", amount: 500, date: "2026-03-02", caisseId: "caisse" });
  const s = aptSummary(d, 1, "2026-06");
  assert.equal(s.worksArrears, 1500);
});

test("soldes des caisses", () => {
  const d = base();
  d.caisses[0].initial = 1000;
  d.payments.push({ id: "a", apt: 1, kind: "syndic", period: "2026-01", amount: 200, date: "2026-01-02", caisseId: "caisse" });
  d.expenses.push({ id: "e", date: "2026-01-03", label: "Ménage", category: "Ménage", amount: 300, caisseId: "caisse" });
  d.movements.push({ id: "m", date: "2026-01-04", type: "transfert", label: "", amount: 500, caisseId: "caisse", toCaisseId: "banque" });
  d.movements.push({ id: "r", date: "2026-01-05", type: "recette", label: "Divers", amount: 50, caisseId: "banque" });
  const b = caisseBalances(d);
  assert.equal(b.caisse, 400);
  assert.equal(b.banque, 550);
});
