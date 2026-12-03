import { describe, expect, test } from "vitest";
import { addCents, formatCents, formatMAD, toCents, toDecimal } from "@/lib/money";

describe("montants (centimes entiers)", () => {
  test("conversion exacte depuis les NUMERIC PostgreSQL", () => {
    expect(toCents("200.00")).toBe(20000);
    expect(toCents("0.1")).toBe(10);
    expect(toCents("1234,5")).toBe(123450);
    expect(toCents("-50.25")).toBe(-5025);
    expect(toCents(300)).toBe(30000);
  });
  test("pas d'erreur d'arrondi flottant (0,1 + 0,2)", () => {
    expect(addCents(toCents("0.1"), toCents("0.2"))).toBe(toCents("0.3"));
    expect(toDecimal(addCents(toCents("0.1"), toCents("0.2")))).toBe("0.30");
  });
  test("aller-retour décimal", () => {
    for (const v of ["0.00", "0.05", "200.00", "4500.00", "-12.30", "99999999.99"]) expect(toDecimal(toCents(v))).toBe(v);
  });
  test("refuse les montants invalides ou à plus de 2 décimales", () => {
    for (const v of ["", "abc", "1.234", "1e3", "12.3.4"]) expect(() => toCents(v)).toThrow();
  });
  test("formatage en dirhams", () => {
    expect(formatMAD("4500.00")).toBe("4 500 DH");
    expect(formatMAD("150.50")).toBe("150,50 DH");
    // PostgREST renvoie les NUMERIC sous forme de nombres JSON : ce sont des dirhams, pas des centimes
    expect(formatMAD(3600)).toBe("3 600 DH");
    expect(formatMAD(-12.3)).toBe("-12,30 DH");
    expect(formatCents(toCents("0.05"))).toBe("0,05 DH");
  });
});
