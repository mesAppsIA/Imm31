export type Kind = "syndic" | "fibre" | "travaux";

export interface Apartment {
  num: number;
  owner: string;
  phone: string;
  fibre: boolean;
}

export interface Payment {
  id: string;
  apt: number;
  kind: Kind;
  /** Mois concerné (YYYY-MM) pour syndic / fibre */
  period?: string;
  /** Chantier concerné pour un appel de fonds travaux */
  workId?: string;
  amount: number;
  date: string;
  caisseId: string;
  note?: string;
}

export interface Expense {
  id: string;
  date: string;
  label: string;
  category: string;
  amount: number;
  caisseId: string;
  workId?: string;
  recurringId?: string;
}

export interface Recurring {
  id: string;
  label: string;
  category: string;
  amount: number;
  caisseId: string;
  day: number;
  active: boolean;
}

export interface Caisse {
  id: string;
  name: string;
  initial: number;
}

export interface Movement {
  id: string;
  date: string;
  type: "recette" | "transfert";
  label: string;
  amount: number;
  caisseId: string;
  toCaisseId?: string;
}

export type WorkStatus = "prévu" | "en cours" | "terminé";

export interface Work {
  id: string;
  title: string;
  description: string;
  budget: number;
  status: WorkStatus;
  startDate: string;
  /** Appel de fonds par appartement (0 = financé par la caisse) */
  quotePerApt: number;
}

export interface Settings {
  buildingName: string;
  fraisSyndic: number;
  fraisFibre: number;
  /** Premier mois de cotisation (YYYY-MM) */
  startMonth: string;
  categories: string[];
  defaultCaisseId: string;
}

export interface AppData {
  settings: Settings;
  apartments: Apartment[];
  payments: Payment[];
  expenses: Expense[];
  recurring: Recurring[];
  caisses: Caisse[];
  movements: Movement[];
  works: Work[];
  /** budgets[année][catégorie] = montant annuel prévu */
  budgets: Record<string, Record<string, number>>;
}

export interface Stored {
  version: number;
  data: AppData;
}
