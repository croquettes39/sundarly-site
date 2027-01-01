-- 1er janvier 2027 : plus de commission (gratuit jusqu'au 31 mars 2027, puis abonnement)
create or replace function public.commission_pour(p_hote uuid) returns numeric
language sql stable security definer set search_path to 'public'
as $function$ select 0::numeric; $function$;
