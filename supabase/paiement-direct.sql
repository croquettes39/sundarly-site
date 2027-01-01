-- Paiement direct entre voyageur et hôte (janvier 2027) : Stripe (lien de paiement de l'hôte), PayPal, Payoneer, espèces
create table if not exists public.moyens_paiement (
  hote_id uuid primary key references auth.users(id) on delete cascade,
  stripe_lien text check (stripe_lien ~ '^https://buy\.stripe\.com/[A-Za-z0-9_]{6,120}$' and stripe_lien !~ '/test_'),
  paypal text check (paypal ~ '^https://paypal\.me/[A-Za-z0-9]{1,40}$' or paypal ~ '^[^@\s<>"'']{1,80}@[^@\s<>"'']{1,120}\.[A-Za-z]{2,20}$'),
  payoneer text check (payoneer ~ '^[^@\s<>"'']{1,80}@[^@\s<>"'']{1,120}\.[A-Za-z]{2,20}$'),
  especes boolean not null default false,
  modifie_le timestamptz not null default now()
);
alter table public.moyens_paiement enable row level security;
revoke all on public.moyens_paiement from anon, authenticated;
grant select, insert, update on public.moyens_paiement to authenticated;
create policy "moyens : lecture" on public.moyens_paiement for select to authenticated using (hote_id = auth.uid());
create policy "moyens : ajout" on public.moyens_paiement for insert to authenticated with check (hote_id = auth.uid());
create policy "moyens : modification" on public.moyens_paiement for update to authenticated using (hote_id = auth.uid()) with check (hote_id = auth.uid());

alter table public.reservations add column if not exists mode text not null default 'plateforme' check (mode in ('plateforme','direct'));
alter table public.reservations add column if not exists moyen text check (moyen in ('stripe','paypal','payoneer','especes'));
alter table public.reservations add column if not exists reponse_limite timestamptz;
alter table public.reservations add column if not exists paye_direct_le timestamptz;
alter table public.reservations drop constraint reservations_statut_check;
alter table public.reservations add constraint reservations_statut_check check (statut in ('en_attente','confirmee','annulee','terminee','demande'));

create or replace function public.moyens_hote(p_hote uuid) returns text[] language sql stable security definer set search_path to 'public' as $$
  select coalesce((select array_remove(array[case when stripe_lien is not null then 'stripe' end, case when paypal is not null then 'paypal' end,
    case when payoneer is not null then 'payoneer' end, case when especes then 'especes' end], null) from moyens_paiement where hote_id = p_hote), '{}');
$$;
revoke all on function public.moyens_hote(uuid) from public, anon, authenticated;

-- Ce que voit le visiteur : seulement le nom des moyens acceptés, jamais les comptes
create or replace function public.moyens_annonce(p_annonce uuid) returns text[] language sql stable security definer set search_path to 'public' as $$
  select public.moyens_hote(a.hote_id) from annonces a where a.id = p_annonce and a.statut = 'en_ligne';
$$;
revoke all on function public.moyens_annonce(uuid) from public;
grant execute on function public.moyens_annonce(uuid) to anon, authenticated;

create or replace function public.email_direct(p_dest uuid, p_sujet text, p_titre text, p_texte text, p_bouton text) returns void
language plpgsql security definer set search_path to 'public' as $$
declare m text; f text := 'font:16px/24px Arial,sans-serif;color:#1F1A1D';
begin
  select email into m from auth.users where id = p_dest;
  if m is null then return; end if;
  insert into emails_a_envoyer (campagne, destinataire, sujet, html) values ('reservation-directe', m, p_sujet,
    '<div style="background:#FBF5F7;padding:24px 12px"><div style="max-width:560px;margin:0 auto;background:#fff;border-radius:16px;padding:28px">'
    || '<p style="font:bold 22px Arial,sans-serif;color:#D81B60;margin:0 0 18px">sundarly</p><p style="font:bold 20px/28px Arial,sans-serif;color:#1F1A1D;margin:0 0 12px">'
    || replace(replace(replace(p_titre,'&','&amp;'),'<','&lt;'),'>','&gt;') || '</p><p style="' || f || ';margin:0 0 20px">'
    || replace(replace(replace(replace(p_texte,'&','&amp;'),'<','&lt;'),'>','&gt;'), E'\n', '<br>')
    || '</p><p style="margin:0 0 20px"><a href="https://www.sundarly.com/reservations" style="display:inline-block;background:#D81B60;color:#fff;text-decoration:none;font:bold 16px Arial,sans-serif;padding:14px 24px;border-radius:999px">'
    || p_bouton || '</a></p><p style="font:13px/19px Arial,sans-serif;color:#6B6268;margin:0">Une question ? info@sundarly.com</p></div></div>');
end $$;
revoke all on function public.email_direct(uuid,text,text,text,text) from public, anon, authenticated;

create or replace function public.creer_demande(p_annonce uuid, p_arrivee date, p_depart date, p_voyageurs integer, p_animal boolean, p_moyen text)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare d json; moi uuid := auth.uid(); h uuid; id_res uuid;
begin
  if moi is null then raise exception 'Connectez-vous pour réserver'; end if;
  if not public.site_ouvert() and not public.est_admin() then raise exception 'Les réservations ne sont pas encore ouvertes'; end if;
  perform pg_advisory_xact_lock(hashtext(moi::text));
  d := public.devis_sejour(p_annonce, p_arrivee, p_depart, p_voyageurs, p_animal);
  h := (d->>'hote_id')::uuid;
  if h is null then raise exception 'Ce logement n''est pas disponible'; end if;
  if h = moi then raise exception 'Vous ne pouvez pas réserver votre propre logement'; end if;
  if p_moyen is null or not (p_moyen = any (public.moyens_hote(h))) then raise exception 'Ce moyen de paiement n''est plus accepté. Rechargez la page.'; end if;
  if exists (select 1 from reservations where voyageur_id = moi and annonce_id = p_annonce and statut = 'demande' and arrivee < p_depart and depart > p_arrivee) then
    raise exception 'Vous avez déjà envoyé une demande pour ces dates'; end if;
  if (select count(*) from reservations where voyageur_id = moi and statut = 'demande') >= 5 then raise exception 'Vous avez déjà 5 demandes en attente'; end if;
  insert into reservations (annonce_id, voyageur_id, hote_id, arrivee, depart, voyageurs, animaux, devise, total, reduction_libelle,
    nuits, montant_nuits, reduction, frais_menage, frais_animaux, commission_taux, commission, montant_hote, statut, mode, moyen, reponse_limite)
  values (p_annonce, moi, h, p_arrivee, p_depart, p_voyageurs, coalesce(p_animal, false), d->>'devise', (d->>'total')::numeric, d->>'reduction_libelle',
    (d->>'nuits')::int, (d->>'montant_nuits')::numeric, (d->>'reduction')::numeric, (d->>'frais_menage')::numeric, (d->>'frais_animaux')::numeric,
    0, 0, (d->>'total')::numeric, 'demande', 'direct', p_moyen, now() + interval '48 hours') returning id into id_res;
  perform public.email_direct(h, 'Nouvelle demande de séjour', 'Vous avez une nouvelle demande',
    (d->>'titre') || E'\nDu ' || to_char(p_arrivee,'DD/MM/YYYY') || ' au ' || to_char(p_depart,'DD/MM/YYYY') || ', ' || p_voyageurs || ' voyageur(s)'
    || E'\nTotal : ' || (d->>'total') || ' ' || (d->>'devise') || E'\n\nRépondez dans les 48 heures : sans réponse, la demande est annulée.', 'Répondre à la demande');
  return id_res;
end $$;

create or replace function public.repondre_demande(p_reservation uuid, p_accepter boolean) returns void
language plpgsql security definer set search_path to 'public' as $$
declare r reservations; t text;
begin
  select * into r from reservations where id = p_reservation;
  if r.id is null or r.hote_id is distinct from auth.uid() then raise exception 'Réservation introuvable'; end if;
  select titre into t from annonces where id = r.annonce_id for update;
  select * into r from reservations where id = p_reservation for update;
  if r.statut <> 'demande' or r.reponse_limite < now() then raise exception 'Cette demande n''attend plus de réponse'; end if;
  if not coalesce(p_accepter, false) then
    update reservations set statut = 'annulee', motif_annulation = 'Demande refusée par le propriétaire' where id = r.id;
    perform public.email_direct(r.voyageur_id, 'Votre demande de séjour', 'Le propriétaire ne peut pas vous accueillir', t || E'\nRien n''a été payé. D''autres logements vous attendent sur Sundarly.', 'Voir mes réservations');
    return;
  end if;
  if r.arrivee < current_date then raise exception 'La date d''arrivée est passée'; end if;
  if exists (select 1 from reservations x where x.annonce_id = r.annonce_id and x.id <> r.id and x.arrivee < r.depart and x.depart > r.arrivee
      and (x.statut in ('confirmee','terminee') or (x.statut = 'en_attente' and x.cree_le > now() - interval '30 minutes')))
    or exists (select 1 from dates_bloquees b where b.annonce_id = r.annonce_id and b.debut < r.depart and b.fin > r.arrivee) then
    raise exception 'Ces dates ne sont plus disponibles'; end if;
  if not (r.moyen = any (public.moyens_hote(r.hote_id))) then raise exception 'Le moyen de paiement choisi par le voyageur n''est plus actif dans votre espace'; end if;
  update reservations set statut = 'confirmee', contrat_limite = now() + interval '48 hours' where id = r.id;
  perform public.email_direct(r.voyageur_id, 'Votre demande est acceptée', 'Bonne nouvelle, le propriétaire accepte !',
    t || E'\nDu ' || to_char(r.arrivee,'DD/MM/YYYY') || ' au ' || to_char(r.depart,'DD/MM/YYYY') || E'\n\nDernière étape : signez le contrat de séjour dans les 48 heures. Vous verrez ensuite comment payer le propriétaire.', 'Signer le contrat');
end $$;

create or replace function public.annuler_direct(p_reservation uuid) returns void
language plpgsql security definer set search_path to 'public' as $$
declare r reservations; moi uuid := auth.uid(); t text;
begin
  select * into r from reservations where id = p_reservation for update;
  if r.id is null or moi is null or moi not in (r.hote_id, r.voyageur_id) then raise exception 'Réservation introuvable'; end if;
  if r.mode <> 'direct' or r.statut not in ('demande','confirmee') or r.arrivee < current_date then raise exception 'Cette réservation ne peut plus être annulée ici'; end if;
  update reservations set statut = 'annulee', motif_annulation = case when moi = r.hote_id then 'Annulée par le propriétaire' else 'Annulée par le voyageur' end where id = r.id;
  select titre into t from annonces where id = r.annonce_id;
  perform public.email_direct(case when moi = r.hote_id then r.voyageur_id else r.hote_id end, 'Réservation annulée', 'Une réservation est annulée',
    t || E'\nDu ' || to_char(r.arrivee,'DD/MM/YYYY') || ' au ' || to_char(r.depart,'DD/MM/YYYY') || E'\n\nSi une somme a déjà été payée, le remboursement se règle directement entre le voyageur et le propriétaire, selon les conditions d''annulation.', 'Voir mes réservations');
end $$;

create or replace function public.marquer_paye_direct(p_reservation uuid) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  update reservations set paye_direct_le = now() where id = p_reservation and hote_id = auth.uid() and mode = 'direct'
    and statut in ('confirmee','terminee') and contrat_accepte_le is not null and paye_direct_le is null;
  if not found then raise exception 'Réservation introuvable'; end if;
end $$;
revoke all on function public.creer_demande(uuid,date,date,integer,boolean,text), public.repondre_demande(uuid,boolean), public.annuler_direct(uuid), public.marquer_paye_direct(uuid) from public, anon;
grant execute on function public.creer_demande(uuid,date,date,integer,boolean,text), public.repondre_demande(uuid,boolean), public.annuler_direct(uuid), public.marquer_paye_direct(uuid) to authenticated;

create or replace function public.contrat_direct_signe() returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if new.mode = 'direct' and new.contrat_accepte_le is not null and old.contrat_accepte_le is null then
    perform public.email_direct(new.hote_id, 'Séjour confirmé', 'Le voyageur a signé le contrat',
      'Séjour du ' || to_char(new.arrivee,'DD/MM/YYYY') || ' au ' || to_char(new.depart,'DD/MM/YYYY') || E'.\n\nVous voyez maintenant ses coordonnées dans vos réservations. Il vous paie directement.', 'Voir la réservation');
  end if;
  return new;
end $$;
revoke all on function public.contrat_direct_signe() from public, anon, authenticated;
create trigger contrat_direct_signe after update on public.reservations for each row execute function public.contrat_direct_signe();

-- Mes réservations : coordonnées et compte de paiement visibles seulement après la signature du contrat
create or replace function public.mes_reservations() returns json language sql stable security definer set search_path to 'public' as $$
  select json_agg(json_build_object('id', r.id, 'role', case when r.voyageur_id = auth.uid() then 'voyageur' else 'hote' end,
    'titre', a.titre, 'ville', a.ville, 'photo', a.photos[1], 'arrivee', r.arrivee, 'depart', r.depart, 'voyageurs', r.voyageurs,
    'total', r.total, 'montant_hote', r.montant_hote, 'devise', r.devise, 'statut', r.statut, 'paye_le', r.paye_le,
    'contrat_accepte_le', r.contrat_accepte_le, 'contrat_limite', r.contrat_limite, 'motif', r.motif_annulation,
    'autre', public.prenom_public(p.id), 'mode', r.mode, 'moyen', r.moyen, 'reponse_limite', r.reponse_limite, 'paye_direct_le', r.paye_direct_le,
    'contact', case when r.mode = 'direct' and r.statut = 'confirmee' and r.contrat_accepte_le is not null then
      json_build_object('telephone', p.telephone, 'email', (select email from auth.users u where u.id = p.id)) end,
    'compte', case when r.mode = 'direct' and r.statut = 'confirmee' and r.contrat_accepte_le is not null and r.voyageur_id = auth.uid() then
      (select case r.moyen when 'stripe' then m.stripe_lien when 'paypal' then m.paypal when 'payoneer' then m.payoneer end from moyens_paiement m where m.hote_id = r.hote_id) end
    ) order by r.arrivee desc)
  from reservations r join annonces a on a.id = r.annonce_id
  left join profils p on p.id = case when r.voyageur_id = auth.uid() then r.hote_id else r.voyageur_id end
  where auth.uid() in (r.voyageur_id, r.hote_id) and (r.paye_le is not null or r.mode = 'direct');
$$;

create or replace function public.annuler_contrats_expires() returns integer language plpgsql security definer set search_path to 'public' as $$
declare n integer; n2 integer;
begin
  update reservations set statut = 'annulee', motif_annulation = 'Contrat non signé dans les 5 minutes suivant le paiement — remboursement intégral'
   where statut = 'confirmee' and paye_le is not null and contrat_accepte_le is null and contrat_limite < now();
  get diagnostics n = row_count;
  update reservations set statut = 'annulee', motif_annulation = case when statut = 'demande' then 'Demande restée sans réponse' else 'Contrat non signé à temps' end
   where mode = 'direct' and ((statut = 'demande' and (reponse_limite < now() or arrivee < current_date)) or (statut = 'confirmee' and contrat_accepte_le is null and contrat_limite < now()));
  get diagnostics n2 = row_count;
  return n + n2;
end $$;

-- Petites adaptations des fonctions existantes
do $do$
declare x record; d text; n text;
begin
  for x in select * from (values
    ('accepter_contrat', 'r.paye_le is null then', 'r.paye_le is null and r.mode <> ''direct'' then'),
    ('contrat_reservation', '''statut'', r.statut, ''paye_le'', r.paye_le,', '''mode'', r.mode, ''moyen'', r.moyen, ''statut'', r.statut, ''paye_le'', r.paye_le,'),
    ('admin_versements', 'where r.statut in (''confirmee'',''terminee'') and', 'where r.mode = ''plateforme'' and r.statut in (''confirmee'',''terminee'') and'),
    ('admin_contrats', 'where r.paye_le is not null);', 'where r.paye_le is not null or r.mode = ''direct'');'),
    ('admin_contrats', '''paye_le'', r.paye_le,', '''mode'', r.mode, ''paye_le'', r.paye_le,'),
    ('admin_annuler_reservation', '(''en_attente'', ''confirmee'')', '(''en_attente'', ''confirmee'', ''demande'')')) v(f, a, b)
  loop
    select pg_get_functiondef(p.oid) into d from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = x.f;
    n := replace(d, x.a, x.b);
    if n = d then raise exception 'non trouvé : %', x.f; end if;
    execute n;
  end loop;
end $do$;
