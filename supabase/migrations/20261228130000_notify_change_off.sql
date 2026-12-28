-- Option « Le statut ou l'échéance change » retirée de « Mon compte » (demande de Teddy, 2026-12-28) : coupée pour tous.
-- Les tâches urgentes restent toujours notifiées.
update public.profiles set notify_change = false where notify_change;
