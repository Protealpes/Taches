-- Clé personnelle pour créer une tâche à la voix depuis un téléphone (Raccourci iPhone).
-- Seule l'empreinte de la clé est conservée. La clé ne permet que de créer des tâches.
create table private.voice_keys (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  key_hash text unique,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
alter table private.voice_keys enable row level security;

create function private.voice_key_hash(p_key text) returns text
language sql immutable set search_path to '' as $$
  select encode(extensions.digest(p_key, 'sha256'), 'hex');
$$;

/** Crée (ou remplace) la clé de l'utilisateur connecté et la renvoie : elle n'est plus lisible ensuite. */
create function public.create_voice_key() returns text
language plpgsql security definer set search_path to '' as $$
declare k text := 'tv_' || encode(extensions.gen_random_bytes(24), 'hex');
begin
  if not private.is_active_user() then raise exception 'Non autorisé'; end if;
  insert into private.voice_keys (user_id, key_hash) values (auth.uid(), private.voice_key_hash(k))
  on conflict (user_id) do update set key_hash = excluded.key_hash, created_at = now(), last_used_at = null;
  return k;
end $$;

create function public.disable_voice_key() returns void
language sql security definer set search_path to '' as $$
  update private.voice_keys set key_hash = null where user_id = auth.uid();
$$;

create function public.voice_key_status() returns table (created_at timestamptz, last_used_at timestamptz)
language sql stable security definer set search_path to '' as $$
  select v.created_at, v.last_used_at from private.voice_keys v where v.user_id = auth.uid() and v.key_hash is not null;
$$;

/** Utilisateur actif correspondant à une clé, sinon null. Réservé à l'Edge Function voice-task. */
create function public.voice_key_user(p_key text) returns uuid
language sql security definer set search_path to '' as $$
  update private.voice_keys v set last_used_at = now()
  from public.profiles p
  where v.key_hash = private.voice_key_hash(p_key) and p.id = v.user_id and p.active
  returning v.user_id;
$$;

/** Crée une tâche « À faire » au nom d'un utilisateur : historique et emails se comportent comme s'il l'avait créée dans l'outil. */
create function public.create_voice_task(p_user uuid, p_title text, p_description text, p_urgent boolean, p_assignee uuid, p_category uuid, p_due date) returns uuid
language plpgsql security definer set search_path to '' as $$
declare new_id uuid;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  insert into public.tasks (title, description, urgent, assignee_id, category_id, due_date, created_by, position)
  values (p_title, coalesce(p_description, ''), coalesce(p_urgent, false), p_assignee, p_category, p_due, p_user,
    (select least(0, min(t.position)) - 1024 from public.tasks t where t.status = 'a_faire' and t.deleted_at is null))
  returning id into new_id;
  return new_id;
end $$;

revoke execute on function private.voice_key_hash(text) from public, anon, authenticated;
revoke execute on function public.create_voice_key(), public.disable_voice_key(), public.voice_key_status() from public, anon;
revoke execute on function public.voice_key_user(text), public.create_voice_task(uuid, text, text, boolean, uuid, uuid, date) from public, anon, authenticated;
grant execute on function public.create_voice_key(), public.disable_voice_key(), public.voice_key_status() to authenticated;
grant execute on function public.voice_key_user(text), public.create_voice_task(uuid, text, text, boolean, uuid, uuid, date) to service_role;
