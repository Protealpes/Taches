-- Case à part « Une tâche que j'ai créée est terminée » (demande de Teddy, 2026-12-28) : ACTIVÉE par défaut, pour tous.
-- Les autres changements de statut (notify_my_tasks) restent désactivés par défaut.
alter table public.profiles add column notify_my_tasks_done boolean not null default true;

-- Modifie les fonctions en place (leur dernière version vient de plusieurs migrations).
do $$
declare d text;
begin
  d := pg_get_functiondef('private.tasks_notify'::regproc);
  if position('and notify_my_tasks)' in d) = 0 then raise exception 'tasks_notify : motif introuvable'; end if;
  execute replace(d, 'and notify_my_tasks)', 'and (notify_my_tasks or (new.status = ''termine'' and notify_my_tasks_done)))');

  d := pg_get_functiondef('private.queue_email'::regproc);
  if position('then r.notify_my_tasks' in d) = 0 then raise exception 'queue_email : motif introuvable'; end if;
  execute replace(d, 'then r.notify_my_tasks', 'then case when t.status = ''termine'' then r.notify_my_tasks or r.notify_my_tasks_done else r.notify_my_tasks end');
end $$;
