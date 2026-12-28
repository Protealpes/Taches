\set ON_ERROR_STOP on
\set QUIET on
-- a = assignée, b = attendue, c = créatrice/demandeuse, d = compte désactivé
insert into public.profiles (id, full_name, email, active) values
  ('00000000-0000-0000-0000-00000000000a','Anne A','a@x.fr',true), ('00000000-0000-0000-0000-00000000000b','Bob B','b@x.fr',true),
  ('00000000-0000-0000-0000-00000000000c','Chloé C','c@x.fr',true), ('00000000-0000-0000-0000-00000000000d','Dan D','d@x.fr',false);
create function pg_temp.id(l text) returns uuid language sql as $$ select ('00000000-0000-0000-0000-00000000000' || l)::uuid $$;
create function pg_temp.act(l text) returns void language sql as $$ select set_config('test.uid', pg_temp.id(l)::text, false) $$;
-- compare les emails créés depuis le dernier appel : « destinataire:type »
create temp table seen (id bigint);
create function pg_temp.expect(label text, want text) returns void language plpgsql as $$
declare got text;
begin
  select coalesce(string_agg(right(recipient_id::text, 1) || ':' || kind, ' ' order by recipient_id, id), '') into got
    from private.email_outbox where id not in (select id from seen);
  insert into seen select id from private.email_outbox where id not in (select id from seen);
  if got <> want then raise exception 'ÉCHEC % : attendu [%], obtenu [%]', label, want, got; end if;
  raise notice 'ok  %', label;
end $$;
create temp table v (u uuid, n uuid);
insert into v values (gen_random_uuid(), gen_random_uuid());

select pg_temp.act('c');
insert into public.tasks (id, title, urgent, assignee_id) select u, 'Urgente', true, pg_temp.id('a') from v;
select pg_temp.expect('urgente assignée : la personne assignée', 'a:assigned');
insert into public.tasks (title, urgent, assignee_id) values ('Pour moi', true, pg_temp.id('c'));
select pg_temp.expect('urgente que je m’assigne : aucun email', '');
insert into public.tasks (title, urgent, assignee_id) values ('Compte désactivé', true, pg_temp.id('d'));
select pg_temp.expect('compte désactivé : aucun email', '');

select pg_temp.act('a');
update public.tasks set status = 'en_attente', waiting_on_id = pg_temp.id('b') where id = (select u from v);
select pg_temp.expect('demande sur une urgente : la personne attendue, et le suivi de la créatrice', 'b:waiting c:status');
select pg_temp.act('b');
insert into public.task_comments (task_id, body) select u, 'Voici' from v;
select pg_temp.expect('réponse en commentaire : retour au demandeur', 'a:reply c:reply');
update public.tasks set status = 'en_cours' where id = (select u from v);
select pg_temp.expect('réponse par changement de statut', 'a:reply c:reply');
select pg_temp.act('a');
insert into public.task_comments (task_id, body) select u, 'Merci' from v;
select pg_temp.expect('commentaire simple', 'c:comment');
update public.tasks set position = 5 where id = (select u from v);
select pg_temp.expect('déplacement dans la colonne : aucun email', '');
update public.tasks set title = 'Urgente 2', description = 'x', due_date = current_date + 1 where id = (select u from v);
select pg_temp.expect('modification : un seul email', 'c:change');
update public.tasks set status = 'termine' where id = (select u from v);
select pg_temp.expect('urgente terminée : suivi de la créatrice', 'c:status');
select pg_temp.act('c');
update public.tasks set status = 'en_cours', assignee_id = pg_temp.id('b') where id = (select u from v);
select pg_temp.expect('réassignation', 'a:change b:assigned');
delete from public.tasks where id = (select u from v);
select pg_temp.expect('suppression d’une urgente', 'a:deleted b:deleted');

