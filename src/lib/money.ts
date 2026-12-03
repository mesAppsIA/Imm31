/**
 * Montants en centimes entiers (jamais de flottants pour les calculs).
 * PostgreSQL renvoie les NUMERIC sous forme de chaînes ("1234.50") : on les convertit sans passer par parseFloat.
 */
export type Cents = number & { readonly __brand: "Cents" };

const DECIMAL = /^(-)?(\d+)(?:\.(\d{1,2}))?$/;

export function toCents(value: string | number): Cents {
  const s = typeof value === "number" ? value.toFixed(2) : value.trim().replace(",", ".");
  const m = DECIMAL.exec(s);
  if (!m) throw new Error(`Montant invalide : ${value}`);
  const [, sign, intPart, frac = ""] = m;
  const cents = Number(intPart) * 100 + Number(frac.padEnd(2, "0"));
  if (!Number.isSafeInteger(cents)) throw new Error(`Montant hors limites : ${value}`);
  return (sign ? -cents : cents) as Cents;
}

/** Représentation décimale exacte pour PostgreSQL (NUMERIC) */
export function toDecimal(c: Cents): string {
  const neg = c < 0;
  const abs = Math.abs(c);
  return `${neg ? "-" : ""}${Math.trunc(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

export function addCents(...values: Cents[]): Cents {
  return values.reduce((a, b) => a + b, 0) as Cents;
}

const formatter = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 0, maximumFractionDigits: 2 });

export function formatMAD(value: Cents | string): string {
  const c = typeof value === "string" ? toCents(value) : value;
  return `${formatter.format(c / 100).replace(/ | /g, " ")} DH`;
}
