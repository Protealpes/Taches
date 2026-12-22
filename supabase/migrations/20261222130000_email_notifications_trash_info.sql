-- Notifications : corbeille et « infos demandées à ».
-- À appliquer APRÈS la migration de la corbeille (colonnes tasks.deleted_at / deleted_by, purge private.purge_trash()).
-- - Mise à la corbeille d'une tâche urgente : email « tâche supprimée » (au passage deleted_at null → non null).
-- - Restauration, purge et modifications d'une tâche dans la corbeille : aucun email.
-- - Statut « Besoin d'infos » avec une personne de l'équipe : traitée comme « En attente de » (demande, puis réponse au demandeur).
-- - Une demande (en attente / infos) adressée à soi-même est quand même envoyée.
-- - Suivi de mes tâches (activé par défaut) : la personne qui a créé une tâche est prévenue à chaque changement de statut.

alter table public.profiles add column notify_my_tasks boolean not null default true;
alter table private.email_outbox drop constraint email_outbox_kind_check;
alter table private.email_outbox add constraint email_outbox_kind_check
  check (kind in ('assigned','waiting','reply','comment','urgent','change','overdue','deleted','status'));

create or replace function private.last_asker(p_task uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select actor_id from public.task_activity
  where task_id = p_task and (kind in ('waiting_on', 'info_from') or (kind = 'created' and to_value in ('en_attente', 'besoin_infos')))
  order by id desc limit 1;
$$;

create or replace function private.queue_email(p_to uuid, p_actor uuid, p_kind text, t public.tasks, p_forced boolean, p_extra jsonb default '{}')
returns void language plpgsql security definer set search_path = '' as $$
declare
  r public.profiles;
  wanted boolean;
begin
  -- on ne prévient pas la personne qui agit, sauf si elle se demande quelque chose à elle-même
  if p_to is null or (p_to = p_actor and p_kind <> 'waiting') then return; end if;
  select * into r from public.profiles where id = p_to and active;
  if not found then return; end if;
  wanted := case p_kind
      when 'assigned' then r.notify_assigned
      when 'waiting'  then r.notify_waiting
      when 'reply'    then r.notify_reply
      when 'comment'  then r.notify_comment
      when 'change'   then r.notify_change
      when 'overdue'  then r.notify_overdue
      when 'status'   then r.notify_my_tasks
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
    'info_from', coalesce((select full_name from public.profiles where id = t.info_from_id), t.info_from_company),
    'creator', (select full_name from public.profiles where id = t.created_by),
    'category', (select jsonb_build_object('name', name, 'color', color) from public.categories where id = t.category_id)
  ) || p_extra);
end $$;

