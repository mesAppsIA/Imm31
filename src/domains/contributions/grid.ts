/**
 * Grille « une case par mois » d'un appartement.
 *
 * Règles (identiques à la base de données, qui reste seule juge) :
 * - un mois généré affiche ce qui reste dû (échéances figées) ;
 * - un mois non encore généré affiche le montant attendu au tarif en vigueur
 *   (syndic + fibre si l'abonnement est actif le 1er du mois) ;
 * - l'avance détenue couvre les mois non générés dans l'ordre (comme l'imputation automatique) ;
 * - cocher un mois sélectionne aussi tous les mois impayés antérieurs : le paiement est imputé
 *   du plus ancien au plus récent, la sélection correspond donc exactement à l'imputation réelle.
 */
import { toCents, type Cents } from "@/lib/money";
import { addMonths } from "@/lib/format";

export interface GridDue {
  month: string;
  amount_due: number | string;
  paid: number | string;
  remaining: number | string;
  status: "paid" | "partial" | "due" | "late";
}
export interface GridRule {
  component: "syndic" | "fibre";
  amount: number | string;
  effective_from: string;
  effective_to: string | null;
}
export interface GridFiber {
  start_date: string;
  end_date: string | null;
}

export type MonthState = "before_start" | "paid" | "partial" | "due" | "late" | "advance" | "open";

export interface GridMonth {
  month: string;
  state: MonthState;
  /** Montant restant à encaisser pour ce mois (0 si payé, couvert ou hors période) */
  toPay: Cents;
  /** Montant total du mois (dû ou attendu) */
  total: Cents;
  generated: boolean;
}

const c = (v: number | string | null | undefined): Cents => toCents(String(v ?? 0));

function ruleAmount(rules: GridRule[], component: GridRule["component"], month: string): Cents {
  const r = rules.find((x) => x.component === component && x.effective_from <= month && (!x.effective_to || x.effective_to > month));
  return r ? c(r.amount) : (0 as Cents);
}

/** Montant attendu pour un mois non encore généré */
export function expectedAmount(month: string, rules: GridRule[], fibers: GridFiber[]): Cents {
  const fiber = fibers.some((f) => f.start_date <= month && (!f.end_date || f.end_date > month));
  return (ruleAmount(rules, "syndic", month) + (fiber ? ruleAmount(rules, "fibre", month) : 0)) as Cents;
}

export function buildGrid(input: {
  year: number;
  start: string;
  dues: GridDue[];
  rules: GridRule[];
  fibers: GridFiber[];
  credit: number | string;
}): GridMonth[] {
  const byMonth = new Map<string, { due: Cents; remaining: Cents; paid: Cents; late: boolean }>();
  for (const d of input.dues) {
    const m = byMonth.get(d.month) ?? { due: 0 as Cents, remaining: 0 as Cents, paid: 0 as Cents, late: false };
    m.due = (m.due + c(d.amount_due)) as Cents;
    m.remaining = (m.remaining + c(d.remaining)) as Cents;
    m.paid = (m.paid + c(d.paid)) as Cents;
    m.late ||= d.status === "late";
    byMonth.set(d.month, m);
  }
  const lastGenerated = [...byMonth.keys()].sort().at(-1);
  // L'avance couvre les mois non générés, à partir du premier d'entre eux
  let month = lastGenerated ? addMonths(lastGenerated, 1) : input.start;
  if (month < input.start) month = input.start;
  const yearEnd = `${input.year}-12-01`;
  let credit = c(input.credit);
  const covered = new Set<string>();
  while (month <= yearEnd && credit > 0) {
    const exp = expectedAmount(month, input.rules, input.fibers);
    if (exp <= 0 || credit < exp) break;
    credit = (credit - exp) as Cents;
    covered.add(month);
    month = addMonths(month, 1);
  }

  const out: GridMonth[] = [];
  for (let i = 1; i <= 12; i++) {
    const m = `${input.year}-${String(i).padStart(2, "0")}-01`;
    const g = byMonth.get(m);
    if (m < input.start) {
      out.push({ month: m, state: "before_start", toPay: 0 as Cents, total: 0 as Cents, generated: false });
    } else if (g) {
      const state: MonthState = g.remaining <= 0 ? "paid" : g.late ? "late" : g.paid > 0 ? "partial" : "due";
      out.push({ month: m, state, toPay: (g.remaining > 0 ? g.remaining : 0) as Cents, total: g.due, generated: true });
    } else {
      const exp = expectedAmount(m, input.rules, input.fibers);
      const isCovered = covered.has(m);
      out.push({ month: m, state: isCovered ? "advance" : "open", toPay: isCovered ? (0 as Cents) : exp, total: exp, generated: false });
    }
  }
  return out;
}

export const isPayable = (m: GridMonth) => m.toPay > 0 && m.state !== "before_start";

/**
 * Sélection « jusqu'au mois X » : tous les mois à payer jusqu'à X inclus.
 * `earlierOutstanding` = reste dû des années précédentes (imputé en premier par la base).
 */
export function selectionUpTo(grid: GridMonth[], until: string | null, earlierOutstanding: Cents = 0 as Cents) {
  if (!until) return { months: [] as string[], total: 0 as Cents, includesEarlier: false };
  const months = grid.filter((m) => isPayable(m) && m.month <= until);
  const total = (months.reduce((s, m) => s + m.toPay, 0) + earlierOutstanding) as Cents;
  return { months: months.map((m) => m.month), total, includesEarlier: earlierOutstanding > 0 };
}