-- tâche normale : rien par défaut, puis selon les réglages
insert into public.tasks (id, title, assignee_id) select n, 'Normale', pg_temp.id('a') from v;
insert into public.task_comments (task_id, body) select n, 'Bonjour' from v;
update public.tasks set due_date = current_date + 3 where id = (select n from v);
select pg_temp.expect('normale, réglages par défaut : aucun email', '');
update public.profiles set notify_comment = true, notify_waiting = true;
insert into public.task_comments (task_id, body) select n, 'Re' from v;
select pg_temp.expect('normale, commentaires activés', 'a:comment');
update public.tasks set status = 'en_attente', waiting_on_id = pg_temp.id('b') where id = (select n from v);
select pg_temp.expect('normale, demande activée, changements désactivés', 'b:waiting');
update public.tasks set urgent = true where id = (select n from v);
select pg_temp.expect('devient urgente : toutes les personnes concernées', 'a:urgent b:urgent');

-- retard : une seule fois
update public.profiles set notify_comment = false, notify_waiting = false;
insert into seen select id from private.email_outbox;
set test.uid = '';
update public.tasks set due_date = current_date - 1 where id = (select n from v);
insert into seen select id from private.email_outbox;
select private.queue_overdue(); select private.queue_overdue();
select pg_temp.expect('retard sur une urgente : une fois par personne', 'a:overdue b:overdue');

-- comme un vrai utilisateur (RLS), et sans accès à la file
select pg_temp.act('c');
set role authenticated;
insert into public.tasks (title, urgent, assignee_id) values ('Via l’app', true, '00000000-0000-0000-0000-00000000000a');
do $$ begin perform 1 from private.email_outbox; raise exception 'ÉCHEC file lisible'; exception when insufficient_privilege then raise notice 'ok  file illisible par les utilisateurs'; end $$;
do $$ begin perform public.claim_emails('x'); raise exception 'ÉCHEC claim ouvert'; exception when insufficient_privilege then raise notice 'ok  envoi réservé au serveur'; end $$;
reset role;
select pg_temp.expect('création par un utilisateur normal', 'a:assigned');

-- file : réservation, échec puis reprise, mauvais secret
do $$
declare s text := (select decrypted_secret from vault.decrypted_secrets); n int; total int; i bigint;
begin
  select count(*) into total from private.email_outbox;
  begin perform public.claim_emails('faux'); raise exception 'ÉCHEC secret'; exception when insufficient_privilege then null; end;
  select count(*), min(id) into n, i from public.claim_emails(s, 1000);
  if n <> total then raise exception 'ÉCHEC réservation % / %', n, total; end if;
  if (select count(*) from public.claim_emails(s, 1000)) <> 0 then raise exception 'ÉCHEC double envoi'; end if;
  perform public.finish_email(s, i, 'panne');
  if (select status from private.email_outbox where id = i) <> 'pending' or (select next_attempt_at from private.email_outbox where id = i) <= now() then raise exception 'ÉCHEC reprise'; end if;
  perform public.finish_email(s, i, null);
  if (select status from private.email_outbox where id = i) <> 'sent' then raise exception 'ÉCHEC envoyé'; end if;
  if not exists (select 1 from net.calls) then raise exception 'ÉCHEC réveil'; end if;
  raise notice 'ok  file d’attente : secret, pas de doublon, reprise';
end $$;

-- corbeille et « infos demandées à »
update public.profiles set notify_comment = false, notify_waiting = false, notify_change = false, notify_reply = false;
insert into seen select id from private.email_outbox;
select pg_temp.act('c');
insert into public.tasks (id, title, urgent, assignee_id) select gen_random_uuid(), 'Corbeille', true, pg_temp.id('a');
select pg_temp.expect('corbeille : création', 'a:assigned');
update public.tasks set deleted_at = now(), deleted_by = pg_temp.id('c') where title = 'Corbeille';
select pg_temp.expect('mise à la corbeille d’une urgente', 'a:deleted');
update public.tasks set title = 'Corbeille 2' where title = 'Corbeille';
insert into public.task_comments (task_id, body) select id, 'x' from public.tasks where title = 'Corbeille 2';
select pg_temp.expect('modification et commentaire dans la corbeille : aucun email', '');
update public.tasks set deleted_at = null where title = 'Corbeille 2';
select pg_temp.expect('restauration : aucun email', '');
update public.tasks set deleted_at = now() where title = 'Corbeille 2';
insert into seen select id from private.email_outbox;
select set_config('app.purging_trash', 'on', false);
delete from public.tasks where title = 'Corbeille 2';
select set_config('app.purging_trash', '', false);
select pg_temp.expect('purge : aucun email', '');
insert into public.tasks (id, title, urgent, assignee_id) select gen_random_uuid(), 'Infos', true, pg_temp.id('c');
select pg_temp.act('a');
update public.tasks set status = 'besoin_infos', info_from_id = pg_temp.id('b') where title = 'Infos';
select pg_temp.expect('besoin d’infos demandé à une personne', 'b:waiting c:status');
select pg_temp.act('b');
insert into public.task_comments (task_id, body) select id, 'voilà' from public.tasks where title = 'Infos';
select pg_temp.expect('réponse de la personne sollicitée', 'a:reply c:reply');
update public.tasks set status = 'en_cours' where title = 'Infos';
select pg_temp.expect('réponse par changement de statut', 'a:reply c:reply');
select pg_temp.act('a');
update public.tasks set status = 'besoin_infos', info_from_company = 'Transporteur' where title = 'Infos';
select pg_temp.expect('infos demandées à une entreprise : pas de demande, suivi de la créatrice', 'c:status');

