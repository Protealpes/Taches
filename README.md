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

## Notifications par email

- Tâche urgente : toute action (assignation, demande, réponse, commentaire, modification, suppression, retard) envoie un email aux personnes concernées, sauf à celle qui agit. Non désactivable.
- Autres tâches : chacun active les situations voulues dans « Mon compte » (désactivées par défaut).
- Personnes concernées : assignée, créatrice, attendue, et la dernière à avoir demandé un retour.

Les triggers remplissent `private.email_outbox`, puis l'Edge Function `send-emails` envoie via l'API MailerSend (nouvel essai toutes les 5 minutes en cas d'échec, abandon après 24 h). Gabarit : `supabase/functions/send-emails/template.ts`.

- Secret à définir dans Supabase : `MAILERSEND_API_TOKEN`
- Déploiement : `supabase functions deploy send-emails --no-verify-jwt` (la fonction vérifie son propre secret)
- Tests : `supabase/tests/run.sh` (PostgreSQL 16 local)

## Création par la voix

Dans « Nouvelle tâche », « Dicter la tâche » transcrit la demande avec la dictée du navigateur (Chrome, Safari ; ailleurs, on écrit la demande). L'Edge Function `voice-task` en tire ensuite un brouillon avec Claude (`claude-haiku-5-5`) : titre, description, personne, catégorie, échéance, et urgent uniquement si c'est dit explicitement. Sans personne désignée, la tâche va à Teddy (`DEFAULT_ASSIGNEE_ID` dans la fonction) ; elle arrive toujours dans « À faire ». Rien n'est créé avant validation.

- Secret à définir dans Supabase : `ANTHROPIC_API_KEY`
- Déploiement : `supabase functions deploy voice-task --no-verify-jwt` (la fonction vérifie elle-même la session ou la clé)
- Téléphone : `/dictee` affiche un bouton pour démarrer l'écoute (annulable) et crée la tâche après l'analyse, sans relecture. On l'ajoute à l'écran d'accueil comme un simple raccourci
- Installation : « Recevoir le lien » (page de connexion ou « Mon compte ») envoie un lien de connexion à usage unique (Edge Function `install-link`, à déployer avec `--no-verify-jwt`) vers `/installer`, qui montre les étapes selon le téléphone
- iPhone : le raccourci doit s'ouvrir dans Safari (option « app web » désactivée), sinon la session n'est pas partagée et il faut se reconnecter une fois. Si la dictée ne répond pas, on écrit ou on utilise le micro du clavier
- `voice-task` accepte aussi `{ cle, texte }` avec une clé personnelle (table `voice_keys`), pour un éventuel Raccourci Apple ; aucun écran ne crée de clé pour l'instant
- Envoyé à l'IA : le texte dicté, les noms de l'équipe et des catégories (ni emails ni autres tâches)

## Raccourcis

- `C` : nouvelle tâche
- `/` ou `Ctrl K` : recherche
- `Échap` : fermer le panneau

## Base de données

Le schéma (tables, RLS, triggers) est géré par migrations dans le projet Supabase. Pour les récupérer en local : `supabase link --project-ref fciapjipqccofznzspnk && supabase db pull`.

L'Edge Function se trouve dans `supabase/functions/admin-users` (déploiement : `supabase functions deploy admin-users`).
