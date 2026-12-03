import type { AppData } from "./types";

export const APT_COUNT = 15;

export function defaultData(now = new Date()): AppData {
  const year = now.getFullYear();
  return {
    settings: {
      buildingName: "Immeuble 31",
      fraisSyndic: 200,
      fraisFibre: 100,
      startMonth: `${year}-01`,
      categories: [
        "Ménage",
        "Électricité",
        "Eau",
        "Ascenseur",
        "Gardiennage",
        "Fibre / Internet",
        "Entretien",
        "Travaux",
        "Divers",
      ],
      defaultCaisseId: "caisse",
    },
    apartments: Array.from({ length: APT_COUNT }, (_, i) => ({
      num: i + 1,
      owner: "",
      phone: "",
      fibre: true,
    })),
    payments: [],
    expenses: [],
    recurring: [],
    caisses: [
      { id: "caisse", name: "Caisse (espèces)", initial: 0 },
      { id: "banque", name: "Compte bancaire", initial: 0 },
    ],
    movements: [],
    works: [],
    budgets: {},
  };
}
