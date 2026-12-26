alter table public.messages
  add column media_path text,
  add column media_type text,
  add column media_name text;

alter table public.messages
  drop constraint messages_body_check,
  add constraint messages_content_check
    check (
      (char_length(body) between 1 and 4000)
      or (body = '' and media_path is not null)
    ),
  add constraint messages_media_metadata_check
    check (
      (media_path is null and media_type is null and media_name is null)
      or (
        media_path is not null
        and media_path ~ ('^' || conversation_id::text || '/' || sender_id::text || '/[A-Za-z0-9._-]+$')
        and media_type in ('image', 'video')
        and media_type is not null
        and media_name is not null
      )
    );

create or replace function public.update_conversation_last_message()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.conversations
  set last_message = case new.media_type
        when 'image' then 'Foto'
        when 'video' then 'Vídeo'
        else new.body
      end,
      last_message_at = new.created_at,
      last_message_sender_id = new.sender_id,
      updated_at = new.created_at
  where id = new.conversation_id
    and (last_message_at is null or last_message_at <= new.created_at);
  return new;
end;
$$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'chat-media',
  'chat-media',
  true,
  104857600,
  array[
    'image/jpeg',
    'image/png',
    'image/gif',
    'image/webp',
    'video/mp4',
    'video/webm',
    'video/quicktime'
  ]
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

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
  return public.is_conversation_member(path_parts[1]::uuid);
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
  return public.is_conversation_member(path_parts[1]::uuid);
end;
$$;

grant execute on function public.can_access_chat_media(text) to authenticated;
grant execute on function public.can_upload_chat_media(text) to authenticated;

create policy "Conversation members can list chat media"
  on storage.objects for select to authenticated
  using (bucket_id = 'chat-media' and public.can_access_chat_media(name));
create policy "Conversation members can upload their chat media"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'chat-media' and public.can_upload_chat_media(name));
create policy "Users can clean up their own chat media"
  on storage.objects for delete to authenticated
  using (bucket_id = 'chat-media' and public.can_upload_chat_media(name));

create or replace function public.can_access_call_topic()
returns boolean
language plpgsql
stable
security definer
set search_path = public, realtime, pg_temp
as $$
declare
  topic_name text := realtime.topic();
  conversation_id uuid;
begin
  if topic_name !~ '^call:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
    return false;
  end if;
  conversation_id := substring(topic_name from 6)::uuid;
  return public.is_conversation_member(conversation_id);
end;
$$;

grant execute on function public.can_access_call_topic() to authenticated;

create policy "Conversation members can receive call broadcasts"
  on realtime.messages for select to authenticated
  using (extension = 'broadcast' and public.can_access_call_topic());
create policy "Conversation members can send call broadcasts"
  on realtime.messages for insert to authenticated
  with check (extension = 'broadcast' and public.can_access_call_topic());

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'conversations'
  ) then
    alter publication supabase_realtime add table public.conversations;
  end if;
end;
$$;
