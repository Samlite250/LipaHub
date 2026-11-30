import { before, after, beforeEach, afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { createHash } from 'node:crypto'

// Actual PostgreSQL execution with minimal Supabase Auth/Storage schema fixtures.
// This does not replace testing Auth, PostgREST or Storage against Supabase itself.
const db = new PGlite()
const admin = '11111111-1111-4111-8111-111111111111'
const member = '22222222-2222-4222-8222-222222222222'
const other = '33333333-3333-4333-8333-333333333333'
const banned = '44444444-4444-4444-8444-444444444444'
const ticket = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const reply = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const requestId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'

before(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create schema storage;
    grant usage on schema public,auth,storage to anon,authenticated,service_role;
    create table auth.users(id uuid primary key, raw_app_meta_data jsonb default '{}', banned_until timestamptz, raw_user_meta_data jsonb default '{}', created_at timestamptz not null default now());
    create function auth.jwt() returns jsonb language sql stable as $$
      select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb
    $$;
    create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt()->>'sub')::uuid $$;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text);
    alter table storage.objects enable row level security;
    grant all on storage.objects to anon,authenticated,service_role;
    create policy unrelated_storage_policy on storage.objects for all to anon,authenticated using(true) with check(true);
    insert into auth.users(id,raw_app_meta_data,banned_until,raw_user_meta_data) values
      ('${admin}','{"role":"admin"}',null,'{}'),('${member}','{}',null,'{"username":"Referrer","country":"Kenya"}'),
      ('${other}','{}',null,'{"username":"Legacy invitee","country":"Uganda","invitation_reference":"Referrer"}'),
      ('${banned}','{"role":"admin"}','2099-01-01','{}');
  `)
  const directory = new URL('../migrations/', import.meta.url)
  for (const name of (await readdir(directory)).filter(name => name.endsWith('.sql')).sort()) {
    try { await db.exec(await readFile(new URL(name, directory), 'utf8')) }
    catch (error) { throw new Error(`Migration ${name} failed: ${error.message}`, { cause: error }) }
  }
  await db.query(`insert into public.robot_payment_instructions(country,version,methods,updated_by)
    values('Burundi',1,$1::jsonb,$2)`, [JSON.stringify([{ id: 'test-method', enabled: true }]), admin])
  for (const [id, owner] of [[ticket, member], [reply, other]]) {
    await db.query(`insert into public.robot_activation_requests(id,user_id,country,plan_id,full_name,phone,instruction_version,payment_method,quote)
      values($1,$2,'Burundi','robot-01','Test Member','+25779000000',1,'{}','{}')`, [id, owner])
    await db.query(`insert into public.robot_payment_proofs(id,request_id,object_path,original_name,mime_type,size_bytes)
      values($1,$1,$2,'proof.png','image/png',100)`, [id, `${owner}/${id}/proof.png`])
    await db.query(`insert into storage.objects(bucket_id,name) values('robot-payment-proofs',$1)`, [`${owner}/${id}/proof.png`])
  }
}, { timeout: 60000 })
beforeEach(() => db.exec('begin'))
afterEach(() => db.exec('rollback'))
after(() => db.close())

async function role(name, user = member, claims = {}) {
  assert.ok(['postgres', 'service_role', 'authenticated', 'anon'].includes(name))
  await db.exec(`set local role ${name}`)
  await db.query(`select set_config('request.jwt.claims',$1,true)`, [JSON.stringify({ sub: user, app_metadata: claims })])
}
async function rejected(sql, values, code) {
  await db.exec('savepoint rejected_operation')
  let failure
  try { await db.query(sql, values) } catch (error) { failure = error }
  await db.exec('rollback to savepoint rejected_operation; release savepoint rejected_operation')
  assert.equal(failure?.code, code, failure?.message || 'Operation unexpectedly succeeded')
}

test('username invitations resolve case-insensitively and reject duplicate or suspended accounts', async () => {
  await db.query(`update auth.users set raw_user_meta_data = '{"username":"Cynthia","display_name":"New display name"}' where id=$1`, [member])
  let found = await db.query(`select * from public.resolve_invitation_username('cYnThIa')`)
  assert.deepEqual(found.rows, [{id: member, username: 'Cynthia'}])
  await db.query(`update auth.users set raw_user_meta_data = '{"username":"cynthia"}' where id=$1`, [other])
  assert.equal((await db.query(`select * from public.resolve_invitation_username('Cynthia')`)).rows.length, 0)
  await db.query(`update auth.users set raw_user_meta_data = '{}' where id=$1`, [other])
  await db.query(`update auth.users set banned_until = '2099-01-01' where id=$1`, [member])
  assert.equal((await db.query(`select * from public.resolve_invitation_username('Cynthia')`)).rows.length, 0)
})

test('browser roles cannot call the service-only username lookup', async () => {
  await role('anon')
  await rejected(`select * from public.resolve_invitation_username('Cynthia')`, [], '42501')
  await rejected(`select * from public.resolve_invitation_code('abcdefgh')`, [], '42501')
  await role('authenticated')
  await rejected(`select * from public.resolve_invitation_username('Cynthia')`, [], '42501')
  await rejected(`select * from public.resolve_invitation_code('abcdefgh')`, [], '42501')
})

test('short username hashes match the browser algorithm and reject duplicate or suspended inviters', async () => {
  const code = createHash('sha256').update('cynthia').digest('base64url').slice(0, 8)
  await db.query(`update auth.users set raw_user_meta_data = '{"username":"Cynthia"}' where id=$1`, [member])
  await role('service_role')
  assert.deepEqual((await db.query(`select * from public.resolve_invitation_code($1)`, [code])).rows, [{id: member, username: 'Cynthia'}])
  await role('postgres')
  await db.query(`update auth.users set raw_user_meta_data = '{"username":"cYnThIa"}' where id=$1`, [other])
  assert.equal((await db.query(`select * from public.resolve_invitation_code($1)`, [code])).rows.length, 0)
  await db.query(`update auth.users set raw_user_meta_data = '{}' where id=$1`, [other])
  await db.query(`update auth.users set banned_until = '2099-01-01' where id=$1`, [member])
  assert.equal((await db.query(`select * from public.resolve_invitation_code($1)`, [code])).rows.length, 0)
})

test('signup captures referral levels and counts only approved country-specific activation', async () => {
  const direct = '55555555-5555-4555-8555-555555555555'
  const rwanda = '66666666-6666-4666-8666-666666666666'
  const third = '77777777-7777-4777-8777-777777777777'
  const self = '88888888-8888-4888-8888-888888888888'
  const pendingRwanda = '99999999-9999-4999-8999-999999999999'
  const robotRequest = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
  const rwandaRequest = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
  const pendingRequest = 'ffffffff-ffff-4fff-8fff-ffffffffffff'
  const pendingRwandaRequest = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaab'
  assert.deepEqual((await db.query(`select member_id,inviter_id from public.member_referrals where member_id=$1`, [other])).rows, [{ member_id: other, inviter_id: member }])
  await db.query(`update auth.users set raw_user_meta_data=$1::jsonb where id=$2`, [JSON.stringify({ username: 'Referrer', country: 'Kenya' }), member])
  await db.query(`insert into public.robot_payment_instructions(country,version,methods,updated_by)
    values ('Kenya',1,'[]',$1),('Rwanda',1,'[]',$1)`, [admin])
  await db.query(`insert into auth.users(id,raw_user_meta_data) values
    ($1,$2::jsonb),($3,$4::jsonb),($5,$6::jsonb),($7,$8::jsonb),($9,$10::jsonb)`, [
    direct, JSON.stringify({ username: 'Direct', display_name: 'Direct Member', country: 'Kenya', invitation_reference: 'Referrer' }),
    rwanda, JSON.stringify({ username: 'RwandaMember', display_name: 'Rwanda Member', country: 'Rwanda', invitation_reference: 'Direct' }),
    third, JSON.stringify({ username: 'Third', display_name: 'Third Member', country: 'Burundi', invitation_reference: 'RwandaMember' }),
    self, JSON.stringify({ username: 'Self', country: 'Kenya', invitation_reference: 'Self' }),
    pendingRwanda, JSON.stringify({ username: 'RwandaPending', display_name: 'Rwanda Pending', country: 'Rwanda', invitation_reference: 'Referrer' }),
  ])
  await db.query(`insert into public.robot_activation_requests(id,user_id,country,plan_id,purpose,status,full_name,phone,instruction_version,payment_method,quote)
    values($1,$2,'Kenya','robot-01','robot_activation','verified','Direct Member','+254700000000',1,'{}','{"currency":"KES","bonusMinor":"0"}'),
      ($3,$4,'Rwanda','account-activation','account_activation','verified','Rwanda Member','+250700000000',1,'{}','{"currency":"RWF","bonusMinor":"0"}'),
      ($5,$6,'Burundi','robot-01','robot_activation','pending_review','Third Member','+257700000000',1,'{}','{"currency":"BIF","bonusMinor":"0"}'),
      ($7,$8,'Rwanda','account-activation','account_activation','pending_review','Rwanda Pending','+250700000001',1,'{}','{"currency":"RWF","bonusMinor":"0"}')`,
    [robotRequest, direct, rwandaRequest, rwanda, pendingRequest, third, pendingRwandaRequest, pendingRwanda])
  await db.query(`update public.rwanda_account_activations set activated_at=now(),approved_request_id=$1 where user_id=$2`, [rwandaRequest, rwanda])
  await db.query(`update auth.users set raw_user_meta_data=jsonb_set(raw_user_meta_data,'{country}','"Kenya"') where id=$1`, [rwanda])
  const selfRows = await db.query(`select * from public.member_referrals where member_id=$1`, [self])
  assert.equal(selfRows.rows.length, 0)
  await role('service_role')
  const tree = await db.query(`select member_id,name,country,level,active from public.get_member_referrals($1)`, [member])
  assert.deepEqual(tree.rows.map(row => ({ id: row.member_id, name: row.name, country: row.country, level: row.level, active: row.active })), [
    { id: direct, name: 'Direct Member', country: 'Kenya', level: 1, active: true },
    { id: pendingRwanda, name: 'Rwanda Pending', country: 'Rwanda', level: 1, active: false },
    { id: other, name: 'Legacy invitee', country: 'Uganda', level: 1, active: false },
    { id: rwanda, name: 'Rwanda Member', country: 'Rwanda', level: 2, active: true },
    { id: third, name: 'Third Member', country: 'Burundi', level: 3, active: false },
  ])
})

test('all migrations apply and every application table enables RLS', async () => {
  const { rows } = await db.query(`select relname,relrowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relkind='r'`)
  assert.equal(rows.length, 23)
  assert.ok(rows.every(row => row.relrowsecurity), JSON.stringify(rows))
  const bucket = (await db.query(`select * from storage.buckets where id='robot-payment-proofs'`)).rows[0]
  assert.equal(bucket.public, false)
  assert.equal(Number(bucket.file_size_limit), 5242880)
  const depositBucket = (await db.query(`select * from storage.buckets where id='deposit-proofs'`)).rows[0]
  assert.equal(depositBucket.public, false)
  assert.equal(Number(depositBucket.file_size_limit), 5242880)
  assert.equal((await db.query(`select has_table_privilege('anon','public.member_referrals','select') allowed`)).rows[0].allowed, false)
  assert.equal((await db.query(`select has_table_privilege('authenticated','public.member_referrals','select') allowed`)).rows[0].allowed, false)
  assert.equal((await db.query(`select has_table_privilege('service_role','public.member_referrals','select') allowed`)).rows[0].allowed, true)
  await role('service_role')
  assert.equal((await db.query('select public.backend_schema_revision() revision')).rows[0].revision, 10)
})

test('browser roles cannot execute server-only RPCs or edit balance/support tables', async () => {
  const functions = (await db.query(`select p.oid::regprocedure::text signature from pg_proc p join pg_namespace n on p.pronamespace=n.oid
    where n.nspname='public' and p.prosecdef and p.proname not in ('is_active_member','is_platform_admin')`)).rows
  for (const { signature } of functions) {
    for (const name of ['anon', 'authenticated']) {
      assert.equal((await db.query(`select has_function_privilege($1,$2,'EXECUTE') allowed`, [name, signature])).rows[0].allowed, false, `${name}: ${signature}`)
    }
  }
  await role('authenticated')
  await rejected(`select public.create_support_ticket($1,$2,'Test subject','A private support message')`, [member, requestId], '42501')
  await rejected(`select * from public.system_balance_accounts`, [], '42501')
  await rejected(`select * from public.support_tickets`, [], '42501')
  await rejected(`select * from public.robot_payment_instructions`, [], '42501')
})

test('proof RLS isolates owners and ignores a stale administrator claim', async () => {
  await role('authenticated', member, { role: 'admin' })
  const rows = (await db.query(`select user_id from public.robot_activation_requests`)).rows
  assert.deepEqual(rows.map(row => row.user_id), [member])
  assert.equal((await db.query(`select * from public.robot_payment_proofs`)).rows.length, 1)
  assert.equal((await db.query(`select * from storage.objects where bucket_id='robot-payment-proofs'`)).rows.length, 1)
  await rejected(`insert into storage.objects(bucket_id,name) values('robot-payment-proofs','forged.png')`, [], '42501')
  await role('authenticated', admin, {})
  assert.equal((await db.query(`select * from public.robot_activation_requests`)).rows.length, 2)
})

test('suspended users cannot bypass the API to read private proof data', async () => {
  await role('authenticated', banned, { role: 'admin' })
  assert.equal((await db.query(`select * from public.robot_activation_requests`)).rows.length, 0)
  assert.equal((await db.query(`select * from storage.objects where bucket_id='robot-payment-proofs'`)).rows.length, 0)
  await role('anon')
  assert.equal((await db.query(`select * from storage.objects where bucket_id='robot-payment-proofs'`)).rows.length, 0)
})

test('support RPCs enforce ownership, idempotency, versions and closed tickets', async () => {
  await role('service_role')
  const create = `select public.create_support_ticket($1,$2,'A support question','A private support message') item`
  const first = (await db.query(create, [member, requestId])).rows[0].item
  assert.deepEqual((await db.query(create, [member, requestId])).rows[0].item, first)
  await rejected(`select public.reply_support_ticket($1,$2,$3,'Not my ticket',1)`, [other, requestId, reply], '42501')
  const respond = `select public.reply_support_ticket($1,$2,$3,'More details',1) item`
  assert.equal((await db.query(respond, [member, requestId, reply])).rows[0].item.version, 2)
  assert.equal((await db.query(respond, [member, requestId, reply])).rows[0].item.version, 2)
  await rejected(`select public.reply_support_ticket($1,$2,$3,'Conflicting retry',1)`, [member, requestId, reply], '23505')
  await db.query(`select public.set_support_ticket_status($1,$2,'closed',2)`, [admin, requestId])
  await rejected(`select public.reply_support_ticket($1,$2,$3,'Late reply',3)`, [member, requestId, ticket], '22023')
  assert.equal((await db.query(`select * from public.support_messages where ticket_id=$1`, [requestId])).rows.length, 2)
})

test('balance adjustments are idempotent, reject stale writes and conserve the clearing ledger', async () => {
  await role('service_role')
  const adjust = `select public.adjust_system_balance($1,$2,'Rwanda',$3,5,'Verified correction',0,$4) item`
  const parameters = [admin, member, 100, requestId]
  const first = (await db.query(adjust, parameters)).rows[0].item
  assert.equal(Number(first.available_minor), 100)
  assert.equal((await db.query(adjust, parameters)).rows[0].item.version, 1)
  await rejected(adjust, [admin, member, 101, requestId], '23505')
  await rejected(adjust, [admin, member, 101, reply], '40001')
  await rejected(adjust, [member, member, 100, ticket], '42501')
  await role('postgres')
  const count = (await db.query(`select count(*)::integer count from public.system_balance_adjustments where user_id=$1`, [member])).rows[0].count
  assert.equal(count, 1)
  const total = (await db.query(`select (select sum(available_minor+bonus_minor) from public.system_balance_accounts where currency='RWF') +
    (select balance_minor from public.system_balance_clearing where currency='RWF') total`)).rows[0].total
  assert.equal(Number(total), 0)
})

test('worldwide country constraints and USD fallback survive the complete migration chain', async () => {
  await role('service_role')
  const value = (await db.query(`select public.adjust_system_balance($1,$2,'Japan',100,0,'Verified correction',0,$3) item`, [admin, member, requestId])).rows[0].item
  assert.equal(value.country, 'Japan')
  assert.equal(value.currency, 'USD')
  await rejected(`select public.adjust_system_balance($1,$2,'Unknown',100,0,'Verified correction',0,$3)`, [admin, member, ticket], '22023')
})

const withdrawalFunding = '99999999-9999-4999-8999-999999999990'
const withdrawalA = '99999999-9999-4999-8999-999999999991'
const withdrawalB = '99999999-9999-4999-8999-999999999992'
function withdrawalPayload(id, amountMinor = 40000, patch = {}) {
  return { id, country: 'Rwanda', channel: 'main', amountMinor, destination: { method: 'mobile_money', account: '+250788000000', holder: 'Test Member' }, ...patch }
}
async function fundRwanda(amount = 100000) {
  await db.query(`select public.adjust_system_balance($1,$2,'Rwanda',$3,0,'Withdrawal test funding credit',0,$4)`, [admin, member, amount, withdrawalFunding])
}
async function memberWallet() {
  return (await db.query(`select * from public.system_balance_accounts where user_id=$1 and country='Rwanda'`, [member])).rows[0]
}

test('withdrawal requests hold funds idempotently and member cancellation refunds atomically', async () => {
  await role('service_role')
  await fundRwanda()
  const request = `select public.request_withdrawal($1,$2::jsonb) item`
  const payload = withdrawalPayload(withdrawalA)
  const saved = (await db.query(request, [member, JSON.stringify(payload)])).rows[0].item
  assert.equal(saved.status, 'requested'); assert.equal(Number(saved.amount_minor), 40000); assert.equal(saved.currency, 'RWF')
  assert.equal(Number((await memberWallet()).available_minor), 60000)
  assert.equal((await db.query(request, [member, JSON.stringify(payload)])).rows[0].item.id, withdrawalA)
  await rejected(request, [member, JSON.stringify(withdrawalPayload(withdrawalA, 50000))], '23505')
  await rejected(`select public.request_withdrawal($1,$2::jsonb)`, [other, JSON.stringify(withdrawalPayload(withdrawalB, 1000000000001))], '22023')
  await rejected(`select public.cancel_withdrawal($1,$2,'Not mine',1)`, [other, withdrawalA], '42501')
  await rejected(`select public.cancel_withdrawal($1,$2,'Stale',2)`, [member, withdrawalA], '40001')
  const cancelled = (await db.query(`select public.cancel_withdrawal($1,$2,'Changed my mind',1) item`, [member, withdrawalA])).rows[0].item
  assert.equal(cancelled.status, 'cancelled'); assert.equal(cancelled.version, 2)
  assert.equal((await db.query(`select public.cancel_withdrawal($1,$2,'Changed my mind',1) item`, [member, withdrawalA])).rows[0].item.version, 2)
  await rejected(`select public.cancel_withdrawal($1,$2,'Again',2)`, [member, withdrawalA], '40001')
  assert.equal(Number((await memberWallet()).available_minor), 100000)
  await role('postgres')
  assert.equal(Number((await db.query(`select balance_minor from public.system_balance_clearing where currency='RWF'`)).rows[0].balance_minor), -100000)
  assert.equal((await db.query(`select * from public.system_balance_adjustments where user_id=$1 and country='Rwanda'`, [member])).rows.length, 3)
  const total = (await db.query(`select (select sum(available_minor+bonus_minor) from public.system_balance_accounts where currency='RWF') +
    (select balance_minor from public.system_balance_clearing where currency='RWF') total`)).rows[0].total
  assert.equal(Number(total), 0)
})

test('withdrawal review enforces transitions, authorization and payout reconciliation', async () => {
  await role('service_role')
  await fundRwanda()
  await db.query(`select public.request_withdrawal($1,$2::jsonb)`, [member, JSON.stringify(withdrawalPayload(withdrawalA, 25000))])
  await rejected(`select public.review_withdrawal($1,'paid','Paying out',$2,1)`, [withdrawalA, admin], '40001')
  await rejected(`select public.review_withdrawal($1,'under_review','Checking',$2,1)`, [withdrawalA, member], '42501')
  await rejected(`select public.review_withdrawal($1,'under_review','Checking',$2,1)`, [withdrawalA, banned], '42501')
  await db.query(`select public.review_withdrawal($1,'under_review','Checking',$2,1)`, [withdrawalA, admin])
  assert.equal(Number((await memberWallet()).available_minor), 75000)
  await rejected(`select public.review_withdrawal($1,'paid','Paying out',$2,2)`, [withdrawalA, admin], '40001')
  await db.query(`select public.review_withdrawal($1,'approved','Payout approved',$2,2)`, [withdrawalA, admin])
  await rejected(`select public.review_withdrawal($1,'under_review','Back again',$2,3)`, [withdrawalA, admin], '40001')
  const refunded = (await db.query(`select public.review_withdrawal($1,'rejected','Payout failed',$2,3) item`, [withdrawalA, admin])).rows[0].item
  assert.equal(refunded.status, 'rejected'); assert.equal(refunded.version, 4)
  assert.equal(Number((await memberWallet()).available_minor), 100000)
  await rejected(`select public.review_withdrawal($1,'approved','Try again',$2,4)`, [withdrawalA, admin], '40001')

  await db.query(`select public.request_withdrawal($1,$2::jsonb)`, [member, JSON.stringify(withdrawalPayload(withdrawalB, 30000))])
  await rejected(`select public.review_withdrawal($1,'approved','Skip review',$2,1)`, [withdrawalB, admin], '40001')
  await db.query(`select public.review_withdrawal($1,'under_review','Checking',$2,1)`, [withdrawalB, admin])
  await db.query(`select public.review_withdrawal($1,'approved','Payout approved',$2,2)`, [withdrawalB, admin])
  const paid = (await db.query(`select public.review_withdrawal($1,'paid','Sent by operator',$2,3) item`, [withdrawalB, admin])).rows[0].item
  assert.equal(paid.status, 'paid'); assert.equal(paid.version, 4); assert.ok(paid.paid_at)
  assert.equal((await db.query(`select public.review_withdrawal($1,'paid','Sent by operator',$2,3) item`, [withdrawalB, admin])).rows[0].item.version, 4)
  await rejected(`select public.review_withdrawal($1,'rejected','Reverse payout',$2,4)`, [withdrawalB, admin], '40001')
  assert.equal(Number((await memberWallet()).available_minor), 70000)
  await role('postgres')
  assert.equal(Number((await db.query(`select balance_minor from public.system_balance_clearing where currency='RWF'`)).rows[0].balance_minor), -70000)
  assert.equal((await db.query(`select * from public.withdrawal_transitions where request_id=$1 order by created_at`, [withdrawalB])).rows.length, 4)
  const total = (await db.query(`select (select sum(available_minor+bonus_minor) from public.system_balance_accounts where currency='RWF') +
    (select balance_minor from public.system_balance_clearing where currency='RWF') total`)).rows[0].total
  assert.equal(Number(total), 0)
})

test('withdrawals reject unconfigured channels, invalid payouts, insufficient funds and browser access', async () => {
  await rejected(`select public.request_withdrawal($1,$2::jsonb)`, [banned, JSON.stringify(withdrawalPayload(withdrawalA))], '42501')
  await role('service_role')
  await rejected(`select public.request_withdrawal($1,$2::jsonb)`, [member, JSON.stringify(withdrawalPayload(withdrawalA))], '22023')
  await fundRwanda()
  await rejected(`select public.request_withdrawal($1,$2::jsonb)`, [member, JSON.stringify(withdrawalPayload(withdrawalA, 40000, { channel: 'youtube' }))], '22023')
  await rejected(`select public.request_withdrawal($1,$2::jsonb)`, [member, JSON.stringify(withdrawalPayload(withdrawalA, 40000, { destination: { method: 'cheque', account: '+250788000000' } }))], '22023')
  await rejected(`select public.request_withdrawal($1,$2::jsonb)`, [member, JSON.stringify(withdrawalPayload(withdrawalA, 40000, { destination: { method: 'bank', account: 'x' } }))], '22023')
  await rejected(`select public.request_withdrawal($1,$2::jsonb)`, [member, JSON.stringify(withdrawalPayload(withdrawalA, 1000000000001))], '22023')
  await rejected(`select public.request_withdrawal($1,$2::jsonb)`, [member, JSON.stringify(withdrawalPayload(withdrawalA, 200000))], '22023')
  assert.equal((await db.query(`select * from public.withdrawal_requests`)).rows.length, 0)
  await rejected(`select public.review_withdrawal($1,'approved','',$2,1)`, [withdrawalA, admin], '22023')
  await rejected(`select public.review_withdrawal($1,'under_review','Checking',$2,1)`, [withdrawalA, admin], 'P0002')
  await role('authenticated')
  await rejected(`select * from public.withdrawal_requests`, [], '42501')
  await rejected(`select * from public.withdrawal_transitions`, [], '42501')
})

test('payment instruction RPC rejects suspended administrators', async () => {
  await role('service_role')
  await rejected(`select public.save_robot_payment_instructions('Burundi','[]',1,$1)`, [banned], '42501')
})

async function paymentQuote(value = {currency: 'BIF', bonusMinor: 261000, bonus: 261000, value: 60000}) {
  await db.query(`update public.robot_activation_requests set quote=$1::jsonb where id=$2`, [JSON.stringify(value), ticket])
}
test('payment approval atomically credits the saved bonus exactly once and conserves clearing', async () => {
  await paymentQuote()
  await role('service_role')
  await db.query(`select public.review_robot_activation_request($1,'verified','Payment matched',$2,1)`, [ticket, admin])
  const wallet = (await db.query(`select * from public.system_balance_accounts where user_id=$1 and country='Burundi'`, [member])).rows[0]
  assert.equal(Number(wallet.bonus_minor), 261000)
  assert.equal(Number(wallet.available_minor), 0)
  await db.query(`select public.review_robot_activation_request($1,'verified','Payment matched',$2,1)`, [ticket, admin])
  assert.equal((await db.query(`select * from public.system_balance_adjustments where request_id=$1`, [ticket])).rows.length, 1)
  const state = (await db.query(`select status,review_version,bonus_credited_minor from public.robot_activation_requests where id=$1`, [ticket])).rows[0]
  assert.equal(state.status, 'verified'); assert.equal(state.review_version, 2); assert.equal(Number(state.bonus_credited_minor), 261000)
  const position = (await db.query(`select * from public.investment_positions where payment_request_id=$1`, [ticket])).rows[0]
  assert.equal(Number(position.principal_minor), 60000)
  assert.equal(Number(position.daily_rate_basis_points), 800)
  assert.equal(Number(position.term_days), 30)
  assert.equal(position.source, 'payment')
  const summary = (await db.query(`select * from public.investment_position_summary($1)`, [member])).rows[0]
  assert.equal(Number(summary.daily_income_minor), 4800)
  await role('postgres')
  const clearing = (await db.query(`select balance_minor from public.system_balance_clearing where currency='BIF'`)).rows[0]
  assert.equal(Number(clearing.balance_minor) + Number(wallet.bonus_minor), 0)
  assert.equal((await db.query(`select * from public.robot_payment_audit where target_id=$1 and action='payment_approved_bonus_credited'`, [ticket])).rows.length, 1)
  await rejected(`select public.review_robot_activation_request($1,'rejected','Different decision',$2,2)`, [ticket, admin], '40001')
})
test('payment reviews reject unauthorized actors, missing proof and stale decisions', async () => {
  await paymentQuote()
  await role('service_role')
  for (const actor of [member, banned]) await rejected(`select public.review_robot_activation_request($1,'verified','Payment matched',$2,1)`, [ticket, actor], '42501')
  await rejected(`select public.review_robot_activation_request($1,'verified','',$2,1)`, [ticket, admin], '22023')
  await db.query(`select public.review_robot_activation_request($1,'under_review','Checking',$2,1)`, [ticket, admin])
  await rejected(`select public.review_robot_activation_request($1,'verified','Payment matched',$2,1)`, [ticket, admin], '40001')
  await role('postgres')
  await db.query(`delete from public.robot_payment_proofs where request_id=$1`, [ticket])
  await role('service_role')
  await rejected(`select public.review_robot_activation_request($1,'verified','Payment matched',$2,2)`, [ticket, admin], '22023')
  assert.equal((await db.query(`select * from public.system_balance_adjustments`)).rows.length, 0)
})
test('rejection never credits a bonus and a final rejection cannot be approved', async () => {
  await paymentQuote()
  await role('service_role')
  await db.query(`select public.review_robot_activation_request($1,'rejected','Payment not received',$2,1)`, [ticket, admin])
  await rejected(`select public.review_robot_activation_request($1,'verified','Changed decision',$2,2)`, [ticket, admin], '40001')
  assert.equal((await db.query(`select * from public.system_balance_accounts`)).rows.length, 0)
})
test('approval preserves minor-unit precision and rolls back invalid bonuses', async () => {
  await paymentQuote({currency: 'BIF', bonusMinor: -1, bonus: -1, value: 60000})
  await role('service_role')
  await rejected(`select public.review_robot_activation_request($1,'verified','Payment matched',$2,1)`, [ticket, admin], '22023')
  assert.equal((await db.query(`select * from public.system_balance_accounts`)).rows.length, 0)
  await role('postgres')
  await db.query(`insert into public.robot_payment_instructions(country,version,methods,updated_by) values('International',1,'[]',$1)`, [admin])
  await db.query(`update public.robot_activation_requests set country='International' where id=$1`, [ticket])
  await paymentQuote({currency: 'USD', bonusMinor: 12345, bonus: 123.45, value: 30})
  await role('service_role')
  await db.query(`select public.review_robot_activation_request($1,'verified','Payment matched',$2,1)`, [ticket, admin])
  const wallet = (await db.query(`select * from public.system_balance_accounts where user_id=$1`, [member])).rows[0]
  assert.equal(wallet.currency, 'USD'); assert.equal(Number(wallet.bonus_minor), 12345)
})
test('a bonus balance limit failure leaves the payment pending and the ledger unchanged', async () => {
  await paymentQuote()
  await role('service_role')
  await db.query(`select public.adjust_system_balance($1,$2,'Burundi',0,1000000000000,'Test existing bonus balance',0,$3)`, [admin, member, requestId])
  await rejected(`select public.review_robot_activation_request($1,'verified','Payment matched',$2,1)`, [ticket, admin], '22023')
  assert.equal((await db.query(`select status from public.robot_activation_requests where id=$1`, [ticket])).rows[0].status, 'pending_review')
  assert.equal((await db.query(`select * from public.system_balance_adjustments`)).rows.length, 1)
})

const newRwanda = '55555555-5555-4555-8555-555555555555'
const activationRequest = '66666666-6666-4666-8666-666666666666'
async function newRwandaAccount() {
  await db.query(`insert into auth.users(id,raw_user_meta_data) values($1,'{"country":"Rwanda","role":"admin","paid":true}')`, [newRwanda])
  await db.query(`insert into public.robot_payment_instructions(country,version,methods,updated_by) values('Rwanda',1,$1::jsonb,$2)`, [JSON.stringify([{id:'rwanda-1',name:'MTN',recipient:'TEST-NOT-REAL',enabled:true,amountMinor:6500}]), admin])
}
function accountPayload(id = activationRequest) {
  return {id,country:'Rwanda',plan_id:'account-activation',purpose:'account_activation',full_name:'Test Account',phone:'+250790000000',instruction_version:1,method_id:'rwanda-1',quote:{value:6500,valueMinor:6500,bonus:0,bonusMinor:0,currency:'RWF'},files:[{id:'77777777-7777-4777-8777-777777777777',object_path:`${newRwanda}/${id}/test.png`,original_name:'TEST-NOT-PAYMENT.png',mime_type:'image/png',size_bytes:100}]}
}
test('new Rwanda users require activation and editable country or paid metadata cannot bypass it', async () => {
  await newRwandaAccount()
  assert.equal((await db.query(`select raw_app_meta_data->>'activation_required' required from auth.users where id=$1`, [newRwanda])).rows[0].required, 'true')
  await db.query(`update auth.users set raw_user_meta_data='{"country":"Kenya","paid":true,"activation_required":false}' where id=$1`, [newRwanda])
  await role('authenticated',newRwanda)
  assert.equal((await db.query(`select public.is_active_member() active`)).rows[0].active, false)
  await rejected(`select * from public.rwanda_account_activations`, [], '42501')
  await role('authenticated',member)
  assert.equal((await db.query(`select public.is_active_member() active`)).rows[0].active, true, 'existing members are grandfathered')
})
test('account activation approval unlocks access atomically without crediting a robot bonus', async () => {
  await newRwandaAccount()
  await role('service_role')
  await db.query(`select public.submit_robot_activation_request($1,$2::jsonb)`, [newRwanda,JSON.stringify(accountPayload())])
  assert.equal((await db.query(`select activated_at from public.rwanda_account_activations where user_id=$1`, [newRwanda])).rows[0].activated_at,null)
  await db.query(`select public.review_robot_activation_request($1,'verified','Matched activation payment',$2,1)`, [activationRequest,admin])
  await db.query(`select public.review_robot_activation_request($1,'verified','Matched activation payment',$2,1)`, [activationRequest,admin])
  assert.ok((await db.query(`select activated_at from public.rwanda_account_activations where user_id=$1`, [newRwanda])).rows[0].activated_at)
  assert.equal((await db.query(`select * from public.system_balance_adjustments where user_id=$1`, [newRwanda])).rows.length,0)
  await role('postgres')
  assert.equal((await db.query(`select raw_app_meta_data->>'activation_required' required from auth.users where id=$1`, [newRwanda])).rows[0].required,'false')
  await role('authenticated',newRwanda)
  assert.equal((await db.query(`select public.is_active_member() active`)).rows[0].active,true)
})
test('Rwanda payment requires the configured amount and screenshots, and rejection keeps the account locked', async () => {
  await newRwandaAccount()
  await role('service_role')
  await rejected(`select public.submit_robot_activation_request($1,$2::jsonb)`, [newRwanda,JSON.stringify({...accountPayload(),files:[]})], '23514')
  await rejected(`select public.submit_robot_activation_request($1,$2::jsonb)`, [newRwanda,JSON.stringify({...accountPayload(),quote:{currency:'RWF',valueMinor:1,bonusMinor:0}})], '22023')
  await db.query(`select public.submit_robot_activation_request($1,$2::jsonb)`, [newRwanda,JSON.stringify(accountPayload())])
  await db.query(`select public.review_robot_activation_request($1,'rejected','Payment not found',$2,1)`, [activationRequest,admin])
  assert.equal((await db.query(`select activated_at from public.rwanda_account_activations where user_id=$1`, [newRwanda])).rows[0].activated_at,null)
})
test('new non-Rwanda members and trusted administrators do not receive an activation requirement', async () => {
  const next = '88888888-8888-4888-8888-888888888888'
  await db.query(`insert into auth.users(id,raw_app_meta_data,raw_user_meta_data) values($1,'{"role":"admin"}','{"country":"Rwanda"}')`, [newRwanda])
  await db.query(`insert into auth.users(id,raw_user_meta_data) values($1,'{"country":"Kenya"}')`, [next])
  assert.equal((await db.query(`select * from public.rwanda_account_activations where user_id in ($1,$2)`, [newRwanda,next])).rows.length,0)
})

const depositA = 'cccccccc-cccc-4ccc-8ccc-ccccccccccd1'
const depositB = 'cccccccc-cccc-4ccc-8ccc-ccccccccccd2'
const depositC = 'cccccccc-cccc-4ccc-8ccc-ccccccccccd3'
function depositMethods() {
  return [{ id: 'mtn', name: 'MTN', recipient: 'TEST-NOT-REAL', enabled: true, instructions: 'Send and keep the receipt' }]
}
function depositPayload(id, amountMinor = 25000, patch = {}) {
  return {
    id,
    country: 'Rwanda',
    amountMinor,
    fullName: 'Test Member',
    phone: '+250788000000',
    transactionReference: 'TEST-REF',
    instructionVersion: 1,
    methodId: 'mtn',
    files: [{ id, object_path: `${member}/${id}/proof.png`, original_name: 'TEST-NOT-PAYMENT.png', mime_type: 'image/png', size_bytes: 100 }],
    ...patch,
  }
}
async function saveDepositInstructions() {
  await db.query(`select * from public.save_deposit_instructions($1,$2::jsonb,$3,$4)`, ['Rwanda', JSON.stringify(depositMethods()), 0, admin])
}
async function depositWallet() {
  return (await db.query(`select * from public.system_balance_accounts where user_id=$1 and country='Rwanda'`, [member])).rows[0]
}

test('deposit instructions and approval credit the wallet once and conserve clearing', async () => {
  await role('service_role')
  await saveDepositInstructions()
  const submit = `select public.submit_deposit_request($1,$2::jsonb) item`
  const payload = depositPayload(depositA)
  const saved = (await db.query(submit, [member, JSON.stringify(payload)])).rows[0].item
  assert.equal(saved.status, 'pending_review')
  assert.equal(saved.currency, 'RWF')
  assert.equal(Number(saved.amount_minor), 25000)
  assert.equal(saved.payment_method.recipient, 'TEST-NOT-REAL')
  assert.equal((await db.query(submit, [member, JSON.stringify(payload)])).rows[0].item.id, depositA)
  await rejected(submit, [member, JSON.stringify(depositPayload(depositA, 50000))], '23505')
  await db.query(`select public.review_deposit_request($1,'under_review','Checking receipt',$2,1)`, [depositA, admin])
  const credited = (await db.query(`select public.review_deposit_request($1,'verified','Payment matched',$2,2) item`, [depositA, admin])).rows[0].item
  assert.equal(credited.status, 'verified')
  assert.equal(credited.review_version, 3)
  assert.equal(Number(credited.credited_minor), 25000)
  assert.equal(Number((await depositWallet()).available_minor), 25000)
  assert.equal((await db.query(`select public.review_deposit_request($1,'verified','Payment matched',$2,2) item`, [depositA, admin])).rows[0].item.review_version, 3)
  assert.equal((await db.query(`select * from public.system_balance_adjustments where request_id=$1`, [depositA])).rows.length, 1)
  await rejected(`select public.review_deposit_request($1,'rejected','Changed decision',$2,3)`, [depositA, admin], '40001')
  await role('postgres')
  assert.equal(Number((await db.query(`select balance_minor from public.system_balance_clearing where currency='RWF'`)).rows[0].balance_minor), -25000)
  assert.equal((await db.query(`select * from public.deposit_audit where request_id=$1 and action='deposit_credited'`, [depositA])).rows.length, 1)
  assert.equal((await db.query(`select * from public.system_admin_audit where target_id=$1 and action='deposits.verified'`, [depositA])).rows.length, 1)
  const total = (await db.query(`select (select sum(available_minor+bonus_minor) from public.system_balance_accounts where currency='RWF') +
    (select balance_minor from public.system_balance_clearing where currency='RWF') total`)).rows[0].total
  assert.equal(Number(total), 0)
})

test('deposit reviews reject invalid actors, stale versions, missing proof and instruction conflicts', async () => {
  await role('service_role')
  await saveDepositInstructions()
  await rejected(`select public.save_deposit_instructions('Rwanda',$1::jsonb,0,$2)`, [JSON.stringify(depositMethods()), admin], '40001')
  await rejected(`select public.save_deposit_instructions('Rwanda',$1::jsonb,0,$2)`, [JSON.stringify([{ id: 'mtn', enabled: true }]), admin], '22023')
  await db.query(`select public.submit_deposit_request($1,$2::jsonb)`, [member, JSON.stringify(depositPayload(depositB))])
  await rejected(`select public.review_deposit_request($1,'verified','Payment matched',$2,1)`, [depositB, member], '42501')
  await rejected(`select public.review_deposit_request($1,'verified','Payment matched',$2,1)`, [depositB, banned], '42501')
  await rejected(`select public.review_deposit_request($1,'verified','',$2,1)`, [depositB, admin], '22023')
  await rejected(`select public.review_deposit_request($1,'verified','Payment matched',$2,2)`, [depositB, admin], '40001')
  await rejected(`select public.submit_deposit_request($1,$2::jsonb)`, [member, JSON.stringify(depositPayload(depositC, 25000, { instructionVersion: 2 }))], '40001')
  await role('postgres')
  await db.query(`delete from public.deposit_proofs where request_id=$1`, [depositB])
  await role('service_role')
  await rejected(`select public.review_deposit_request($1,'verified','Payment matched',$2,1)`, [depositB, admin], '22023')
  assert.equal((await db.query(`select * from public.system_balance_adjustments`)).rows.length, 0)
  await db.query(`select public.review_deposit_request($1,'rejected','Payment not received',$2,1)`, [depositB, admin])
  assert.equal((await db.query(`select status,credited_minor from public.deposit_requests where id=$1`, [depositB])).rows[0].status, 'rejected')
  const wallet = await depositWallet()
  assert.equal(Number(wallet?.available_minor ?? 0), 0)
})

test('browser roles cannot call deposit RPCs or read deposit tables', async () => {
  await role('anon')
  await rejected(`select public.save_deposit_instructions('Rwanda',$1::jsonb,0,$2)`, [JSON.stringify(depositMethods()), admin], '42501')
  await rejected(`select public.submit_deposit_request($1,$2::jsonb)`, [member, JSON.stringify(depositPayload(depositA))], '42501')
  await rejected(`select public.review_deposit_request($1,'verified','Payment matched',$2,1)`, [depositA, admin], '42501')
  await role('authenticated')
  await rejected(`select * from public.deposit_instructions`, [], '42501')
  await rejected(`select * from public.deposit_requests`, [], '42501')
  await rejected(`select * from public.deposit_proofs`, [], '42501')
  await rejected(`select * from public.deposit_audit`, [], '42501')
})
