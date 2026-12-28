-- Adresse email de secours : les emails des tâches urgentes y sont aussi envoyés.
-- Rangée dans une table à part, lisible seulement par la personne elle-même (profiles est lisible par toute l'équipe).

create table public.notification_emails (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  urgent_email text not null check (length(urgent_email) <= 254 and urgent_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  updated_at timestamptz not null default now()
);
alter table public.notification_emails enable row level security;
create policy "mon email de secours" on public.notification_emails for all to authenticated
  using (user_id = (select auth.uid()) and private.is_active_user())
  with check (user_id = (select auth.uid()) and private.is_active_user());
grant select, insert, update, delete on public.notification_emails to authenticated;

drop function public.claim_emails(text, int);
create function public.claim_emails(p_secret text, p_limit int default 20)
returns table (id bigint, kind text, task_id uuid, payload jsonb, email text, full_name text, backup_email text)
language plpgsql security definer set search_path = '' as $$
begin
  if p_secret is null or p_secret is distinct from (select decrypted_secret from vault.decrypted_secrets where name = 'send_emails_secret') then
    raise exception 'secret invalide' using errcode = '42501';
  end if;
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
  select c.id, c.kind, c.task_id, c.payload, p.email, p.full_name,
    -- seulement pour une tâche urgente (ou qui vient de l'être), et si l'adresse diffère
    case when (c.kind in ('urgent', 'deleted') or (c.payload->>'urgent')::boolean or c.payload->'changes' @> '[{"field":"urgent"}]')
          and lower(n.urgent_email) <> lower(p.email) then n.urgent_email end
  from claimed c join public.profiles p on p.id = c.recipient_id
  left join public.notification_emails n on n.user_id = c.recipient_id
  order by c.id;
end $$;
revoke execute on function public.claim_emails(text, int) from public, anon, authenticated;
grant execute on function public.claim_emails(text, int) to service_role;
