create table public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  subject text not null check (char_length(trim(subject)) between 1 and 120),
  message text not null check (char_length(trim(message)) between 1 and 5000),
  status text not null default 'open' check (status in ('open', 'answered')),
  admin_reply text,
  check (admin_reply is null or char_length(trim(admin_reply)) between 1 and 5000),
  check ((status = 'open' and admin_reply is null) or (status = 'answered' and admin_reply is not null)),
  created_at timestamptz not null default now()
);

create index support_tickets_user_created_idx
  on public.support_tickets (user_id, created_at desc);

alter table public.support_tickets enable row level security;

create policy "Users and team can read support tickets"
  on public.support_tickets for select to authenticated
  using (user_id = (select auth.uid()) or public.is_verification_admin());

create policy "Users can submit their own support tickets"
  on public.support_tickets for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'open' and admin_reply is null);

create policy "Team can answer support tickets"
  on public.support_tickets for update to authenticated
  using (public.is_verification_admin())
  with check (public.is_verification_admin() and status = 'answered' and admin_reply is not null);

grant select, insert on public.support_tickets to authenticated;
grant update (admin_reply, status) on public.support_tickets to authenticated;

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles (id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 120),
  message text not null check (char_length(trim(message)) between 1 and 2000),
  created_at timestamptz not null default now()
);

create index notifications_user_created_idx
  on public.notifications (user_id, created_at desc);

create table public.notification_reads (
  notification_id uuid not null references public.notifications (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (notification_id, user_id)
);

create index notification_reads_user_idx
  on public.notification_reads (user_id, notification_id);

alter table public.notifications enable row level security;
alter table public.notification_reads enable row level security;

create policy "Users can read their notifications and announcements"
  on public.notifications for select to authenticated
  using (user_id = (select auth.uid()) or user_id is null);

create policy "Team can send notifications"
  on public.notifications for insert to authenticated
  with check (public.is_verification_admin());

create policy "Users can read their notification receipts"
  on public.notification_reads for select to authenticated
  using (user_id = (select auth.uid()));

create policy "Users can mark visible notifications as read"
  on public.notification_reads for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1
      from public.notifications
      where id = notification_id
        and (user_id = (select auth.uid()) or user_id is null)
    )
  );

grant select, insert on public.notifications to authenticated;
grant select, insert on public.notification_reads to authenticated;

create or replace function public.approve_verification_request(req_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  target_user_id uuid;
begin
  if not public.is_verification_admin() then
    raise exception 'Only the Granchat team can approve verification requests';
  end if;

  select user_id into target_user_id
  from public.verification_requests
  where id = req_id
    and status = 'pending'
  for update;

  if target_user_id is null then
    raise exception 'Pending verification request not found';
  end if;

  update public.profiles
  set is_verified = true
  where id = target_user_id;

  update public.verification_requests
  set status = 'approved'
  where id = req_id;

  insert into public.notifications (user_id, title, message)
  values (
    target_user_id,
    'Selo de verificação aprovado',
    'Sua solicitação de selo de verificação foi aprovada pela equipe.'
  );
end;
$$;

create or replace function public.reject_verification_request(req_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  target_user_id uuid;
begin
  if not public.is_verification_admin() then
    raise exception 'Only the Granchat team can reject verification requests';
  end if;

  select user_id into target_user_id
  from public.verification_requests
  where id = req_id
    and status = 'pending'
  for update;

  if target_user_id is null then
    raise exception 'Pending verification request not found';
  end if;

  update public.verification_requests
  set status = 'rejected'
  where id = req_id;

  insert into public.notifications (user_id, title, message)
  values (
    target_user_id,
    'Solicitação de selo recusada',
    'Sua solicitação de selo de verificação não foi aprovada pela equipe.'
  );
end;
$$;

revoke all on function public.approve_verification_request(uuid) from public;
revoke all on function public.reject_verification_request(uuid) from public;
grant execute on function public.approve_verification_request(uuid) to authenticated;
grant execute on function public.reject_verification_request(uuid) to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'notifications'
  ) then
    alter publication supabase_realtime add table public.notifications;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'notification_reads'
  ) then
    alter publication supabase_realtime add table public.notification_reads;
  end if;
end;
$$;
