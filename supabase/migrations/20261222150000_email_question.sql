-- Notifications : la question posée en « Besoin d'infos » (tasks.info_question) est reprise dans l'email.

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
    'question', case when t.status = 'besoin_infos' then t.info_question end,
    'creator', (select full_name from public.profiles where id = t.created_by),
    'category', (select jsonb_build_object('name', name, 'color', color) from public.categories where id = t.category_id)
  ) || p_extra);
end $$;

revoke execute on function private.queue_email(uuid, uuid, text, public.tasks, boolean, jsonb) from public, anon, authenticated;
