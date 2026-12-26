alter table public.profiles
  add column is_verified boolean not null default false;

revoke update on public.profiles from authenticated;
grant update (display_name, avatar_url) on public.profiles to authenticated;

create table public.verification_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  full_name text not null check (char_length(trim(full_name)) between 1 and 120),
  reason text not null check (char_length(trim(reason)) between 1 and 2000),
  proof_url text not null check (proof_url ~ '^https?://'),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now()
);

create unique index verification_requests_one_pending_per_user_idx
  on public.verification_requests (user_id)
  where status = 'pending';

alter table public.verification_requests enable row level security;

create or replace function public.is_verification_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    exists (
      select 1
      from public.profiles
      where id = (select auth.uid())
        and username = 'danzinho'
    )
    or lower(coalesce(auth.jwt() ->> 'email', '')) = 'danzinho@granchat.app';
$$;

revoke all on function public.is_verification_admin() from public;
grant execute on function public.is_verification_admin() to authenticated;

create policy "Users and team can read verification requests"
  on public.verification_requests for select to authenticated
  using (user_id = (select auth.uid()) or public.is_verification_admin());

create policy "Users can submit their own verification request"
  on public.verification_requests for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and status = 'pending'
  );

create policy "Team can reject verification requests"
  on public.verification_requests for update to authenticated
  using (public.is_verification_admin())
  with check (public.is_verification_admin());

grant select, insert on public.verification_requests to authenticated;
grant update (status) on public.verification_requests to authenticated;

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
end;
$$;

revoke all on function public.approve_verification_request(uuid) from public;
grant execute on function public.approve_verification_request(uuid) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'avatars',
  'avatars',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create policy "Users can upload their own avatars"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "Users can delete their own avatars"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
