begin;

create table if not exists public.deposit_instructions (
  country text primary key check (char_length(country) between 2 and 100),
  version integer not null default 0 check (version >= 0),
  methods jsonb not null check (jsonb_typeof(methods) = 'array'),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id)
);

create table if not exists public.deposit_requests (
  id uuid primary key,
  user_id uuid not null references auth.users(id),
  country text not null check (char_length(country) between 2 and 100),
  currency text not null check (currency in ('RWF','BIF','UGX','KES','ZAR','USD')),
  amount_minor bigint not null check (amount_minor between 1 and 1000000000000),
  payment_method jsonb not null check (jsonb_typeof(payment_method) = 'object'),
  instruction_version integer not null check (instruction_version > 0),
  full_name text not null check (char_length(full_name) between 2 and 120),
  phone text not null check (phone ~ '^\+[1-9][0-9]{6,14}$'),
  transaction_reference text not null default '' check (char_length(transaction_reference) <= 100),
  status text not null default 'pending_review' check (status in ('pending_review','under_review','rejected','verified')),
  review_version integer not null default 1 check (review_version > 0),
  review_note text not null default '' check (char_length(review_note) <= 1000),
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  credited_minor bigint not null default 0 check (credited_minor between 0 and 1000000000000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (currency = case country when 'Rwanda' then 'RWF' when 'Burundi' then 'BIF' when 'Uganda' then 'UGX' when 'Kenya' then 'KES' when 'South Africa' then 'ZAR' else 'USD' end),
  check ((reviewed_at is null) = (reviewed_by is null)),
  check ((status = 'verified') = (credited_minor > 0))
);

create table if not exists public.deposit_proofs (
  id uuid primary key,
  request_id uuid not null references public.deposit_requests(id) on delete cascade,
  object_path text not null unique,
  original_name text not null check (char_length(original_name) between 1 and 180),
  mime_type text not null check (mime_type in ('image/png','image/jpeg')),
  size_bytes integer not null check (size_bytes between 1 and 5242880),
  created_at timestamptz not null default now()
);

create table if not exists public.deposit_audit (
  id uuid primary key default gen_random_uuid(),
  request_id uuid references public.deposit_requests(id) on delete cascade,
  actor_id uuid not null references auth.users(id),
  action text not null check (char_length(action) between 1 and 80),
  from_status text not null default '',
  to_status text not null default '',
  note text not null default '' check (char_length(note) <= 1000),
  created_at timestamptz not null default now()
);

create index if not exists deposit_requests_owner_date on public.deposit_requests(user_id, created_at desc);
create index if not exists deposit_requests_status_date on public.deposit_requests(status, created_at desc);
create index if not exists deposit_proofs_request on public.deposit_proofs(request_id, created_at);
create index if not exists deposit_audit_request on public.deposit_audit(request_id, created_at);

alter table public.deposit_instructions enable row level security;
alter table public.deposit_requests enable row level security;
alter table public.deposit_proofs enable row level security;
alter table public.deposit_audit enable row level security;

revoke all on public.deposit_instructions, public.deposit_requests, public.deposit_proofs, public.deposit_audit from public, anon, authenticated, service_role;
grant select on public.deposit_instructions, public.deposit_requests, public.deposit_proofs, public.deposit_audit to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('deposit-proofs','deposit-proofs',false,5242880,array['image/png','image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = 5242880, allowed_mime_types = array['image/png','image/jpeg'];

create policy deposit_proof_storage_read_guard on storage.objects as restrictive for select to authenticated using (bucket_id <> 'deposit-proofs');
create policy deposit_proof_storage_anon_guard on storage.objects as restrictive for select to anon using (bucket_id <> 'deposit-proofs');
create policy deposit_proof_storage_insert_guard on storage.objects as restrictive for insert to anon, authenticated with check (bucket_id <> 'deposit-proofs');
create policy deposit_proof_storage_update_guard on storage.objects as restrictive for update to anon, authenticated using (bucket_id <> 'deposit-proofs') with check (bucket_id <> 'deposit-proofs');
create policy deposit_proof_storage_delete_guard on storage.objects as restrictive for delete to anon, authenticated using (bucket_id <> 'deposit-proofs');

create or replace function public.save_deposit_instructions(p_country text, p_methods jsonb, p_expected_version integer, p_actor uuid)
returns setof public.deposit_instructions language plpgsql security definer set search_path = '' as $$
declare current_version integer;
begin
  if not exists(select 1 from auth.users where id = p_actor and raw_app_meta_data->>'role' = 'admin' and (banned_until is null or banned_until < now())) then raise insufficient_privilege; end if;
  if p_country is null or btrim(p_country) <> p_country or char_length(p_country) not between 2 and 100 or p_methods is null or jsonb_typeof(p_methods) <> 'array' or jsonb_array_length(p_methods) < 1 or jsonb_array_length(p_methods) > 5 or p_expected_version is null or p_expected_version < 0 then raise exception 'Invalid deposit instructions' using errcode = '22023'; end if;
  if exists (select 1 from jsonb_array_elements(p_methods) method where jsonb_typeof(method) <> 'object' or coalesce(method->>'id','') = '' or char_length(method->>'id') > 80 or coalesce(method->>'name','') = '' or char_length(method->>'name') > 80 or jsonb_typeof(method->'enabled') <> 'boolean') then raise exception 'Invalid deposit method' using errcode = '22023'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('deposit-instructions-' || p_country, 0));
  select version into current_version from public.deposit_instructions where country = p_country for update;
  if coalesce(current_version,0) <> p_expected_version then raise exception 'Deposit instruction version conflict' using errcode = '40001'; end if;
  insert into public.deposit_instructions(country,version,methods,updated_by) values(p_country,p_expected_version + 1,p_methods,p_actor)
    on conflict(country) do update set version = excluded.version, methods = excluded.methods, updated_at = now(), updated_by = excluded.updated_by;
  insert into public.deposit_audit(actor_id,action,to_status) values(p_actor,'instructions_saved',p_country);
  return query select * from public.deposit_instructions where country = p_country;
end $$;

create or replace function public.submit_deposit_request(p_actor uuid, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  config public.deposit_instructions;
  selected_method jsonb;
  proof jsonb;
  existing public.deposit_requests;
  new_id uuid;
  region text;
  currency_code text;
  amount bigint;
begin
  if p_actor is null or p_payload is null or jsonb_typeof(p_payload) <> 'object' then raise exception 'Invalid deposit request' using errcode = '22023'; end if;
  if not exists(select 1 from auth.users u where u.id = p_actor and (u.banned_until is null or u.banned_until < now())
      and not exists(select 1 from public.rwanda_account_activations a where a.user_id = u.id and a.activated_at is null)) then raise insufficient_privilege; end if;
  if coalesce(p_payload->>'id','') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then raise exception 'Invalid deposit ID' using errcode = '22023'; end if;
  new_id := (p_payload->>'id')::uuid;
  region := p_payload->>'country';
  if region is null or btrim(region) <> region or char_length(region) not between 2 and 100 then raise exception 'Select a supported wallet country' using errcode = '22023'; end if;
  currency_code := case region when 'Rwanda' then 'RWF' when 'Burundi' then 'BIF' when 'Uganda' then 'UGX' when 'Kenya' then 'KES' when 'South Africa' then 'ZAR' else 'USD' end;
  if coalesce(p_payload->>'amountMinor','') !~ '^[1-9][0-9]{0,12}$' then raise exception 'Enter a valid deposit amount' using errcode = '22023'; end if;
  amount := (p_payload->>'amountMinor')::bigint;
  if amount > 1000000000000 then raise exception 'Enter a valid deposit amount' using errcode = '22023'; end if;
  if coalesce(p_payload->>'fullName','') <> btrim(coalesce(p_payload->>'fullName','')) or char_length(coalesce(p_payload->>'fullName','')) not between 2 and 120
      or coalesce(p_payload->>'phone','') !~ '^\+[1-9][0-9]{6,14}$' or char_length(coalesce(p_payload->>'transactionReference','')) > 100
      or coalesce(p_payload->>'instructionVersion','') !~ '^[1-9][0-9]{0,8}$' then raise exception 'Invalid deposit details' using errcode = '22023'; end if;
  if p_payload->'files' is null or jsonb_typeof(p_payload->'files') <> 'array' or jsonb_array_length(p_payload->'files') not between 1 and 3 then raise check_violation; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new_id::text, 0));
  select * into existing from public.deposit_requests where id = new_id;
  if found then
    if existing.user_id <> p_actor or existing.country <> region or existing.amount_minor <> amount
        or existing.instruction_version <> (p_payload->>'instructionVersion')::integer
        or existing.full_name <> p_payload->>'fullName' or existing.phone <> p_payload->>'phone'
        or existing.transaction_reference <> coalesce(p_payload->>'transactionReference','')
        or existing.payment_method->>'id' <> p_payload->>'methodId' then raise exception 'Request ID reused' using errcode = '23505'; end if;
    return to_jsonb(existing);
  end if;
  select * into config from public.deposit_instructions where country = region for share;
  if config.country is null or config.version <> (p_payload->>'instructionVersion')::integer then raise exception 'Deposit instructions changed' using errcode = '40001'; end if;
  select item into selected_method from jsonb_array_elements(config.methods) item
    where item->>'id' = p_payload->>'methodId' and item->>'enabled' = 'true';
  if selected_method is null or coalesce(selected_method->>'recipient','') = '' or coalesce(selected_method->>'instructions','') = '' then raise exception 'Deposit option unavailable' using errcode = '40001'; end if;
  insert into public.deposit_requests(id,user_id,country,currency,amount_minor,payment_method,instruction_version,full_name,phone,transaction_reference)
    values(new_id,p_actor,region,currency_code,amount,selected_method,(p_payload->>'instructionVersion')::integer,p_payload->>'fullName',p_payload->>'phone',coalesce(p_payload->>'transactionReference',''));
  for proof in select * from jsonb_array_elements(p_payload->'files') loop
    if coalesce(proof->>'object_path','') not like p_actor::text || '/' || new_id::text || '/%'
        or coalesce(proof->>'original_name','') = '' or char_length(proof->>'original_name') > 180
        or coalesce(proof->>'mime_type','') not in ('image/png','image/jpeg')
        or coalesce(proof->>'size_bytes','') !~ '^[1-9][0-9]{0,6}$' or (proof->>'size_bytes')::integer > 5242880 then raise check_violation; end if;
    insert into public.deposit_proofs(id,request_id,object_path,original_name,mime_type,size_bytes)
      values((proof->>'id')::uuid,new_id,proof->>'object_path',proof->>'original_name',proof->>'mime_type',(proof->>'size_bytes')::integer);
  end loop;
  insert into public.deposit_audit(request_id,actor_id,action,to_status) values(new_id,p_actor,'deposit_submitted','pending_review');
  select * into existing from public.deposit_requests where id = new_id;
  return to_jsonb(existing);
end $$;

create or replace function public.review_deposit_request(p_id uuid, p_status text, p_note text, p_actor uuid, p_expected_version integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  request_row public.deposit_requests;
  wallet public.system_balance_accounts;
  previous_status text;
begin
  if p_id is null or p_status is null or p_note is null or p_actor is null or p_expected_version is null or p_expected_version < 1 then raise exception 'Invalid deposit review' using errcode = '22023'; end if;
  if p_status not in ('under_review','rejected','verified') or char_length(btrim(p_note)) > 1000 or (p_status in ('rejected','verified') and char_length(btrim(p_note)) < 3) then raise exception 'Invalid deposit review' using errcode = '22023'; end if;
  if not exists(select 1 from auth.users where id = p_actor and raw_app_meta_data->>'role' = 'admin' and (banned_until is null or banned_until < now())) then raise insufficient_privilege; end if;
  select * into request_row from public.deposit_requests where id = p_id for update;
  if not found then raise exception 'Deposit not found' using errcode = 'P0002'; end if;
  if request_row.status = p_status and request_row.reviewed_by = p_actor and request_row.review_note = btrim(p_note) and request_row.review_version = p_expected_version + 1 then return to_jsonb(request_row); end if;
  if request_row.review_version <> p_expected_version or request_row.status not in ('pending_review','under_review') then raise exception 'Deposit already reviewed or changed' using errcode = '40001'; end if;
  previous_status := request_row.status;
  if p_status = 'verified' then
    if not exists(select 1 from auth.users where id = request_row.user_id and (banned_until is null or banned_until < now())) then raise insufficient_privilege; end if;
    if not exists(select 1 from public.deposit_proofs where request_id = p_id) then raise exception 'Deposit proof required' using errcode = '22023'; end if;
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_id::text, 0));
    insert into public.system_balance_clearing(currency) values(request_row.currency) on conflict do nothing;
    perform 1 from public.system_balance_clearing where currency = request_row.currency for update;
    insert into public.system_balance_accounts(user_id,country,currency) values(request_row.user_id,request_row.country,request_row.currency) on conflict do nothing;
    select * into wallet from public.system_balance_accounts where user_id = request_row.user_id and country = request_row.country for update;
    if wallet.currency <> request_row.currency or wallet.available_minor + request_row.amount_minor > 1000000000000 then raise exception 'Deposit balance limit exceeded' using errcode = '22023'; end if;
    insert into public.system_balance_adjustments(user_id,country,currency,available_before,available_after,bonus_before,bonus_after,clearing_delta,reason,actor_id,request_id,expected_version)
      values(request_row.user_id,request_row.country,request_row.currency,wallet.available_minor,wallet.available_minor + request_row.amount_minor,wallet.bonus_minor,wallet.bonus_minor,-request_row.amount_minor,'Deposit credited: ' || p_id::text,p_actor,p_id,wallet.version);
    update public.system_balance_clearing set balance_minor = balance_minor - request_row.amount_minor where currency = request_row.currency;
    update public.system_balance_accounts set available_minor = available_minor + request_row.amount_minor, version = version + 1, updated_at = now() where user_id = request_row.user_id and country = request_row.country;
  end if;
  update public.deposit_requests set status = p_status, review_note = btrim(p_note), reviewed_by = p_actor, reviewed_at = now(), review_version = review_version + 1,
    credited_minor = case when p_status = 'verified' then amount_minor else 0 end, updated_at = now()
    where id = p_id returning * into request_row;
  insert into public.deposit_audit(request_id,actor_id,action,from_status,to_status,note)
    values(p_id,p_actor,case p_status when 'verified' then 'deposit_credited' else 'deposit_' || p_status end,previous_status,p_status,btrim(p_note));
  insert into public.system_admin_audit(actor_id,action,target_id,outcome) values(p_actor,'deposits.' || p_status,p_id::text,'succeeded');
  return to_jsonb(request_row);
end $$;

revoke all on function public.save_deposit_instructions(text,jsonb,integer,uuid) from public, anon, authenticated;
revoke all on function public.submit_deposit_request(uuid,jsonb) from public, anon, authenticated;
revoke all on function public.review_deposit_request(uuid,text,text,uuid,integer) from public, anon, authenticated;
grant execute on function public.save_deposit_instructions(text,jsonb,integer,uuid) to service_role;
grant execute on function public.submit_deposit_request(uuid,jsonb) to service_role;
grant execute on function public.review_deposit_request(uuid,text,text,uuid,integer) to service_role;

create or replace function public.backend_schema_revision()
returns integer language sql stable set search_path = '' as $$ select 10 $$;
revoke all on function public.backend_schema_revision() from public,anon,authenticated;
grant execute on function public.backend_schema_revision() to service_role;

commit;
