-- Imitation minimale de Supabase et du schéma existant, pour tester la migration des notifications en local.
do $$ begin
  create role anon; create role authenticated; create role service_role bypassrls;
exception when duplicate_object then null; end $$;
create schema extensions; create extension pgcrypto schema extensions;
create schema auth; create schema private; create schema vault; create schema net; create schema cron;
grant usage on schema auth, private to authenticated;
create function auth.uid() returns uuid language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''), nullif(current_setting('test.uid', true), ''))::uuid $$;
create table vault.decrypted_secrets (name text, decrypted_secret text);
create function vault.create_secret(s text, n text) returns void language sql as $$ insert into vault.decrypted_secrets values (n, s) $$;
create table net.calls (url text, headers jsonb);
create function net.http_post(url text, headers jsonb, body jsonb, timeout_milliseconds int) returns bigint language sql as $$ insert into net.calls values (url, headers); select 1::bigint $$;
create function cron.schedule(n text, s text, c text) returns bigint language sql as $$ select 1::bigint $$;

create type public.task_status as enum ('a_faire','en_cours','besoin_infos','en_attente','termine');
create type public.user_role as enum ('admin','membre');
create table public.profiles (id uuid primary key, full_name text not null default '', email text not null, role public.user_role not null default 'membre',
  active boolean not null default false, color text not null default '#4f46e5', created_at timestamptz not null default now());
create table public.categories (id uuid primary key default gen_random_uuid(), name text not null unique, color text not null default '#64748b');
create table public.tasks (id uuid primary key default gen_random_uuid(), title text not null, description text not null default '',
  status public.task_status not null default 'a_faire', urgent boolean not null default false,
  assignee_id uuid references public.profiles(id) on delete set null, waiting_on_id uuid references public.profiles(id) on delete set null,
  created_by uuid references public.profiles(id) on delete set null default auth.uid(), due_date date, position double precision not null default 0,
  completed_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  category_id uuid references public.categories(id) on delete set null,
  info_from_id uuid references public.profiles(id) on delete set null, info_from_company text, info_question text, waiting_on_company text,
  deleted_at timestamptz, deleted_by uuid,
  constraint waiting_on_required check (status <> 'en_attente' or waiting_on_id is not null or waiting_on_company is not null));
create table public.task_comments (id uuid primary key default gen_random_uuid(), task_id uuid not null references public.tasks(id) on delete cascade,
  author_id uuid references public.profiles(id) on delete set null default auth.uid(), body text not null, created_at timestamptz not null default now());
create table public.task_activity (id bigint generated always as identity primary key, task_id uuid not null references public.tasks(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete set null, kind text not null, from_value text, to_value text, created_at timestamptz not null default now());
create function private.is_active_user() returns boolean language sql stable security definer set search_path = '' as $$ select exists (select 1 from public.profiles where id = auth.uid() and active) $$;
create function private.is_admin() returns boolean language sql stable security definer set search_path = '' as $$ select exists (select 1 from public.profiles where id = auth.uid() and active and role = 'admin') $$;

create function public.tasks_before_write() returns trigger language plpgsql set search_path = '' as $$ begin
  if new.status <> 'en_attente' then new.waiting_on_id := null; end if;
  if new.status <> 'besoin_infos' then new.info_from_id := null; new.info_from_company := null; new.info_question := null; end if; return new; end $$;
create trigger tasks_before_write before insert or update on public.tasks for each row execute function public.tasks_before_write();
create function public.tasks_log_activity() returns trigger language plpgsql security definer set search_path = '' as $$ begin
  if tg_op = 'INSERT' then insert into public.task_activity (task_id, actor_id, kind, to_value) values (new.id, auth.uid(), 'created', new.status::text); return new; end if;
  if new.waiting_on_id is distinct from old.waiting_on_id and new.waiting_on_id is not null then
    insert into public.task_activity (task_id, actor_id, kind, to_value) values (new.id, auth.uid(), 'waiting_on', new.waiting_on_id::text); end if;
  if new.info_from_id is distinct from old.info_from_id and new.info_from_id is not null then
    insert into public.task_activity (task_id, actor_id, kind, to_value) values (new.id, auth.uid(), 'info_from', new.info_from_id::text); end if;
  return new; end $$;
create trigger tasks_log_activity after insert or update on public.tasks for each row execute function public.tasks_log_activity();
alter table public.tasks enable row level security;
create policy t on public.tasks to authenticated using (private.is_active_user()) with check (private.is_active_user());
alter table public.task_comments enable row level security;
create policy c on public.task_comments to authenticated using (private.is_active_user()) with check (author_id = auth.uid());
grant all on all tables in schema public to authenticated;
grant usage on schema public to authenticated, service_role;
