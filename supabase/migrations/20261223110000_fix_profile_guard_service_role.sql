-- Appliquée le 2026-12-23 via MCP Supabase : guard_profile_update n'appelle private.is_admin()
-- que pour authenticated/anon (la fonction admin-users, en service_role, n'a pas accès au schéma private).
create or replace function public.guard_profile_update() returns trigger
language plpgsql set search_path to '' as $function$
begin
  if (new.role is distinct from old.role or new.active is distinct from old.active or new.email is distinct from old.email or new.id is distinct from old.id)
     and current_user in ('authenticated','anon') then
    if not private.is_admin() then
      raise exception 'Seul un admin peut modifier le rôle ou le statut';
    end if;
  end if;
  return new;
end $function$;
