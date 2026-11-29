begin;

create table if not exists public.investment_settings (
  id boolean primary key default true check (id),
  daily_rate_basis_points integer not null default 800 check (daily_rate_basis_points between 1 and 10000),
  term_days integer not null default 30 check (term_days between 1 and 365),
  version integer not null default 1 check (version > 0),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id)
);
insert into public.investment_settings(id) values(true) on conflict(id) do nothing;
alter table public.investment_settings enable row level security;
revoke all on public.investment_settings from public,anon,authenticated;
grant select on public.investment_settings to service_role;
grant select on public.investment_positions to service_role;
alter table public.investment_positions alter column daily_rate_basis_points set default 800;

create or replace function public.manage_investment_settings(p_actor uuid,p_daily_rate_basis_points integer,p_term_days integer,p_expected_version integer)
returns table(daily_rate_basis_points integer,term_days integer,version integer,updated_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare current public.investment_settings;
begin
  if not exists(select 1 from auth.users where id=p_actor and raw_app_meta_data->>'role'='admin' and (banned_until is null or banned_until<now())) then raise insufficient_privilege; end if;
  if p_daily_rate_basis_points is null or p_daily_rate_basis_points not between 1 and 10000 or p_term_days is null or p_term_days not between 1 and 365 or p_expected_version is null or p_expected_version<1 then raise exception 'Invalid investment settings' using errcode='22023'; end if;
  select * into current from public.investment_settings where id=true for update;
  if not found then raise exception 'Investment settings unavailable' using errcode='P0002'; end if;
  if current.version<>p_expected_version then raise exception 'Investment settings changed' using errcode='40001'; end if;
  update public.investment_settings set daily_rate_basis_points=p_daily_rate_basis_points,term_days=p_term_days,version=version+1,updated_at=now(),updated_by=p_actor where id=true;
  current.daily_rate_basis_points := p_daily_rate_basis_points;
  current.term_days := p_term_days;
  current.version := current.version + 1;
  current.updated_at := now();
  return query select current.daily_rate_basis_points,current.term_days,current.version,current.updated_at;
end $$;
revoke all on function public.manage_investment_settings(uuid,integer,integer,integer) from public,anon,authenticated;
grant execute on function public.manage_investment_settings(uuid,integer,integer,integer) to service_role;

create or replace function public.review_robot_activation_request(p_id uuid,p_status text,p_note text,p_actor uuid,p_expected_version integer)
returns void language plpgsql security definer set search_path = '' as $$
declare receipt public.robot_activation_requests; wallet public.system_balance_accounts; bonus_amount bigint; principal_amount bigint; currency_code text; daily_rate integer := 800; plan_term integer := 30;
begin
  if not exists(select 1 from auth.users where id=p_actor and raw_app_meta_data->>'role'='admin' and (banned_until is null or banned_until<now())) then raise insufficient_privilege; end if;
  if p_status is null or p_status not in ('under_review','rejected','verified') or p_note is null or char_length(trim(p_note))>1000 or (p_status in ('verified','rejected') and char_length(trim(p_note))<3) or p_expected_version is null or p_expected_version<1 then raise exception 'Invalid review' using errcode='22023'; end if;
  select * into receipt from public.robot_activation_requests where id=p_id for update;
  if not found then raise exception 'Request not found' using errcode='P0002'; end if;
  if receipt.status=p_status and receipt.reviewed_by=p_actor and receipt.review_note=trim(p_note) and receipt.review_version=p_expected_version+1 then return; end if;
  if receipt.review_version<>p_expected_version or receipt.status not in ('pending_review','under_review') then raise exception 'Request already reviewed or changed' using errcode='40001'; end if;
  bonus_amount := 0;
  if p_status='verified' then
    if not exists(select 1 from auth.users where id=receipt.user_id and (banned_until is null or banned_until<now())) then raise insufficient_privilege; end if;
    if not exists(select 1 from public.robot_payment_proofs where request_id=p_id) then raise exception 'Payment proof required' using errcode='22023'; end if;
    currency_code := case receipt.country when 'Burundi' then 'BIF' when 'Uganda' then 'UGX' when 'Kenya' then 'KES' when 'South Africa' then 'ZAR' else 'USD' end;
    if receipt.purpose='account_activation' then
      if receipt.quote->>'currency' is distinct from 'RWF' or coalesce(receipt.quote->>'valueMinor','') !~ '^[1-9][0-9]{0,11}$' or (receipt.quote->>'bonusMinor')::bigint is distinct from 0::bigint then raise exception 'Invalid account activation quote' using errcode='22023'; end if;
      perform 1 from public.rwanda_account_activations where user_id=receipt.user_id and activated_at is null for update;
      if not found then raise exception 'Account already activated or not eligible' using errcode='40001'; end if;
      update public.rwanda_account_activations set activated_at=now(),approved_request_id=p_id where user_id=receipt.user_id;
      update auth.users set raw_app_meta_data=coalesce(raw_app_meta_data,'{}'::jsonb)||'{"activation_required":false}'::jsonb where id=receipt.user_id;
    else
      if receipt.quote->>'currency' is distinct from currency_code or coalesce(receipt.quote->>'bonusMinor','') !~ '^[0-9]{1,13}$' then raise exception 'Invalid saved plan bonus' using errcode='22023'; end if;
      bonus_amount := (receipt.quote->>'bonusMinor')::bigint;
      principal_amount := case when coalesce(receipt.quote->>'valueMinor','') ~ '^[1-9][0-9]{0,11}$' then (receipt.quote->>'valueMinor')::bigint when coalesce(receipt.quote->>'value','') ~ '^[0-9]+(\.[0-9]+)?$' then round((receipt.quote->>'value')::numeric)::bigint else 0 end;
      if principal_amount < 1 then raise exception 'Invalid saved plan value' using errcode='22023'; end if;
      if bonus_amount not between 1 and 1000000000000 then raise exception 'Invalid saved plan bonus' using errcode='22023'; end if;
      select daily_rate_basis_points,term_days into daily_rate,plan_term from public.investment_settings where id=true;
      if not found then daily_rate:=800; plan_term:=30; end if;
      perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_id::text,0));
      insert into public.system_balance_clearing(currency) values(currency_code) on conflict do nothing;
      perform 1 from public.system_balance_clearing where currency=currency_code for update;
      insert into public.system_balance_accounts(user_id,country,currency) values(receipt.user_id,receipt.country,currency_code) on conflict do nothing;
      select * into wallet from public.system_balance_accounts where user_id=receipt.user_id and country=receipt.country for update;
      if wallet.bonus_minor+bonus_amount>1000000000000 then raise exception 'Bonus balance limit exceeded' using errcode='22023'; end if;
      insert into public.system_balance_adjustments(user_id,country,currency,available_before,available_after,bonus_before,bonus_after,clearing_delta,reason,actor_id,request_id,expected_version)
        values(receipt.user_id,receipt.country,currency_code,wallet.available_minor,wallet.available_minor,wallet.bonus_minor,wallet.bonus_minor+bonus_amount,-bonus_amount,'Robot activation bonus: '||receipt.plan_id||' ('||p_id::text||')',p_actor,p_id,wallet.version);
      update public.system_balance_clearing set balance_minor=balance_minor-bonus_amount where currency=currency_code;
      update public.system_balance_accounts set bonus_minor=bonus_minor+bonus_amount,version=version+1,updated_at=now() where user_id=receipt.user_id and country=receipt.country;
      insert into public.investment_positions(user_id,country,currency,principal_minor,daily_rate_basis_points,term_days,activated_at,source,payment_request_id)
        values(receipt.user_id,receipt.country,currency_code,principal_amount,daily_rate,plan_term,now(),'payment',p_id)
        on conflict(payment_request_id) do nothing;
    end if;
  end if;
  update public.robot_activation_requests set status=p_status,review_note=trim(p_note),reviewed_by=p_actor,reviewed_at=now(),review_version=review_version+1,bonus_credited_minor=bonus_amount where id=p_id;
  insert into public.robot_payment_audit(actor_id,action,target_id) values(p_actor,case p_status when 'verified' then case receipt.purpose when 'account_activation' then 'account_activation_approved' else 'payment_approved_bonus_credited' end else 'proof_'||p_status end,p_id::text);
end $$;
revoke all on function public.review_robot_activation_request(uuid,text,text,uuid,integer) from public,anon,authenticated;
grant execute on function public.review_robot_activation_request(uuid,text,text,uuid,integer) to service_role;

commit;
