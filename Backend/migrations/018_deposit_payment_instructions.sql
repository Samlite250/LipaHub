begin;

drop function if exists public.save_deposit_instructions(text,jsonb,integer,uuid);
drop table if exists public.deposit_instructions;

create or replace function public.submit_deposit_request(p_actor uuid, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  config public.robot_payment_instructions;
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
  select * into config from public.robot_payment_instructions where country = region for share;
  if config.country is null or config.version <> (p_payload->>'instructionVersion')::integer then raise exception 'Payment instructions changed' using errcode = '40001'; end if;
  select item into selected_method from jsonb_array_elements(config.methods) item
    where item->>'id' = p_payload->>'methodId' and item->>'enabled' = 'true';
  if selected_method is null or coalesce(selected_method->>'recipient','') = '' or coalesce(selected_method->>'instructions','') = '' then raise exception 'Payment option unavailable' using errcode = '40001'; end if;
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

revoke all on function public.submit_deposit_request(uuid,jsonb) from public, anon, authenticated;
grant execute on function public.submit_deposit_request(uuid,jsonb) to service_role;

create or replace function public.backend_schema_revision()
returns integer language sql stable set search_path = '' as $$ select 11 $$;
revoke all on function public.backend_schema_revision() from public,anon,authenticated;
grant execute on function public.backend_schema_revision() to service_role;

commit;
