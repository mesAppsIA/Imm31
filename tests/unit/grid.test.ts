import { describe, expect, it } from "vitest";
import { buildGrid, expectedAmount, selectionUpTo, type GridRule } from "@/domains/contributions/grid";
import type { Cents } from "@/lib/money";

const rules: GridRule[] = [
  { component: "syndic", amount: 200, effective_from: "2027-01-01", effective_to: null },
  { component: "fibre", amount: 100, effective_from: "2027-01-01", effective_to: null },
];
const noFiber: never[] = [];
const fiber = [{ start_date: "2027-01-01", end_date: null }];

describe("grille mensuelle", () => {
  it("montant attendu : 200 sans fibre, 300 avec fibre", () => {
    expect(expectedAmount("2027-03-01", rules, noFiber)).toBe(20000);
    expect(expectedAmount("2027-03-01", rules, fiber)).toBe(30000);
  });

  it("fibre facturée seulement si active le 1er du mois (non rétroactif)", () => {
    const f = [{ start_date: "2027-01-15", end_date: "2027-04-10" }];
    expect(expectedAmount("2027-01-01", rules, f)).toBe(20000);
    expect(expectedAmount("2027-02-01", rules, f)).toBe(30000);
    expect(expectedAmount("2027-04-01", rules, f)).toBe(30000);
    expect(expectedAmount("2027-05-01", rules, f)).toBe(20000);
  });

  it("changement de tarif : chaque mois suit le tarif en vigueur", () => {
    const r: GridRule[] = [
      { component: "syndic", amount: 200, effective_from: "2027-01-01", effective_to: "2027-07-01" },
      { component: "syndic", amount: 250, effective_from: "2027-07-01", effective_to: null },
    ];
    expect(expectedAmount("2027-06-01", r, noFiber)).toBe(20000);
    expect(expectedAmount("2027-07-01", r, noFiber)).toBe(25000);
  });

  it("mois générés : payé, partiel, en retard ; mois futurs ouverts", () => {
    const grid = buildGrid({
      year: 2027,
      start: "2027-01-01",
      rules,
      fibers: noFiber,
      credit: 0,
      dues: [
        { month: "2027-01-01", amount_due: 200, paid: 200, remaining: 0, status: "paid" },
        { month: "2027-02-01", amount_due: 200, paid: 150, remaining: 50, status: "late" },
        { month: "2027-03-01", amount_due: 200, paid: 150, remaining: 50, status: "partial" },
      ],
    });
    expect(grid.map((m) => m.state).slice(0, 5)).toEqual(["paid", "late", "partial", "open", "open"]);
    expect(grid[1]!.toPay).toBe(5000);
    expect(grid[3]!.toPay).toBe(20000);
  });

  it("paiement partiel de 150 DH avec fibre : reste 150 DH", () => {
    const grid = buildGrid({
      year: 2027,
      start: "2027-01-01",
      rules,
      fibers: fiber,
      credit: 0,
      dues: [
        { month: "2027-01-01", amount_due: 200, paid: 150, remaining: 50, status: "partial" },
        { month: "2027-01-01", amount_due: 100, paid: 0, remaining: 100, status: "due" },
      ],
    });
    expect(grid[0]!.state).toBe("partial");
    expect(grid[0]!.toPay).toBe(15000);
    expect(grid[0]!.total).toBe(30000);
  });

  it("l'avance couvre les mois futurs dans l'ordre, sans fraction de mois", () => {
    const grid = buildGrid({ year: 2027, start: "2027-01-01", rules, fibers: fiber, credit: 700, dues: [] });
    expect(grid.slice(0, 4).map((m) => m.state)).toEqual(["advance", "advance", "open", "open"]);
    expect(grid[2]!.toPay).toBe(30000);
  });

  it("l'avance se reporte d'une année sur l'autre", () => {
    const grid = buildGrid({ year: 2028, start: "2027-01-01", rules, fibers: noFiber, credit: 2600, dues: [] });
    expect(grid[0]!.state).toBe("advance");
    expect(grid[1]!.state).toBe("open");
  });

  it("mois antérieurs au démarrage : non cochables", () => {
    const grid = buildGrid({ year: 2026, start: "2027-01-01", rules, fibers: noFiber, credit: 0, dues: [] });
    expect(grid.every((m) => m.state === "before_start" && m.toPay === 0)).toBe(true);
  });

  it("cocher mars sélectionne aussi janvier et février impayés : total calculé", () => {
    const grid = buildGrid({ year: 2027, start: "2027-01-01", rules, fibers: noFiber, credit: 0, dues: [] });
    const s = selectionUpTo(grid, "2027-03-01");
    expect(s.months).toEqual(["2027-01-01", "2027-02-01", "2027-03-01"]);
    expect(s.total).toBe(60000);
  });

  it("15 appartements : 3 000 DH sans fibre, 4 500 DH avec, 3 800 DH pour 8 fibres", () => {
    const one = (f: typeof fiber | never[]) =>
      selectionUpTo(buildGrid({ year: 2027, start: "2027-01-01", rules, fibers: f, credit: 0, dues: [] }), "2027-01-01").total;
    expect(15 * one(noFiber)).toBe(300000);
    expect(15 * one(fiber)).toBe(450000);
    expect(8 * one(fiber) + 7 * one(noFiber)).toBe(380000);
  });

  it("les mois payés ou couverts ne sont pas recomptés ; l'arriéré antérieur est inclus", () => {
    const grid = buildGrid({
      year: 2027,
      start: "2027-01-01",
      rules,
      fibers: noFiber,
      credit: 200,
      dues: [{ month: "2027-01-01", amount_due: 200, paid: 200, remaining: 0, status: "paid" }],
    });
    const s = selectionUpTo(grid, "2027-04-01", 5000 as Cents);
    expect(s.months).toEqual(["2027-03-01", "2027-04-01"]);
    expect(s.total).toBe(45000);
    expect(s.includesEarlier).toBe(true);
    expect(selectionUpTo(grid, null).total).toBe(0);
  });
});
