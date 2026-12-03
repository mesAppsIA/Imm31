# Syndic Immeuble 31

Petite application web pour gérer le syndic de copropriété de l'Immeuble 31 (15 appartements).

## Fonctionnalités

- **Cotisations** : grille 15 appartements × 12 mois, un clic pour encaisser ou annuler un mois.
  - Frais de syndic : 200 DH/mois. Fibre : 100 DH/mois (chaque appartement peut être abonné ou non).
  - Encaissement de plusieurs mois d'un coup, paiements partiels, paiements d'avance.
- **Tableau de bord** : solde des caisses, impayés, taux d'encaissement du mois, retards avec **rappel WhatsApp** prérempli.
- **Dépenses** : saisie par catégorie et par caisse, filtres par mois et par catégorie.
- **Dépenses récurrentes** (ménage, gardien, ascenseur…) : enregistrées d'un clic chaque mois.
- **Caisses** : espèces, banque, etc. Soldes, transferts, autres recettes, journal des opérations.
- **Budget annuel** par catégorie, avec comparaison au réel et résultat prévisionnel.
- **Gros travaux** : budget, dépenses rattachées, appel de fonds par appartement et suivi des participations.
- **Lien personnel par appartement** (`/appart/1` à `/appart/15`, avec un jeton secret) : le copropriétaire consulte ses cotisations, ses retards, ses paiements et un résumé des dépenses de l'immeuble, sans mot de passe.
- Export JSON (sauvegarde), export CSV (Excel), import.
- Adapté au mobile, mode sombre automatique.

## Démarrer en local

```bash
npm install
npm run dev
```

Ouvrez http://localhost:3000. En local, le mot de passe par défaut est `admin` et les données sont stockées dans `data/db.json`.

## Mettre en ligne (Vercel + Supabase)

1. Créez un projet Supabase gratuit et exécutez `supabase/schema.sql` dans l'éditeur SQL.
2. Importez ce dépôt sur Vercel et définissez les variables d'environnement (voir `.env.example`) :
   - `ADMIN_PASSWORD` : mot de passe de l'espace syndic
   - `APP_SECRET` : longue chaîne aléatoire (signe les sessions et les liens des appartements)
   - `SUPABASE_URL` et `SUPABASE_SERVICE_ROLE_KEY`
3. Déployez. Dans l'onglet **Apparts**, copiez ou envoyez par WhatsApp le lien de chaque appartement.

> Changer `APP_SECRET` invalide tous les liens déjà envoyés aux copropriétaires.

## Technique

Next.js (App Router) + TypeScript, sans autre dépendance. Les données (petit volume) sont stockées dans un seul document JSON,
avec un verrou optimiste qui évite d'écraser les modifications faites en même temps depuis un autre appareil.

```bash
npm test         # tests des calculs (retards, soldes…)
npm run typecheck
npm run build
```
