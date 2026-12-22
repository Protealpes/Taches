-- Notifications par email.
-- Tâche urgente : tout ce qui s'y passe est envoyé aux personnes concernées, sans réglage possible.
-- Autres tâches : chacun choisit ses situations dans « Mon compte » (tout est désactivé au départ).

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;

alter table public.profiles
  add column notify_assigned boolean not null default false,
  add column notify_waiting  boolean not null default false,
  add column notify_reply    boolean not null default false,
  add column notify_comment  boolean not null default false,
  add column notify_change   boolean not null default false,
  add column notify_overdue  boolean not null default false;

-- File d'attente : le contenu est figé au moment de l'événement, l'envoi se fait après la validation de la transaction.
create table private.email_outbox (
  id bigint generated always as identity primary key,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  task_id uuid not null,
  kind text not null check (kind in ('assigned','waiting','reply','comment','urgent','change','overdue','deleted')),
  payload jsonb not null,
  status text not null default 'pending' check (status in ('pending','sending','sent','failed')),
  attempts int not null default 0,
  next_attempt_at timestamptz not null default now(),
  claimed_at timestamptz,
  sent_at timestamptz,
  last_error text,
  created_at timestamptz not null default now()
);
create index email_outbox_todo_idx on private.email_outbox (next_attempt_at) where status in ('pending','sending');
create index email_outbox_recipient_idx on private.email_outbox (recipient_id);
create index email_outbox_task_idx on private.email_outbox (task_id, kind);
alter table private.email_outbox enable row level security;
revoke all on private.email_outbox from public, anon, authenticated;

-- Secret partagé entre la base et l'Edge Function, généré ici et jamais affiché.
select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'send_emails_secret');

