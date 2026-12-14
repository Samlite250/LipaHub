-- 019_notifications.sql
create table if not exists public.system_notifications (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null references auth.users(id) on delete restrict,
  title text not null,
  body text not null,
  audience text not null check (audience in ('all','country','user')),
  country text,
  target_user_id uuid references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create table if not exists public.system_notification_reads (
  notification_id uuid not null references public.system_notifications(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (notification_id, user_id)
);
alter table public.system_notifications enable row level security;
alter table public.system_notification_reads enable row level security;

drop policy if exists "system_notifications_admin_all" on public.system_notifications;
create policy "system_notifications_admin_all" on public.system_notifications
  for all to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

drop policy if exists "system_notifications_member_select" on public.system_notifications;
create policy "system_notifications_member_select" on public.system_notifications
  for select to authenticated
  using (
    audience = 'all'
    or (audience = 'country' and country = (auth.jwt() -> 'user_metadata' ->> 'country'))
    or (audience = 'user' and target_user_id = auth.uid())
  );

drop policy if exists "system_notification_reads_owner" on public.system_notification_reads;
create policy "system_notification_reads_owner" on public.system_notification_reads
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "system_notification_reads_admin_select" on public.system_notification_reads;
create policy "system_notification_reads_admin_select" on public.system_notification_reads
  for select to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

create index if not exists system_notifications_created_at_idx on public.system_notifications(created_at desc);
create index if not exists system_notifications_audience_idx on public.system_notifications(audience, country, target_user_id);
