# IMMEUBLE 31 — Syndic de copropriété

Application web de gestion du syndic de l'Immeuble 31 (15 appartements, MAD, Africa/Casablanca).

- **Cotisations** : syndic 200 DH/mois (obligatoire) + fibre 100 DH/mois (facultative, historisée).
- **Caisse unique** à journal en écriture seule, corrections par contrepassation.
- **Portail copropriétaire** par lien privé (jeton aléatoire haché, révocable).
- Dépenses, récurrentes, budgets, gros travaux, rapports : phases suivantes.

**Stack** : Next.js 16 (App Router) · TypeScript strict · Tailwind CSS v4 · composants shadcn/ui ·
Supabase (PostgreSQL, Auth, Storage) · Zod · React Hook Form · Vitest · Playwright.

## Démarrage

```bash
npm ci
cp .env.example .env.local
npm run dev
```

## Tests

| Commande | Contenu |
|---|---|
| `npm test` | Tests unitaires (montants, validation) |
| `npm run test:db` | Toutes les migrations sur une base PostgreSQL jetable : RLS, droits, intégrité, portail |
| `npm run test:e2e` | Parcours navigateur (desktop + mobile), en-têtes de sécurité |

## Documentation

- [Architecture et décisions](docs/ARCHITECTURE.md)
- [Sécurité](docs/SECURITE.md)
- [Installation et déploiement](docs/DEPLOIEMENT.md)
- Rapports de phase : [`docs/phases/`](docs/phases)