-- suivi de mes tâches (tâche normale)
update public.profiles set notify_comment = false, notify_waiting = false, notify_change = false, notify_reply = false, notify_assigned = false;
insert into seen select id from private.email_outbox;
select pg_temp.act('c');
insert into public.tasks (id, title, assignee_id) select gen_random_uuid(), 'Suivi', pg_temp.id('a');
select pg_temp.act('a');
update public.tasks set status = 'en_cours' where title = 'Suivi';
select pg_temp.expect('suivi désactivé par défaut : rien', '');
update public.profiles set notify_my_tasks = true where id = pg_temp.id('c');
update public.tasks set status = 'a_faire' where title = 'Suivi';
select pg_temp.expect('suivi activé : retour à faire', 'c:status');
update public.tasks set status = 'en_cours' where title = 'Suivi';
select pg_temp.expect('créatrice prévenue du passage en cours', 'c:status');
update public.tasks set due_date = current_date + 9 where title = 'Suivi';
select pg_temp.expect('échéance seule : pas de suivi', '');
update public.tasks set status = 'termine' where title = 'Suivi';
select pg_temp.expect('créatrice prévenue de la fin', 'c:status');
update public.profiles set notify_my_tasks = false where id = pg_temp.id('c');
update public.tasks set status = 'en_cours' where title = 'Suivi';
select pg_temp.expect('suivi désactivé : rien', '');
update public.profiles set notify_change = true where id = pg_temp.id('c');
update public.tasks set status = 'termine' where title = 'Suivi';
select pg_temp.expect('suivi désactivé mais fin signalée (activée par défaut)', 'c:status');
update public.profiles set notify_my_tasks_done = false where id = pg_temp.id('c');
update public.tasks set status = 'en_cours' where title = 'Suivi';
select pg_temp.expect('suivi et fin désactivés, changements activés', 'c:change');
update public.tasks set status = 'termine' where title = 'Suivi';
select pg_temp.expect('fin désactivée, changements activés', 'c:change');
update public.profiles set notify_change = false where id = pg_temp.id('c');
update public.tasks set status = 'en_cours' where title = 'Suivi';
update public.tasks set status = 'termine' where title = 'Suivi';
select pg_temp.expect('tout désactivé : rien', '');
update public.profiles set notify_my_tasks_done = true where id = pg_temp.id('c');
select pg_temp.act('c');
update public.tasks set status = 'en_cours' where title = 'Suivi';
select pg_temp.expect('la créatrice change elle-même le statut : rien pour elle', '');

-- demande d'infos à soi-même sur une urgente
select pg_temp.act('c');
insert into public.tasks (id, title, urgent, status) select gen_random_uuid(), 'Moi', true, 'en_cours';
update public.tasks set status = 'besoin_infos', info_from_id = pg_temp.id('c') where title = 'Moi';
select pg_temp.expect('infos demandées à soi-même : email quand même', 'c:waiting');

-- la question figure dans l'email
update public.profiles set notify_waiting = true where id = pg_temp.id('b');
select pg_temp.act('c');
update public.tasks set status = 'besoin_infos', info_from_id = pg_temp.id('b'), info_question = 'Quelle taille ?' where title = 'Suivi';
select pg_temp.expect('question posée à b', 'b:waiting');
do $$ begin
  if (select payload->>'question' from private.email_outbox order by id desc limit 1) is distinct from 'Quelle taille ?' then raise exception 'ÉCHEC question absente du payload'; end if;
  raise notice 'ok question dans le payload';
