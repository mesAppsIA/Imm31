import type { AppData, Kind, Payment } from "./types";

export const MONTHS = ["Jan", "Fév", "Mar", "Avr", "Mai", "Juin", "Juil", "Août", "Sep", "Oct", "Nov", "Déc"];
export const MONTHS_LONG = [
  "janvier", "février", "mars", "avril", "mai", "juin",
  "juillet", "août", "septembre", "octobre", "novembre", "décembre",
];

export function ym(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function today(d = new Date()): string {
  return `${ym(d)}-${String(d.getDate()).padStart(2, "0")}`;
}

export function monthsOf(year: number): string[] {
  return MONTHS.map((_, i) => `${year}-${String(i + 1).padStart(2, "0")}`);
}

export function addMonths(period: string, n: number): string {
  const [y, m] = period.split("-").map(Number);
  const t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
}

/** Mois de `from` à `to` inclus (vide si from > to) */
export function monthRange(from: string, to: string): string[] {
  const out: string[] = [];
  for (let p = from; p <= to; p = addMonths(p, 1)) out.push(p);
  return out;
}

export function monthLabel(period: string): string {
  const [y, m] = period.split("-").map(Number);
  return `${MONTHS_LONG[m - 1]} ${y}`;
}

const nf = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });
export function dh(n: number): string {
  return `${nf.format(Math.round(n * 100) / 100)} DH`;
}

export function uid(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID().slice(0, 12);
  return Math.random().toString(36).slice(2, 14);
}

export function feeFor(data: AppData, apt: number, kind: "syndic" | "fibre"): number {
  if (kind === "syndic") return data.settings.fraisSyndic;
  const a = data.apartments.find((x) => x.num === apt);
  return a?.fibre ? data.settings.fraisFibre : 0;
}

export function paidFor(data: AppData, apt: number, kind: Kind, period: string): number {
  let s = 0;
  for (const p of data.payments) if (p.apt === apt && p.kind === kind && p.period === period) s += p.amount;
  return s;
}

export type CellStatus = "paid" | "partial" | "late" | "future" | "na" | "before";

export function cellStatus(data: AppData, apt: number, kind: "syndic" | "fibre", period: string, now = ym()): CellStatus {
  const fee = feeFor(data, apt, kind);
  const paid = paidFor(data, apt, kind, period);
  if (fee <= 0) return paid > 0 ? "paid" : "na";
  if (paid >= fee) return "paid";
  if (period < data.settings.startMonth) return paid > 0 ? "partial" : "before";
  if (paid > 0) return "partial";
  return period <= now ? "late" : "future";
}

export interface KindSummary {
  expected: number; // dû jusqu'au mois courant
  paid: number; // payé sur la période due
  arrears: number; // reste dû
  advance: number; // payé d'avance (mois futurs)
  lateMonths: string[];
}

export function kindSummary(data: AppData, apt: number, kind: "syndic" | "fibre", now = ym()): KindSummary {
  const fee = feeFor(data, apt, kind);
  const due = monthRange(data.settings.startMonth, now);
  let expected = 0, paid = 0, arrears = 0, advance = 0;
  const lateMonths: string[] = [];
  for (const m of due) {
    const p = paidFor(data, apt, kind, m);
    expected += fee;
    paid += Math.min(p, fee || p);
    const miss = Math.max(0, fee - p);
    arrears += miss;
    if (miss > 0) lateMonths.push(m);
  }
  for (const p of data.payments) {
    if (p.apt === apt && p.kind === kind && p.period && p.period > now) advance += p.amount;
  }
  return { expected, paid, arrears, advance, lateMonths };
}

export interface WorkShare {
  workId: string;
  title: string;
  due: number;
  paid: number;
}

export function workShares(data: AppData, apt: number): WorkShare[] {
  return data.works
    .filter((w) => w.quotePerApt > 0)
    .map((w) => ({
      workId: w.id,
      title: w.title,
      due: w.quotePerApt,
      paid: data.payments
        .filter((p) => p.apt === apt && p.kind === "travaux" && p.workId === w.id)
        .reduce((s, p) => s + p.amount, 0),
    }));
}

export interface AptSummary {
  num: number;
  syndic: KindSummary;
  fibre: KindSummary;
  works: WorkShare[];
  worksArrears: number;
  totalArrears: number;
}

export function aptSummary(data: AppData, apt: number, now = ym()): AptSummary {
  const syndic = kindSummary(data, apt, "syndic", now);
  const fibre = kindSummary(data, apt, "fibre", now);
  const works = workShares(data, apt);
  const worksArrears = works.reduce((s, w) => s + Math.max(0, w.due - w.paid), 0);
  return { num: apt, syndic, fibre, works, worksArrears, totalArrears: syndic.arrears + fibre.arrears + worksArrears };
}

export function caisseBalances(data: AppData): Record<string, number> {
  const b: Record<string, number> = {};
  for (const c of data.caisses) b[c.id] = c.initial;
  const add = (id: string, n: number) => {
    b[id] = (b[id] ?? 0) + n;
  };
  for (const p of data.payments) add(p.caisseId, p.amount);
  for (const e of data.expenses) add(e.caisseId, -e.amount);
  for (const m of data.movements) {
    if (m.type === "recette") add(m.caisseId, m.amount);
    else {
      add(m.caisseId, -m.amount);
      if (m.toCaisseId) add(m.toCaisseId, m.amount);
    }
  }
  return b;
}

export function sum<T>(arr: T[], f: (x: T) => number): number {
  return arr.reduce((s, x) => s + f(x), 0);
}

export function inYear(date: string | undefined, year: number): boolean {
  return !!date && date.startsWith(`${year}-`);
}

/** Dépenses de l'année par catégorie */
export function spentByCategory(data: AppData, year: number): Record<string, number> {
  const r: Record<string, number> = {};
  for (const e of data.expenses) if (inYear(e.date, year)) r[e.category] = (r[e.category] ?? 0) + e.amount;
  return r;
}

/** Crée les paiements nécessaires pour solder `count` mois à partir de `from` */
export function buildMonthPayments(
  data: AppData,
  apt: number,
  kind: "syndic" | "fibre",
  from: string,
  count: number,
  base: Omit<Payment, "id" | "apt" | "kind" | "period" | "amount">,
): Payment[] {
  const fee = feeFor(data, apt, kind);
  const out: Payment[] = [];
  for (let i = 0; i < count; i++) {
    const period = addMonths(from, i);
    const missing = fee - paidFor(data, apt, kind, period);
    if (missing > 0) out.push({ ...base, id: uid(), apt, kind, period, amount: missing });
  }
  return out;
}

/** Premier mois non soldé à partir du mois de démarrage */
export function firstUnpaid(data: AppData, apt: number, kind: "syndic" | "fibre"): string {
  const fee = feeFor(data, apt, kind);
  let p = data.settings.startMonth;
  for (let i = 0; i < 240; i++, p = addMonths(p, 1)) if (paidFor(data, apt, kind, p) < fee) return p;
  return p;
}
