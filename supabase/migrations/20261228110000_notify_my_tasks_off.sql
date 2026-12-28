-- « Suivi de mes tâches » désactivé par défaut (demande de Teddy, 2026-12-28), et coupé pour tous les profils existants.
-- Chacun peut le réactiver dans « Mon compte ». Les tâches urgentes restent toujours notifiées.
alter table public.profiles alter column notify_my_tasks set default false;
update public.profiles set notify_my_tasks = false where notify_my_tasks;