end $$;

-- contenu écrit : description jointe, réponse par changement de statut avec le dernier commentaire
update public.profiles set notify_reply = true, notify_my_tasks = true;
select pg_temp.act('c');
update public.tasks set description = 'Trois formats' where title = 'Suivi';
select pg_temp.act('b');
insert into public.task_comments (task_id, author_id, body) select id, pg_temp.id('b'), 'Taille A4' from public.tasks where title = 'Suivi';
insert into seen select id from private.email_outbox;
update public.tasks set status = 'en_cours' where title = 'Suivi';
do $$ begin
  if not exists (select 1 from private.email_outbox where kind = 'reply' and payload->>'comment' = 'Taille A4' and payload->>'description' = 'Trois formats' and id not in (select id from seen)) then
    raise exception 'ÉCHEC réponse sans commentaire ou description : %', (select jsonb_agg(payload) from private.email_outbox where id not in (select id from seen));
  end if;
  raise notice 'ok réponse par statut avec le dernier commentaire et la description';
end $$;

-- en attente d'une entreprise : la créatrice est prévenue avec le nom de l'entreprise
select pg_temp.act('a');
insert into seen select id from private.email_outbox;
update public.tasks set status = 'en_attente', waiting_on_company = 'Imprimerie Dupont' where title = 'Suivi';
do $$ begin
  if not exists (select 1 from private.email_outbox where id not in (select id from seen) and recipient_id = pg_temp.id('c') and kind = 'status' and payload->>'waiting_on' = 'Imprimerie Dupont') then
    raise exception 'ÉCHEC attente entreprise : %', (select jsonb_agg(jsonb_build_object('k', kind, 'w', payload->>'waiting_on')) from private.email_outbox where id not in (select id from seen));
  end if;
  raise notice 'ok attente entreprise';
end $$;

-- adresse de secours : seulement pour les urgentes, seulement lisible par soi
insert into public.notification_emails values (pg_temp.id('b'), 'b.perso@exemple.fr');
select pg_temp.act('c');
insert into public.tasks (id, title, urgent, assignee_id) select gen_random_uuid(), 'Secours', true, pg_temp.id('b');
insert into public.tasks (id, title, assignee_id) select gen_random_uuid(), 'Normale', pg_temp.id('b');
update public.profiles set notify_assigned = true where id = pg_temp.id('b');
insert into public.tasks (id, title, assignee_id) select gen_random_uuid(), 'Normale 2', pg_temp.id('b');
do $$
declare s text := (select decrypted_secret from vault.decrypted_secrets); r record; urg int := 0; norm int := 0;
begin
  for r in select * from public.claim_emails(s, 1000) loop
    if r.payload->>'title' = 'Secours' then
      if r.backup_email is distinct from 'b.perso@exemple.fr' then raise exception 'ÉCHEC secours absent'; end if; urg := urg + 1;
    elsif r.payload->>'title' like 'Normale%' then
      if r.backup_email is not null then raise exception 'ÉCHEC secours sur une tâche normale'; end if; norm := norm + 1;
    end if;
  end loop;
  if urg <> 1 or norm <> 1 then raise exception 'ÉCHEC secours : % urgentes, % normales', urg, norm; end if;
  raise notice 'ok adresse de secours seulement pour les urgentes';
end $$;
set role authenticated;
select pg_temp.act('c');
do $$ begin
  if exists (select 1 from public.notification_emails) then raise exception 'ÉCHEC adresse de secours visible par les autres'; end if;
  raise notice 'ok adresse de secours privée';
end $$;
select pg_temp.act('b');
do $$ begin
  if (select count(*) from public.notification_emails) <> 1 then raise exception 'ÉCHEC adresse de secours invisible pour soi'; end if;
  begin insert into public.notification_emails values (pg_temp.id('b'), 'pas-un-email'); raise exception 'ÉCHEC format'; exception when check_violation or unique_violation then null; end;
  raise notice 'ok adresse de secours lisible par soi';
end $$;
reset role;
