# Phase 2 — Appartements et cotisations : rapport

## Fonctionnalités
- Fiches appartements (édition journalisée), fibre (activation/désactivation datées, historique, jamais rétroactives).
- Tarifs historisés (date d'effet au 1er du mois, refus rétroactif).
- Génération mensuelle idempotente + tâche quotidienne automatique (pg_cron), montants figés.
- Paiements validés en une étape, idempotents ; affectation FIFO ou explicite ; avances ; caisse par axe.
- Annulation motivée avec contrepassation ; régularisation (remise/majoration) motivée.
- Statuts : payé (vert), à payer / partiel (orange), en retard à partir du 10 (rouge).
- Pages : tableau de bord (attendu, encaissé, reste, recouvrement, impayés, caisse, avances), appartements, fiche,
  cotisations par mois, paiements, nouveau paiement (aperçu d'affectation), impayés (relance WhatsApp), tarifs, mon compte.
- Reçus PDF numérotés (R-000001) côté admin et portail.
- Portail : situation, cotisations 24 mois, paiements, reçus, solde de caisse ; strictement limité à l'appartement du lien.

## Migration
`20261203162808_phase2_cotisations.sql` — appliquée sur Supabase ; empreinte des fonctions et vues identique à la base de
test locale (vérifiée par hachage).

## Tests (exécutés)
| Suite | Résultat |
|---|---|
| Typage + build | OK |
| Unitaires | 13 / 13 |
| Base de données (PG 16 local) | 50 / 50 — scénarios 1 à 10, 13, partie cotisations de l'exemple global (3 600 / 900) |
| E2E (Supabase réel, lecture seule) | 28 / 28 (desktop + mobile), dont parcours admin connecté |
| Supabase réel | RLS 28/28 tables, 0 droit anonyme sur tables, anon : portal_situation + portal_receipt uniquement |

## Anomalies
1. Affichage des montants : un nombre JSON (format PostgREST) était interprété en centimes (3 600 DH → « 36 DH »).
   Latent (montants à 0). **Corrigé et testé.**

## Risques résiduels
- Parcours d'écriture (paiement, annulation, fibre, lien) non testés depuis l'interface : testés en base uniquement,
  pour ne pas écrire dans la base réelle (écritures financières non supprimables). Recommandation : projet Supabase de test.
- Avertissements Supabase « SECURITY DEFINER exécutable » : intentionnels (contrôle admin/jeton dans chaque fonction).
- Protection des mots de passe compromis (Supabase Auth) désactivée : à activer si l'offre le permet.
- Inscriptions publiques à désactiver dans Supabase Auth ; mot de passe admin initial à changer (page « Mon compte »).
