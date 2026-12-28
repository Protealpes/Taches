-- Clé personnelle et création de tâche à la voix depuis un téléphone. Tout est annulé à la fin.
begin;
insert into public.profiles (id, full_name, email, active) values
  ('00000000-0000-4000-8000-0000000000a1', 'Voix A', 'va@test.fr', true),
  ('00000000-0000-4000-8000-0000000000a2', 'Voix B', 'vb@test.fr', true);
do $$
declare
  a uuid := '00000000-0000-4000-8000-0000000000a1';
  b uuid := '00000000-0000-4000-8000-0000000000a2';
  k text; k2 text; t uuid; n int;
begin
  perform set_config('test.uid', a::text, true);
  set local role authenticated;
  k := public.create_voice_key();
  assert k like 'tv_%' and length(k) = 51, 'format de clé';
  assert (select count(*) from public.voice_key_status()) = 1, 'statut actif';
  begin perform public.voice_key_user(k); raise exception 'voice_key_user accessible'; exception when insufficient_privilege then null; end;
  begin perform public.create_voice_task(b, 'x', '', false, a, null, null); raise exception 'create_voice_task accessible'; exception when insufficient_privilege then null; end;
  begin perform 1 from private.voice_keys; raise exception 'table lisible'; exception when insufficient_privilege then null; end;

  set local role service_role;
  assert public.voice_key_user(k) = a, 'clé reconnue';
  assert public.voice_key_user('tv_faux') is null, 'clé fausse refusée';
  t := public.create_voice_task(a, 'Vocale', 'd', true, b, null, '2027-01-01');
  reset role;
  assert (select created_by = a and assignee_id = b and urgent and status = 'a_faire' and due_date = '2027-01-01' and position < 0 from public.tasks where id = t), 'tâche créée';
  assert (select actor_id = a from public.task_activity where task_id = t and kind = 'created'), 'auteur dans l’historique';
  select count(*) into n from private.email_outbox where task_id = t and recipient_id = b and payload->>'actor' = 'Voix A';
  assert n = 1, 'email urgent à la personne assignée, au nom du créateur';

  perform set_config('request.jwt.claim.sub', '', true);
  k2 := public.create_voice_key();
  assert public.voice_key_user(k) is null and public.voice_key_user(k2) = a, 'remplacement de clé';
  perform public.disable_voice_key();
  assert public.voice_key_user(k2) is null and (select count(*) from public.voice_key_status()) = 0, 'clé désactivée';
  k := public.create_voice_key();
  update public.profiles set active = false where id = a;
  assert public.voice_key_user(k) is null, 'compte désactivé refusé';
  begin perform public.create_voice_key(); raise exception 'clé créée par un compte désactivé'; exception when raise_exception then assert sqlerrm = 'Non autorisé', sqlerrm; end;
  raise notice 'OK clé et tâche vocales';
end $$;
rollback;