create function private.person_name(p uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((select nullif(full_name, '') from public.profiles where id = p), 'Quelqu’un');
$$;

-- Met un email en file si la personne doit le recevoir.
create function private.queue_email(p_to uuid, p_actor uuid, p_kind text, t public.tasks, p_forced boolean, p_extra jsonb default '{}')
returns void language plpgsql security definer set search_path = '' as $$
declare
  r public.profiles;
  wanted boolean;
begin
  if p_to is null or p_to = p_actor then return; end if;
  select * into r from public.profiles where id = p_to and active;
  if not found then return; end if;
  wanted := case p_kind
      when 'assigned' then r.notify_assigned
      when 'waiting'  then r.notify_waiting
      when 'reply'    then r.notify_reply
      when 'comment'  then r.notify_comment
      when 'change'   then r.notify_change
      when 'overdue'  then r.notify_overdue
      else false end;
  if not (p_forced or wanted) then return; end if;
  insert into private.email_outbox (recipient_id, task_id, kind, payload)
  values (p_to, t.id, p_kind, jsonb_build_object(
    'actor', private.person_name(p_actor),
    'actor_color', (select color from public.profiles where id = p_actor),
    'title', t.title,
    'status', t.status,
    'urgent', t.urgent,
    'due_date', t.due_date,
    'assignee', (select full_name from public.profiles where id = t.assignee_id),
    'waiting_on', (select full_name from public.profiles where id = t.waiting_on_id),
    'creator', (select full_name from public.profiles where id = t.created_by),
    'category', (select jsonb_build_object('name', name, 'color', color) from public.categories where id = t.category_id)
  ) || p_extra);
end $$;

-- Dernière personne ayant demandé un retour sur la tâche.
create function private.last_asker(p_task uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select actor_id from public.task_activity
  where task_id = p_task and (kind = 'waiting_on' or (kind = 'created' and to_value = 'en_attente'))
  order by id desc limit 1;
$$;

create function private.tasks_notify() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  forced boolean;
  asked boolean;
  answered boolean;
  notable boolean;
  changes jsonb := '[]';
  p uuid;
begin
  if tg_op = 'INSERT' then
    if new.status = 'en_attente' then
      perform private.queue_email(new.waiting_on_id, actor, 'waiting', new, new.urgent);
    end if;
    if new.assignee_id is distinct from new.waiting_on_id then
      perform private.queue_email(new.assignee_id, actor, 'assigned', new, new.urgent);
    end if;
    return null;
  end if;

  if tg_op = 'DELETE' then
    if old.urgent then
      for p in select distinct x from unnest(array[old.assignee_id, old.created_by, old.waiting_on_id, private.last_asker(old.id)]) x where x is not null loop
        perform private.queue_email(p, actor, 'deleted', old, true);
      end loop;
    end if;
    return old;
  end if;

  forced := new.urgent or old.urgent;
  asked := new.status = 'en_attente' and new.waiting_on_id is distinct from old.waiting_on_id;
  answered := old.status = 'en_attente' and new.status <> 'en_attente' and actor = old.waiting_on_id;
  notable := new.status is distinct from old.status or new.due_date is distinct from old.due_date;

  if new.status is distinct from old.status then
    changes := changes || jsonb_build_object('field', 'status', 'from', old.status, 'to', new.status);
  end if;
  if asked then
    changes := changes || jsonb_build_object('field', 'waiting_on', 'to', private.person_name(new.waiting_on_id));
  end if;
  if new.assignee_id is distinct from old.assignee_id then
    changes := changes || jsonb_build_object('field', 'assignee', 'to', case when new.assignee_id is not null then private.person_name(new.assignee_id) end);
  end if;
  if new.due_date is distinct from old.due_date then
    changes := changes || jsonb_build_object('field', 'due_date', 'to', new.due_date);
  end if;
  if new.urgent is distinct from old.urgent then
    changes := changes || jsonb_build_object('field', 'urgent', 'to', new.urgent);
  end if;
  if new.category_id is distinct from old.category_id then
    changes := changes || jsonb_build_object('field', 'category', 'to', (select name from public.categories where id = new.category_id));
  end if;
  if new.title is distinct from old.title then
    changes := changes || jsonb_build_object('field', 'title', 'to', new.title);
  end if;
  if new.description is distinct from old.description then
    changes := changes || jsonb_build_object('field', 'description');
  end if;
  if changes = '[]' then return null; end if;  -- simple déplacement dans la colonne

  -- Une seule notification par personne et par modification : la plus parlante pour elle.
  for p in select distinct x from unnest(array[
      new.assignee_id, old.assignee_id, new.created_by, new.waiting_on_id, old.waiting_on_id, private.last_asker(new.id)]) x where x is not null loop
    if asked and p = new.waiting_on_id then
      perform private.queue_email(p, actor, 'waiting', new, forced);
    elsif p = new.assignee_id and new.assignee_id is distinct from old.assignee_id then
      perform private.queue_email(p, actor, 'assigned', new, forced);
    elsif answered then
      perform private.queue_email(p, actor, 'reply', new, forced, jsonb_build_object('changes', changes));
    elsif new.urgent and not old.urgent then
      perform private.queue_email(p, actor, 'urgent', new, true);
    elsif forced or notable then
      perform private.queue_email(p, actor, 'change', new, forced, jsonb_build_object('changes', changes));
    end if;
  end loop;
  return null;
exception when others then
  -- une notification ne doit jamais empêcher d'enregistrer une tâche
  raise warning 'notification email : %', sqlerrm;
  return coalesce(new, old);
end $$;

-- « z_ » : après tasks_log_activity, pour que last_asker soit à jour.
create trigger z_tasks_notify after insert or update on public.tasks
  for each row execute function private.tasks_notify();
create trigger tasks_notify_delete before delete on public.tasks
  for each row execute function private.tasks_notify();

create function private.comments_notify() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  t public.tasks;
  p uuid;
  k text;
begin
  select * into t from public.tasks where id = new.task_id;
  k := case when t.status = 'en_attente' and new.author_id = t.waiting_on_id then 'reply' else 'comment' end;
  for p in select distinct x from unnest(array[t.assignee_id, t.created_by, t.waiting_on_id, private.last_asker(t.id)]) x where x is not null loop
    perform private.queue_email(p, new.author_id, k, t, t.urgent, jsonb_build_object('comment', new.body, 'comment_at', new.created_at));
  end loop;
  return null;
exception when others then
  raise warning 'notification email : %', sqlerrm;
  return null;
end $$;
create trigger comments_notify after insert on public.task_comments
  for each row execute function private.comments_notify();

-- Échéances dépassées : une fois par échéance, à la personne assignée (ou au créateur) et à la personne attendue.
create function private.queue_overdue() returns void
language plpgsql security definer set search_path = '' as $$
declare
  t public.tasks;
  p uuid;
  today date := (now() at time zone 'Europe/Paris')::date;
begin
  for t in select * from public.tasks where status <> 'termine' and due_date < today and due_date >= today - 7 loop
    for p in select distinct x from unnest(array[coalesce(t.assignee_id, t.created_by), t.waiting_on_id]) x where x is not null loop
      if not exists (select 1 from private.email_outbox o where o.task_id = t.id and o.recipient_id = p and o.kind = 'overdue' and o.payload->>'due_date' = t.due_date::text) then
        perform private.queue_email(p, null, 'overdue', t, t.urgent, jsonb_build_object('days_late', today - t.due_date));
      end if;
    end loop;
  end loop;
  delete from private.email_outbox where created_at < now() - interval '30 days';
end $$;

-- Réveille l'Edge Function s'il y a quelque chose à envoyer.
create function private.dispatch_emails() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from private.email_outbox where status in ('pending','sending') and next_attempt_at <= now()) then
    perform net.http_post(
      url := 'https://fciapjipqccofznzspnk.supabase.co/functions/v1/send-emails',
      headers := jsonb_build_object('Content-Type', 'application/json',
        'x-send-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'send_emails_secret')),
      body := '{}'::jsonb,
      timeout_milliseconds := 30000);
  end if;
end $$;

create function private.outbox_dispatch() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.dispatch_emails();
  return null;
end $$;
create trigger email_outbox_dispatch after insert on private.email_outbox
  for each statement execute function private.outbox_dispatch();

-- Appelées par l'Edge Function uniquement (service_role + secret).
create function public.claim_emails(p_secret text, p_limit int default 20)
returns table (id bigint, kind text, task_id uuid, payload jsonb, email text, full_name text)
language plpgsql security definer set search_path = '' as $$
begin
  if p_secret is null or p_secret is distinct from (select decrypted_secret from vault.decrypted_secrets where name = 'send_emails_secret') then
    raise exception 'secret invalide' using errcode = '42501';
  end if;
  -- trop ancien pour être utile (messagerie restée indisponible)
  update private.email_outbox o set status = 'failed', last_error = coalesce(o.last_error, 'expiré')
    where o.status in ('pending','sending') and o.created_at < now() - interval '24 hours';
  return query
  with todo as (
    select o.id from private.email_outbox o
    where (o.status = 'pending' or (o.status = 'sending' and o.claimed_at < now() - interval '10 minutes'))
      and o.next_attempt_at <= now()
    order by o.id limit p_limit for update skip locked
  ), claimed as (
    update private.email_outbox o set status = 'sending', claimed_at = now(), attempts = o.attempts + 1
    from todo where o.id = todo.id returning o.*
  )
  select c.id, c.kind, c.task_id, c.payload, p.email, p.full_name
  from claimed c join public.profiles p on p.id = c.recipient_id order by c.id;
end $$;

create function public.finish_email(p_secret text, p_id bigint, p_error text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_secret is null or p_secret is distinct from (select decrypted_secret from vault.decrypted_secrets where name = 'send_emails_secret') then
    raise exception 'secret invalide' using errcode = '42501';
  end if;
  update private.email_outbox set
    status = case when p_error is null then 'sent' else 'pending' end,
    sent_at = case when p_error is null then now() end,
    last_error = left(p_error, 500),
    next_attempt_at = case when p_error is null then next_attempt_at else now() + interval '5 minutes' * attempts * attempts end
  where id = p_id;
end $$;

revoke execute on all functions in schema private from public, anon;
revoke execute on function private.person_name(uuid), private.queue_email(uuid, uuid, text, public.tasks, boolean, jsonb), private.last_asker(uuid),
  private.tasks_notify(), private.comments_notify(), private.queue_overdue(), private.dispatch_emails(), private.outbox_dispatch() from authenticated;
grant execute on function private.is_admin(), private.is_active_user() to authenticated;
revoke execute on function public.claim_emails(text, int), public.finish_email(text, bigint, text) from public, anon, authenticated;
grant execute on function public.claim_emails(text, int), public.finish_email(text, bigint, text) to service_role;

-- Reprise des envois en échec, et échéances chaque matin (8 h en hiver, 9 h en été).
select cron.schedule('emails-reprise', '*/5 * * * *', 'select private.dispatch_emails()');
select cron.schedule('emails-echeances', '0 7 * * *', 'select private.queue_overdue()');
