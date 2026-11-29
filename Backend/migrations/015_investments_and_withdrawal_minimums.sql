-- Investment plans are approved through the existing payment-review process.
-- Daily income is derived server-side from the approved activation timestamp.
begin;

create table if not exists public.withdrawal_minimums (
  country text primary key,
  minimum_minor bigint not null check (minimum_minor > 0 and minimum_minor <= 1000000000000),
  version integer not null default 1 check (version > 0),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id)
);
insert into public.withdrawal_minimums(country,minimum_minor) values
  ('Rwanda',20000),('Uganda',100000),('Burundi',100000),('Kenya',100000),('South Africa',10000),('International',1000)
on conflict(country) do nothing;
alter table public.withdrawal_minimums enable row level security;

create table if not exists public.investment_positions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id),
  country text not null,
  currency text not null,
  principal_minor bigint not null check (principal_minor > 0 and principal_minor <= 1000000000000),
  daily_rate_basis_points integer not null default 800 check (daily_rate_basis_points between 1 and 10000),
  term_days integer not null default 30 check (term_days between 1 and 365),
  activated_at timestamptz not null default now(),
  source text not null check (source in ('payment','welcome_bonus','reinvestment')),
  parent_id uuid references public.investment_positions(id),
  payment_request_id uuid unique references public.robot_activation_requests(id),
  status text not null default 'active' check (status in ('active','matured','closed')),
  created_at timestamptz not null default now()
);
create index if not exists investment_positions_member on public.investment_positions(user_id,country,activated_at desc);
alter table public.investment_positions enable row level security;
revoke all on public.investment_positions,public.withdrawal_minimums from public,anon,authenticated,service_role;
grant select on public.investment_positions,public.withdrawal_minimums to service_role;

create or replace function public.investment_position_summary(p_actor uuid)
returns table(id uuid,country text,currency text,principal_minor bigint,daily_income_minor bigint,earned_minor bigint,days_completed integer,term_days integer,activated_at timestamptz,matured_at timestamptz,status text,source text)
language sql security definer set search_path='' as $$
  select p.id,p.country,p.currency,p.principal_minor,
    (p.principal_minor*p.daily_rate_basis_points/10000)::bigint,
    (p.principal_minor*p.daily_rate_basis_points/10000 * least(p.term_days,greatest(0,floor(extract(epoch from (now()-p.activated_at))/86400)::integer)))::bigint,
    least(p.term_days,greatest(0,floor(extract(epoch from (now()-p.activated_at))/86400)::integer)),
    p.term_days,p.activated_at,p.activated_at+make_interval(days=>p.term_days),case when now()>=p.activated_at+make_interval(days=>p.term_days) then 'matured' else p.status end,p.source
  from public.investment_positions p where p.user_id=p_actor order by p.activated_at desc;
$$;
revoke all on function public.investment_position_summary(uuid) from public,anon,authenticated;
grant execute on function public.investment_position_summary(uuid) to service_role;
commit;
