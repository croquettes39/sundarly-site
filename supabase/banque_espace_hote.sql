-- 29 nov. 2026 — Compte bancaire depuis l'Espace hôte
-- Pourquoi : le RIB ne pouvait être saisi qu'à la publication d'une annonce. Les hôtes qui avaient
-- choisi « plus tard » n'avaient aucun endroit pour l'ajouter. L'Espace hôte affiche maintenant une
-- case « Compte bancaire » ; cette fonction lui dit seulement si un RIB existe déjà (sans le montrer).
create or replace function public.banque_renseignee()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists(select 1 from coordonnees_bancaires where hote_id = auth.uid());
$$;
revoke all on function public.banque_renseignee() from public, anon;
grant execute on function public.banque_renseignee() to authenticated;
