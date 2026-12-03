# Rapport — Phase 1 : Fondations

Date : 2026-12-03 · Statut : **terminée, en attente de validation**

## Réalisé

- Remplacement complet de la v1 par Next.js 16 + Supabase.
- Projet Supabase `immeuble-31` (eu-west-3, plan gratuit) : 9 migrations appliquées.
- Schéma normalisé : 28 tables + vue `cash_balance` (UUID, clés étrangères, index, contraintes CHECK/UNIQUE/EXCLUDE).
- Seed : IMMEUBLE 31, appartements 1 à 15, 10 catégories, tarifs 200/100 DH, caisse unique (solde initial 0).
- Sécurité base : RLS sur 28/28 tables, aucun droit anonyme sauf `portal_situation`, fonctions internes privées,
  journaux immuables, audit par triggers, bucket de documents privé.
- Portail : jetons 256 bits hachés, régénération / révocation, limitation des tentatives, lien `/p#jeton`.
- Application : connexion admin (Supabase Auth + contrôle `admin_users`), proxy de session, espace admin
  (tableau de bord et liste des appartements sur données réelles), portail initial, en-têtes de sécurité.
- CI GitHub Actions (typage, unitaires, base PostgreSQL 17, build, e2e si variables configurées).

## Résultats des tests (exécutés le 2026-12-03)

| Suite | Résultat |
|---|---|
| Typage strict (`tsc`) | OK |
| Unitaires (Vitest) | 7 / 7 |
| Base de données (PostgreSQL 16 local, migrations complètes) | 27 / 27 |
| Bout en bout (Playwright, desktop + mobile, Supabase réel) | 20 / 20 |
| Vérification sur le projet Supabase réel | 15 appartements, RLS 28/28, 0 droit anonyme sur les tables |

Tests du cahier des charges couverts dès cette phase : 10 (idempotence), 14, 15, 16, 17 (niveau base),
plus le refus des modifications de mouvements validés (préalable au test 13).

## Anomalies rencontrées et corrigées

1. Révocation du droit `EXECUTE` incomplète (droit global `PUBLIC`) → corrigée et testée.
2. Contrainte de caisse trop stricte pour les contrepassations → corrigée.
3. Conflit de nom trigger / contrainte → renommé.
4. Format des montants `fr-MA` (« 4.500 ») ambigu → format « 4 500 DH ».

## Risques résiduels

- Plan Supabase gratuit : pause après 7 jours d'inactivité, pas de sauvegarde exploitable.
- Compte administrateur unique sans double authentification (choix validé).
- Inscription publique Supabase Auth à désactiver dans le tableau de bord (un compte inscrit n'aurait
  cependant aucun accès : RLS).
- Concurrence : les contrôles d'affectation seront complétés par des verrous de ligne dans les fonctions de
  paiement (phase 2).
- Les tests e2e ajoutent quelques tentatives échouées dans `portal_access_log` du projet (avant mise en service).

## En attente

- Démarrage validé : caisse à 0 DH et cotisations dues à partir de janvier 2027 (migration `contributions_start`).
- Compte administrateur créé et vérifié (connexion réelle testée). Mot de passe initial à changer.
