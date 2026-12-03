# Sécurité — IMMEUBLE 31

## Rôles

| Qui | Comment | Accès |
|---|---|---|
| Administrateur (1 compte) | Supabase Auth (e-mail + mot de passe), présent dans `admin_users` | Lecture de tout ; écritures non financières directes ; écritures financières via fonctions SQL |
| Utilisateur connecté non admin | Compte Supabase sans ligne `admin_users` | **Rien** (RLS) |
| Copropriétaire | Lien privé → rôle `anon` | **Uniquement** `portal_situation(jeton)` : données de son appartement |
| Rôle `anon` | Clé publique | Aucune table, aucune vue, une seule fonction |

La clé `service_role` n'est **jamais** utilisée par l'application (ni serveur ni navigateur). `src/lib/env.ts`
refuse de démarrer si une clé secrète est configurée par erreur.

## Liens personnels

- Jeton : 32 octets aléatoires (`gen_random_bytes`), encodés en base64url (43 caractères) — 256 bits d'entropie.
- Stockage : **uniquement le hash SHA-256** (`portal_tokens.token_hash`). Le jeton n'est affiché qu'une fois,
  à la création. Le journal d'audit exclut le hash.
- Format du lien : `https://<domaine>/p#<jeton>`. Le fragment `#…` n'est **jamais envoyé au serveur** : il
  n'apparaît ni dans les journaux d'accès, ni dans l'en-tête `Referer`. La page l'échange contre un cookie
  `httpOnly` (`POST /api/portal/session`) puis l'efface de la barre d'adresse.
- Révocation / régénération : immédiates (vérification du hash à chaque requête). Un seul lien actif par appartement.
- Aucun paramètre ne permet de choisir l'appartement : il est déterminé par le jeton seul.
- Limitation des tentatives : 10 échecs / 15 min par client (IP hachée), 100 échecs / min au total.
  Tentatives journalisées dans `portal_access_log`.

## Base de données

- RLS activée sur **toutes** les tables (vérifié par test et sur le projet réel).
- Privilèges révoqués par défaut (`anon`, `authenticated`), y compris le droit `EXECUTE` global sur les fonctions.
- Fonctions `SECURITY DEFINER` avec `search_path = ''` ; fonctions internes dans le schéma `private` (non exposé).
- Journaux financiers, échéances, affectations, audit : modification et suppression impossibles (triggers).
- Journal d'audit (`audit_logs`) alimenté par triggers sur 26 tables : acteur, rôle, action, avant/après.
- Stockage : bucket `documents` privé (PDF/images, 10 Mo max), accès admin uniquement, URLs signées.

## En-têtes HTTP

`Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex`, `X-Frame-Options: DENY`, CSP (`frame-ancestors 'none'`),
HSTS, `nosniff`, `Permissions-Policy`. `robots.txt` interdit toute indexation.

## Points d'attention connus

- La limitation par client repose sur l'IP transmise par le serveur ; un appel direct à l'API Supabase peut
  fournir une autre valeur. La limite globale et l'entropie de 256 bits rendent néanmoins la force brute impossible.
- Un lien transféré à un tiers donne accès à la situation de l'appartement : régénérer le lien en cas de doute.
- Pas de double authentification (choix validé). Le compte admin doit avoir un mot de passe long et unique.
