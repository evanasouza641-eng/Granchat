create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique,
  display_name text not null,
  avatar_url text,
  created_at timestamptz not null default now(),
  constraint profiles_username_format check (username ~ '^[a-z0-9_]{3,24}$'),
  constraint profiles_username_lowercase check (username = lower(username))
);

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_one uuid not null references public.profiles (id) on delete cascade,
  user_two uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_message text,
  last_message_at timestamptz,
  last_message_sender_id uuid references public.profiles (id) on delete set null,
  constraint conversations_distinct_users check (user_one <> user_two),
  constraint conversations_canonical_pair check (user_one < user_two),
  constraint conversations_unique_pair unique (user_one, user_two)
);

create table public.conversation_members (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);

create index messages_conversation_created_idx
  on public.messages (conversation_id, created_at);
create index conversation_members_user_idx
  on public.conversation_members (user_id, conversation_id);
create index conversations_user_one_idx on public.conversations (user_one);
create index conversations_user_two_idx on public.conversations (user_two);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  normalized_username text;
begin
  normalized_username := lower(trim(coalesce(new.raw_user_meta_data ->> 'username', split_part(new.email, '@', 1))));
  if normalized_username !~ '^[a-z0-9_]{3,24}$' then
    raise exception 'Username must contain 3 to 24 lowercase letters, numbers, or underscores';
  end if;

  insert into public.profiles (id, username, display_name)
  values (
    new.id,
    normalized_username,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''), normalized_username)
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

create or replace function public.is_conversation_member(target_conversation_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.conversation_members
    where conversation_id = target_conversation_id
      and user_id = (select auth.uid())
  );
$$;

create or replace function public.create_direct_conversation(target_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  current_user_id uuid := auth.uid();
  first_user_id uuid;
  second_user_id uuid;
  target_conversation_id uuid;
begin
  if current_user_id is null then
    raise exception 'Authentication required';
  end if;
  if target_user_id is null or target_user_id = current_user_id then
    raise exception 'Choose another registered user';
  end if;
  if not exists (select 1 from public.profiles where id = target_user_id) then
    raise exception 'User not found';
  end if;

  first_user_id := least(current_user_id, target_user_id);
  second_user_id := greatest(current_user_id, target_user_id);

  insert into public.conversations (user_one, user_two)
  values (first_user_id, second_user_id)
  on conflict (user_one, user_two) do nothing
  returning id into target_conversation_id;

  if target_conversation_id is null then
    select id into target_conversation_id
    from public.conversations
    where user_one = first_user_id and user_two = second_user_id;
  end if;

  insert into public.conversation_members (conversation_id, user_id)
  values (target_conversation_id, first_user_id), (target_conversation_id, second_user_id)
  on conflict do nothing;

  return target_conversation_id;
end;
$$;

create or replace function public.update_conversation_last_message()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.conversations
  set last_message = new.body,
      last_message_at = new.created_at,
      last_message_sender_id = new.sender_id,
      updated_at = new.created_at
  where id = new.conversation_id
    and (last_message_at is null or last_message_at <= new.created_at);
  return new;
end;
$$;

create trigger on_message_created
  after insert on public.messages
  for each row execute procedure public.update_conversation_last_message();

alter table public.profiles enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;

create policy "Authenticated users can find profiles"
  on public.profiles for select to authenticated
  using (true);
create policy "Users can update their own profile"
  on public.profiles for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

create policy "Members can view their conversations"
  on public.conversations for select to authenticated
  using (public.is_conversation_member(id));

create policy "Members can view conversation participants"
  on public.conversation_members for select to authenticated
  using (public.is_conversation_member(conversation_id));

create policy "Members can read conversation messages"
  on public.messages for select to authenticated
  using (public.is_conversation_member(conversation_id));
create policy "Members can send their own messages"
  on public.messages for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and public.is_conversation_member(conversation_id)
  );

grant select, update on public.profiles to authenticated;
grant select on public.conversations, public.conversation_members to authenticated;
grant select, insert on public.messages to authenticated;
grant execute on function public.is_conversation_member(uuid) to authenticated;
grant execute on function public.create_direct_conversation(uuid) to authenticated;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'messages'
  ) then
    alter publication supabase_realtime add table public.messages;
  end if;
end;
$$;
