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

/** Montant renvoyé par la base (NUMERIC : chaîne ou nombre JSON selon le client) → centimes */
export function dbCents(value: string | number | null | undefined): Cents {
  if (value === null || value === undefined) return 0 as Cents;
  return toCents(value);
}

const intFmt = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
const decFmt = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Centimes → « 4 500 DH » ou « 150,50 DH » */
export function formatCents(c: Cents): string {
  const s = c % 100 === 0 ? intFmt.format(c / 100) : decFmt.format(c / 100);
  return `${s.replace(/\u202f|\u00a0/g, " ")} DH`;
}

/**
 * Montant décimal en dirhams tel que renvoyé par la base (« 4500.00 » ou 4500).
 * Attention : un nombre est interprété en dirhams, jamais en centimes (utiliser formatCents).
 */
export function formatMAD(value: string | number | null | undefined): string {
  return formatCents(dbCents(value));
}
