create table public.channels (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 60),
  description text not null default '' check (char_length(description) <= 500),
  avatar_url text,
  created_at timestamptz not null default now()
);

create table public.channel_followers (
  channel_id uuid not null references public.channels (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  followed_at timestamptz not null default now(),
  primary key (channel_id, user_id)
);

create table public.channel_posts (
  id uuid primary key default gen_random_uuid(),
  channel_id uuid not null references public.channels (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  post_type text not null check (post_type in ('text', 'link', 'image', 'video', 'audio')),
  body text not null default '' check (char_length(body) <= 4000),
  link_url text,
  media_path text,
  created_at timestamptz not null default now(),
  constraint channel_posts_content_check check (
    (post_type = 'text' and char_length(trim(body)) > 0 and link_url is null and media_path is null)
    or (post_type = 'link' and link_url is not null and link_url ~* '^https?://[^[:space:]]+$' and media_path is null)
    or (post_type in ('image', 'video', 'audio') and media_path is not null and link_url is null)
  ),
  constraint channel_posts_media_path_check check (
    media_path is null
    or media_path ~ ('^' || channel_id::text || '/' || user_id::text || '/[A-Za-z0-9._-]+$')
  )
);

create index channel_followers_user_idx on public.channel_followers (user_id, channel_id);
create index channel_posts_channel_created_idx on public.channel_posts (channel_id, created_at desc);

create table public.conversation_reads (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

create index conversation_reads_user_idx on public.conversation_reads (user_id, conversation_id);

alter table public.channels enable row level security;
alter table public.channel_followers enable row level security;
alter table public.channel_posts enable row level security;
alter table public.conversation_reads enable row level security;

create policy "Authenticated users can discover channels"
  on public.channels for select to authenticated using (true);
create policy "Users can create their own channels"
  on public.channels for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy "Owners can update their channels"
  on public.channels for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
create policy "Owners can delete their channels"
  on public.channels for delete to authenticated
  using (owner_id = (select auth.uid()));

create policy "Users can read their channel follows and channel owners can read followers"
  on public.channel_followers for select to authenticated
  using (
    user_id = (select auth.uid())
    or exists (
      select 1 from public.channels
      where channels.id = channel_followers.channel_id
        and channels.owner_id = (select auth.uid())
    )
  );
create policy "Users can follow channels as themselves"
  on public.channel_followers for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "Users can unfollow channels as themselves"
  on public.channel_followers for delete to authenticated
  using (user_id = (select auth.uid()));

create policy "Owners and followers can read channel posts"
  on public.channel_posts for select to authenticated
  using (
    exists (
      select 1 from public.channels
      where channels.id = channel_posts.channel_id
        and channels.owner_id = (select auth.uid())
    )
    or exists (
      select 1 from public.channel_followers
      where channel_followers.channel_id = channel_posts.channel_id
        and channel_followers.user_id = (select auth.uid())
    )
  );
create policy "Channel owners can publish posts as themselves"
  on public.channel_posts for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.channels
      where channels.id = channel_posts.channel_id
        and channels.owner_id = (select auth.uid())
    )
  );
create policy "Channel owners can remove their posts"
  on public.channel_posts for delete to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.channels
      where channels.id = channel_posts.channel_id
        and channels.owner_id = (select auth.uid())
    )
  );

create policy "Users can read their own conversation read markers"
  on public.conversation_reads for select to authenticated
  using (user_id = (select auth.uid()) and public.is_conversation_member(conversation_id));
create policy "Users can create their own conversation read markers"
  on public.conversation_reads for insert to authenticated
  with check (user_id = (select auth.uid()) and public.is_conversation_member(conversation_id));
create policy "Users can update their own conversation read markers"
  on public.conversation_reads for update to authenticated
  using (user_id = (select auth.uid()) and public.is_conversation_member(conversation_id))
  with check (user_id = (select auth.uid()) and public.is_conversation_member(conversation_id));

grant select, insert, update, delete on public.channels to authenticated;
grant select, insert, delete on public.channel_followers to authenticated;
grant select, insert, delete on public.channel_posts to authenticated;
grant select, insert, update on public.conversation_reads to authenticated;

create or replace function public.get_unread_message_count()
returns integer
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select count(*)::integer
  from public.messages
  join public.conversation_members
    on conversation_members.conversation_id = messages.conversation_id
   and conversation_members.user_id = (select auth.uid())
  left join public.conversation_reads
    on conversation_reads.conversation_id = messages.conversation_id
   and conversation_reads.user_id = (select auth.uid())
  where messages.sender_id <> (select auth.uid())
    and messages.created_at > coalesce(conversation_reads.last_read_at, '-infinity'::timestamptz);
$$;

grant execute on function public.get_unread_message_count() to authenticated;

create or replace function public.can_access_channel_media(object_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = public, storage, pg_temp
as $$
declare
  path_parts text[] := storage.foldername(object_name);
  target_channel_id uuid;
begin
  if cardinality(path_parts) <> 2
    or path_parts[1] !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  then
    return false;
  end if;
  target_channel_id := path_parts[1]::uuid;
  return exists (
    select 1 from public.channels
    where id = target_channel_id
      and owner_id = (select auth.uid())
  ) or exists (
    select 1 from public.channel_followers
    where channel_id = target_channel_id
      and user_id = (select auth.uid())
  );
end;
$$;

create or replace function public.can_upload_channel_media(object_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = public, storage, pg_temp
as $$
declare
  path_parts text[] := storage.foldername(object_name);
  target_channel_id uuid;
begin
  if auth.uid() is null
    or cardinality(path_parts) <> 2
    or path_parts[1] !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    or path_parts[2] <> (select auth.uid())::text
  then
    return false;
  end if;
  target_channel_id := path_parts[1]::uuid;
  return exists (
    select 1 from public.channels
    where id = target_channel_id
      and owner_id = (select auth.uid())
  );
end;
$$;

create or replace function public.can_access_chat_media(object_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = public, storage, pg_temp
as $$
declare
  path_parts text[] := storage.foldername(object_name);
begin
  if cardinality(path_parts) <> 2
    or path_parts[1] !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  then
    return false;
  end if;
  return public.is_conversation_member(path_parts[1]::uuid)
    or public.can_access_channel_media(object_name);
end;
$$;

create or replace function public.can_upload_chat_media(object_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = public, storage, pg_temp
as $$
declare
  path_parts text[] := storage.foldername(object_name);
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null
    or cardinality(path_parts) <> 2
    or path_parts[1] !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    or path_parts[2] <> current_user_id::text
  then
    return false;
  end if;
  return public.is_conversation_member(path_parts[1]::uuid)
    or public.can_upload_channel_media(object_name);
end;
$$;

grant execute on function public.can_access_channel_media(text) to authenticated;
grant execute on function public.can_upload_channel_media(text) to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'channel_posts'
  ) then
    alter publication supabase_realtime add table public.channel_posts;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'conversation_reads'
  ) then
    alter publication supabase_realtime add table public.conversation_reads;
  end if;
end;
$$;
