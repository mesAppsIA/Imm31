# Installation et déploiement — IMMEUBLE 31

> Aucun déploiement en production sans autorisation explicite du propriétaire du projet.

## 1. Supabase (fait en phase 1)

Projet `immeuble-31` (région eu-west-3, Paris), plan gratuit. Migrations appliquées : voir `supabase/migrations/`.

⚠️ Plan gratuit : le projet est **mis en pause après 7 jours sans activité** et n'a pas de sauvegarde exploitable.
Prévoir des exports réguliers (phase 4) ou passer au plan Pro avant la mise en service.

### Réglages à faire dans le tableau de bord Supabase

1. **Authentication → Sign In / Providers → Email** : désactiver « Allow new users to sign up ».
2. **Authentication → URL Configuration** : `Site URL` = l'adresse de l'application.
3. **Authentication → Users → Add user** : créer le compte administrateur (e-mail + mot de passe long,
   cocher « Auto Confirm User »).
4. Déclarer ce compte administrateur (SQL Editor) :

```sql
insert into public.admin_users (user_id, building_id, display_name)
select u.id, b.id, 'Syndic'
  from auth.users u, public.buildings b
 where u.email = 'ADRESSE-DU-SYNDIC';
```

## 2. Développement local

```bash
npm ci
cp .env.example .env.local   # URL + clé publique du projet
npm run dev                  # http://localhost:3000
```

Tests :

```bash
bash scripts/db-local.sh     # PostgreSQL local (ou TEST_DATABASE_URL=postgres://…)
npm test                     # unitaires
npm run test:db              # migrations + RLS + intégrité, sur une base jetable
npm run build && npm run test:e2e
```

## 3. Vercel (à faire après validation)

1. Nouveau projet relié au dépôt GitHub.
2. Variables : `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (clé publique uniquement).
3. Déploiements de prévisualisation uniquement jusqu'à autorisation de mise en production.

## 4. Nouvelles migrations

Chaque changement de schéma = un nouveau fichier `supabase/migrations/<horodatage>_<nom>.sql`, testé par
`npm run test:db` avant d'être appliqué au projet. On ne modifie jamais une migration déjà appliquée.
