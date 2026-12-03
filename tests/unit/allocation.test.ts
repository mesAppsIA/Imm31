import { describe, expect, test } from "vitest";
import { previewAllocation, type OpenDue } from "@/domains/contributions/allocation";

const dues: OpenDue[] = [
  { due_id: "feb-f", month: "2027-02-01", component: "fibre", remainingCents: 10000 },
  { due_id: "jan-s", month: "2027-01-01", component: "syndic", remainingCents: 20000 },
  { due_id: "feb-s", month: "2027-02-01", component: "syndic", remainingCents: 20000 },
  { due_id: "jan-f", month: "2027-01-01", component: "fibre", remainingCents: 10000 },
];

describe("aperçu d'affectation (centimes)", () => {
  test("FIFO : mois le plus ancien d'abord, syndic avant fibre", () => {
    const r = previewAllocation(dues, 35000);
    expect(r.lines).toEqual([
      { due_id: "jan-s", cents: 20000 },
      { due_id: "jan-f", cents: 10000 },
      { due_id: "feb-s", cents: 5000 },
    ]);
    expect(r.creditCents).toBe(0);
  });

  test("le surplus devient une avance", () => {
    const r = previewAllocation(dues, 70000);
    expect(r.creditCents).toBe(10000);
    expect(r.lines.reduce((s, l) => s + l.cents, 0)).toBe(60000);
  });

  test("affectations explicites prioritaires, puis FIFO", () => {
    const r = previewAllocation(dues, 30000, [{ due_id: "feb-s", cents: 20000 }]);
    expect(r.lines).toEqual([
      { due_id: "feb-s", cents: 20000 },
      { due_id: "jan-s", cents: 10000 },
    ]);
    expect(r.errors).toEqual([]);
  });

  test("affectation explicite supérieure au reste dû ou au paiement : signalée", () => {
    expect(previewAllocation(dues, 30000, [{ due_id: "jan-f", cents: 15000 }]).errors).toContain("Affectation supérieure au reste dû");
    expect(previewAllocation(dues, 5000, [{ due_id: "jan-s", cents: 10000 }]).errors).toContain(
      "Les affectations dépassent le montant du paiement",
    );
  });

  test("montant invalide", () => {
    expect(previewAllocation(dues, 0).errors).toEqual(["Montant invalide"]);
    expect(previewAllocation(dues, 1.5).errors).toEqual(["Montant invalide"]);
  });
});
