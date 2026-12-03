/** Formats d'affichage (français, fuseau Africa/Casablanca) */

const MONTH_FMT = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });
const MONTH_SHORT_FMT = new Intl.DateTimeFormat("fr-FR", { month: "short", year: "numeric", timeZone: "UTC" });
const DATE_FMT = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" });

const asUtcDate = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00Z`);

/** « janvier 2027 » */
export const formatMonth = (iso: string) => MONTH_FMT.format(asUtcDate(iso));
/** « janv. 2027 » */
export const formatMonthShort = (iso: string) => MONTH_SHORT_FMT.format(asUtcDate(iso));
/** « 05/01/2027 » */
export const formatDate = (iso: string) => DATE_FMT.format(asUtcDate(iso));

/** Premier jour du mois (YYYY-MM-01) décalé de n mois */
export function addMonths(monthIso: string, n: number): string {
  const d = asUtcDate(monthIso);
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
}
export const monthOf = (iso: string) => `${iso.slice(0, 7)}-01`;

export const METHOD_LABEL = {
  cash: "Espèces",
  transfer: "Virement",
  cheque: "Chèque",
  deposit: "Versement",
  other: "Autre",
} as const;
export type PaymentMethod = keyof typeof METHOD_LABEL;

export const COMPONENT_LABEL = { syndic: "Syndic", fibre: "Fibre" } as const;
export type Component = keyof typeof COMPONENT_LABEL;

export type DueStatus = "paid" | "partial" | "due" | "late";
export const DUE_STATUS: Record<DueStatus, { label: string; tone: "success" | "warning" | "danger" | "neutral" }> = {
  paid: { label: "Payé", tone: "success" },
  partial: { label: "Partiel", tone: "warning" },
  due: { label: "À payer", tone: "warning" },
  late: { label: "En retard", tone: "danger" },
};