create or replace function private.tasks_notify() returns trigger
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
    if new.deleted_at is not null then return null; end if;
    if new.status = 'en_attente' then
      perform private.queue_email(new.waiting_on_id, actor, 'waiting', new, new.urgent);
    elsif new.status = 'besoin_infos' then
      perform private.queue_email(new.info_from_id, actor, 'waiting', new, new.urgent);
    end if;
    if new.assignee_id is distinct from coalesce(new.waiting_on_id, new.info_from_id) then
      perform private.queue_email(new.assignee_id, actor, 'assigned', new, new.urgent);
    end if;
    return null;
  end if;

  if tg_op = 'DELETE' then
    -- purge de la corbeille ou tâche déjà dans la corbeille : déjà prévenu à la mise à la corbeille
    if coalesce(current_setting('app.purging_trash', true), '') = 'on' or old.deleted_at is not null then
      return old;
    end if;
    if old.urgent then
      for p in select distinct x from unnest(array[old.assignee_id, old.created_by, old.waiting_on_id, old.info_from_id, private.last_asker(old.id)]) x where x is not null loop
        perform private.queue_email(p, actor, 'deleted', old, true);
      end loop;
    end if;
    return old;
  end if;

  -- corbeille
  if new.deleted_at is not null and old.deleted_at is null then
    if old.urgent then
      for p in select distinct x from unnest(array[old.assignee_id, old.created_by, old.waiting_on_id, old.info_from_id, private.last_asker(old.id)]) x where x is not null loop
        perform private.queue_email(p, coalesce(actor, new.deleted_by), 'deleted', old, true);
      end loop;
    end if;
    return null;
  end if;
  if new.deleted_at is not null or old.deleted_at is not null then
    return null;  -- modification dans la corbeille ou restauration
  end if;

  forced := new.urgent or old.urgent;
  asked := (new.status = 'en_attente' and new.waiting_on_id is distinct from old.waiting_on_id)
        or (new.status = 'besoin_infos' and new.info_from_id is not null and new.info_from_id is distinct from old.info_from_id);
  answered := (old.status = 'en_attente' and new.status <> 'en_attente' and actor = old.waiting_on_id)
           or (old.status = 'besoin_infos' and new.status <> 'besoin_infos' and actor = old.info_from_id);
  notable := new.status is distinct from old.status or new.due_date is distinct from old.due_date;

  if new.status is distinct from old.status then
    changes := changes || jsonb_build_object('field', 'status', 'from', old.status, 'to', new.status);
  end if;
  if new.status = 'en_attente' and new.waiting_on_id is distinct from old.waiting_on_id then
    changes := changes || jsonb_build_object('field', 'waiting_on', 'to', private.person_name(new.waiting_on_id));
  end if;
  if new.status = 'besoin_infos' and (new.info_from_id is distinct from old.info_from_id or new.info_from_company is distinct from old.info_from_company) then
    changes := changes || jsonb_build_object('field', 'info_from', 'to', coalesce(private.person_name(new.info_from_id), new.info_from_company));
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
      new.assignee_id, old.assignee_id, new.created_by, new.waiting_on_id, old.waiting_on_id,
      new.info_from_id, old.info_from_id, private.last_asker(new.id)]) x where x is not null loop
    if asked and p = coalesce(new.waiting_on_id, new.info_from_id) then
      perform private.queue_email(p, actor, 'waiting', new, forced);
    elsif p = new.assignee_id and new.assignee_id is distinct from old.assignee_id then
      perform private.queue_email(p, actor, 'assigned', new, forced);
    elsif answered then
      perform private.queue_email(p, actor, 'reply', new, forced, jsonb_build_object('changes', changes));
    elsif new.urgent and not old.urgent then
      perform private.queue_email(p, actor, 'urgent', new, true);
    elsif p = new.created_by and new.status is distinct from old.status then
      -- suivi de mes tâches : réglage propre, sauf urgence ; sinon le réglage « changements » prend le relais
      if new.urgent or exists (select 1 from public.profiles where id = p and notify_my_tasks) then
        perform private.queue_email(p, actor, 'status', new, forced, jsonb_build_object('changes', changes));
      else
        perform private.queue_email(p, actor, 'change', new, forced, jsonb_build_object('changes', changes));
      end if;
    elsif forced or notable then
      perform private.queue_email(p, actor, 'change', new, forced, jsonb_build_object('changes', changes));
    end if;
  end loop;
  return null;
exception when others then
  raise warning 'notification email : %', sqlerrm;
  return coalesce(new, old);
end $$;

create or replace function private.comments_notify() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  t public.tasks;
  p uuid;
  k text;
begin
  select * into t from public.tasks where id = new.task_id;
  if not found or t.deleted_at is not null then return null; end if;
  k := case when (t.status = 'en_attente' and new.author_id = t.waiting_on_id)
              or (t.status = 'besoin_infos' and new.author_id = t.info_from_id) then 'reply' else 'comment' end;
  for p in select distinct x from unnest(array[t.assignee_id, t.created_by, t.waiting_on_id, t.info_from_id, private.last_asker(t.id)]) x where x is not null loop
    perform private.queue_email(p, new.author_id, k, t, t.urgent, jsonb_build_object('comment', new.body, 'comment_at', new.created_at));
  end loop;
  return null;
exception when others then
  raise warning 'notification email : %', sqlerrm;
  return null;
end $$;

create or replace function private.queue_overdue() returns void
language plpgsql security definer set search_path = '' as $$
declare
  t public.tasks;
  p uuid;
  today date := (now() at time zone 'Europe/Paris')::date;
begin
  for t in select * from public.tasks where status <> 'termine' and deleted_at is null and due_date < today and due_date >= today - 7 loop
    for p in select distinct x from unnest(array[coalesce(t.assignee_id, t.created_by), t.waiting_on_id, t.info_from_id]) x where x is not null loop
      if not exists (select 1 from private.email_outbox o where o.task_id = t.id and o.recipient_id = p and o.kind = 'overdue' and o.payload->>'due_date' = t.due_date::text) then
        perform private.queue_email(p, null, 'overdue', t, t.urgent, jsonb_build_object('days_late', today - t.due_date));
      end if;
    end loop;
  end loop;
  delete from private.email_outbox where created_at < now() - interval '30 days';
end $$;

revoke execute on function private.last_asker(uuid), private.queue_email(uuid, uuid, text, public.tasks, boolean, jsonb),
  private.tasks_notify(), private.comments_notify(), private.queue_overdue() from public, anon, authenticated;
