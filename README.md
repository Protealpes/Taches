# Tâches · Protéalpes

Outil interne de gestion de tâches (Kanban) : À faire, En cours, Besoin d'infos, En attente (de quelqu'un), Terminé.

- Front : React + TypeScript (Vite), Tailwind CSS v4, dnd-kit
- Back : Supabase, projet « Protealpes Taches » (`fciapjipqccofznzspnk`, séparé du projet des stats)
- Edge Function `admin-users` : création de comptes, mot de passe, activation (admins seulement)

## Développement

```bash
cp .env.example .env   # renseigner la clé publishable
npm install
npm run dev
```

## Comptes

- Le tout premier compte créé dans Supabase devient automatiquement admin.
- Ensuite, seuls les comptes créés depuis la page Administration sont actifs ; une inscription directe crée un compte désactivé sans aucun accès.

## Raccourcis

- `C` : nouvelle tâche
- `/` ou `Ctrl K` : recherche
- `Échap` : fermer le panneau

## Base de données

Le schéma (tables, RLS, triggers) est géré par migrations dans le projet Supabase. Pour les récupérer en local : `supabase link --project-ref fciapjipqccofznzspnk && supabase db pull`.

L'Edge Function se trouve dans `supabase/functions/admin-users` (déploiement : `supabase functions deploy admin-users`).
