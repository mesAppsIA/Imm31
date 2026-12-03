# Architecture — IMMEUBLE 31

## Vue d'ensemble

Monolithe modulaire **Next.js (App Router) + Supabase (PostgreSQL, Auth, Storage)**.

```
Navigateur ──► Next.js (Vercel)
                 ├─ /login, /admin/*   session Supabase Auth (cookies httpOnly), RLS « admin »
                 ├─ /p                 portail copropriétaire : jeton → cookie httpOnly → RPC anonyme
                 └─ Server Actions     écritures → fonctions PostgreSQL transactionnelles
                        │
                        ▼
                Supabase PostgreSQL  ◄── toute la logique financière critique
```

## Organisation du code

| Dossier | Rôle |
|---|---|
| `src/app/` | Routes (UI) : `login`, `admin/*`, `p` (portail), `api/portal/session` |
| `src/components/ui/` | Composants d'interface (style shadcn/ui, Tailwind v4) |
| `src/domains/<domaine>/` | Logique par domaine : `schema.ts` (Zod), `queries.ts`, `actions.ts`, `server.ts` |
| `src/lib/` | Utilitaires transverses : `money.ts` (centimes), `env.ts`, clients Supabase |
| `supabase/migrations/` | Schéma SQL versionné (source de vérité) |
| `supabase/tests/` | Simulation minimale de Supabase pour les tests locaux et la CI |
| `tests/unit`, `tests/db`, `tests/e2e` | Vitest (unitaires), Vitest + PostgreSQL réel, Playwright |

## Décisions (ADR)

**ADR-1 — Logique financière dans PostgreSQL.** Toute écriture financière passe par des fonctions SQL
exécutées en une transaction. Les rôles `anon` et `authenticated` n'ont **aucun** droit `INSERT/UPDATE/DELETE`
sur les tables financières. Garantit l'atomicité, empêche les écritures partielles et les contournements depuis l'API.

**ADR-2 — Montants en `NUMERIC(12,2)`.** En TypeScript, uniquement des centimes entiers (`src/lib/money.ts`),
convertis depuis la chaîne renvoyée par PostgreSQL sans passer par un flottant.

**ADR-3 — Échéances figées.** Le montant d'une échéance est copié depuis le tarif en vigueur au moment de la
génération. Tarifs (`contribution_rules`) et abonnements fibre (`fiber_subscriptions`) sont datés, sans chevauchement
(contraintes d'exclusion). Une modification ne touche donc jamais le passé. Contrainte d'unicité
`(appartement, mois, composante)` : pas de double génération.

**ADR-4 — Journal de caisse en écriture seule.** `cash_movements` refuse toute modification ou suppression (trigger,
y compris pour le propriétaire de la base). Les corrections se font par contrepassation (`reverses_id`, même montant,
sens opposé, une seule fois). Solde = solde initial + entrées − sorties, recalculé par la vue `cash_balance`.

**ADR-5 — Idempotence.** Paiements et dépenses portent une `idempotency_key` unique générée par le formulaire :
une double soumission ne peut pas créer deux opérations.

**ADR-6 — Affectations explicites.** `payment_allocations` relie un paiement à des échéances ou des contributions
travaux. Contrôle en fin de transaction : affectations ≤ paiement, payé ≤ dû (régularisations comprises), même
appartement. Le montant non affecté d'un paiement constitue l'avance.

**ADR-7 — Portail par jeton.** Voir `docs/SECURITE.md`.

**ADR-8 — Un seul immeuble, une seule caisse.** Index uniques « singleton » ; la ventilation analytique
(syndic / fibre / travaux / divers) est un attribut des mouvements, pas des caisses distinctes.

**ADR-9 — Règles de calendrier.** Échéance le 1er du mois, retard à partir du 10 (`buildings.due_day`,
`buildings.late_from_day`). Fuseau `Africa/Casablanca`. La fibre est due pour un mois si l'abonnement est actif
le 1er de ce mois, sans prorata.

**ADR-10 — Paiement validé en une étape.** L'administrateur valide le paiement en le saisissant ; seul un paiement
validé crée un mouvement de caisse. Le statut `pending` reste disponible (ex. virement annoncé non vérifié).

## Modèle de données

28 tables (toutes avec RLS) + la vue `cash_balance`. Principales :
`buildings`, `apartments`, `admin_users`, `portal_tokens`, `portal_access_log`, `contribution_rules`,
`fiber_subscriptions`, `contribution_periods`, `contribution_dues`, `contribution_adjustments`,
`payment_transactions`, `payment_allocations`, `expense_categories`, `suppliers`, `expenses`, `recurring_expenses`,
`recurring_occurrences`, `budgets`, `budget_lines`, `cash_accounts`, `cash_movements`, `projects`, `project_quotes`,
`project_calls`, `project_contributions`, `documents`, `announcements`, `audit_logs`.

Le détail (colonnes, contraintes) est dans `supabase/migrations/`.

## ADR-11 — Affectation des paiements et avances (phase 2)
Un paiement est validé à la saisie (une étape). Les affectations explicites sont prioritaires ; le reste couvre les
échéances les plus anciennes (syndic avant fibre). La part non affectée est une **avance** (crédit = paiements validés −
affectations), affectée automatiquement à chaque génération de mois. En caisse, un mouvement par axe : syndic, fibre,
et `divers` pour l'avance (axe figé au moment de l'encaissement ; l'analyse par composante se fait via les affectations).

## ADR-12 — Génération mensuelle
`private.generate_month` est idempotente (contraintes d'unicité). Une tâche pg_cron quotidienne (00:15 UTC) rattrape les
mois manquants jusqu'au mois courant ; l'administrateur peut générer jusqu'au mois suivant. Fibre facturée si
l'abonnement est actif le 1er du mois. Aucune modification rétroactive : tarifs et clôtures de fibre refusés sur des mois
déjà générés (déclencheurs).

## ADR-13 — Date métier de test
`private.today()` lit `imm31.today` si défini (sessions SQL directes de test uniquement ; PostgREST ne permet pas de le
définir), sinon la date Africa/Casablanca.
