/**
 * Aperçu de l'affectation d'un paiement, en centimes (aucun flottant).
 * Reproduit la règle de la base (private.apply_credit) : échéances les plus anciennes d'abord,
 * syndic avant fibre ; la part restante devient une avance.
 * La base reste la source de vérité : cet aperçu sert uniquement à l'affichage avant validation.
 */
export interface OpenDue {
  due_id: string;
  month: string; // YYYY-MM-DD
  component: "syndic" | "fibre";
  remainingCents: number;
}
export interface AllocationLine {
  due_id: string;
  cents: number;
}

const ORDER = { syndic: 0, fibre: 1 } as const;

export function sortDues<T extends Pick<OpenDue, "month" | "component">>(dues: T[]): T[] {
  return [...dues].sort((a, b) => a.month.localeCompare(b.month) || ORDER[a.component] - ORDER[b.component]);
}

export function previewAllocation(
  dues: OpenDue[],
  amountCents: number,
  explicit: AllocationLine[] = [],
): { lines: AllocationLine[]; creditCents: number; errors: string[] } {
  const errors: string[] = [];
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) return { lines: [], creditCents: 0, errors: ["Montant invalide"] };
  const remaining = new Map(dues.map((d) => [d.due_id, d.remainingCents]));
  const taken = new Map<string, number>();
  let left = amountCents;

  for (const e of explicit) {
    const r = remaining.get(e.due_id);
    if (r === undefined) {
      errors.push("Échéance inconnue ou déjà soldée");
      continue;
    }
    if (!Number.isSafeInteger(e.cents) || e.cents <= 0) {
      errors.push("Montant d'affectation invalide");
      continue;
    }
    if (e.cents > r) errors.push("Affectation supérieure au reste dû");
    if (e.cents > left) errors.push("Les affectations dépassent le montant du paiement");
    const c = Math.min(e.cents, r, left);
    remaining.set(e.due_id, r - c);
    taken.set(e.due_id, (taken.get(e.due_id) ?? 0) + c);
    left -= c;
  }
  for (const d of sortDues(dues)) {
    if (left <= 0) break;
    const r = remaining.get(d.due_id) ?? 0;
    if (r <= 0) continue;
    const c = Math.min(r, left);
    remaining.set(d.due_id, r - c);
    taken.set(d.due_id, (taken.get(d.due_id) ?? 0) + c);
    left -= c;
  }
  const lines = [...taken].filter(([, c]) => c > 0).map(([due_id, cents]) => ({ due_id, cents }));
  return { lines, creditCents: left, errors };
}
