import type { APIResponse } from "linky";

export const dailyProduction: APIResponse = {
  idPrm: "24366425295967",
  etapeMetier: "BRUT",
  periode: {
    dateDebut: "2024-11-24",
    dateFin: "2024-11-25",
  },
  typeValeur: "GLOBALE",
  modeCalcul: "DIFF.INDEX",
  pas: "P1D",
  grandeur: [
    {
      grandeurMetier: "PROD",
      grandeurPhysique: "EA",
      unite: "Wh",
      points: [
        {
          v: "12873",
          d: "2024-11-24",
        },
      ],
      calendrier: [],
    },
  ],
  contexte: [],
};
