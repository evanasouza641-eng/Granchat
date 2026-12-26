alter table public.messages
  add column media_url text;

alter table public.messages
  drop constraint messages_media_metadata_check,
  add constraint messages_media_metadata_check
    check (
      (media_path is null and media_type is null and media_name is null and media_url is null)
      or (
        media_path is not null
        and media_path ~ ('^' || conversation_id::text || '/' || sender_id::text || '/[A-Za-z0-9._-]+$')
        and media_name is not null
        and media_type is not null
        and (
          (media_type in ('image', 'video') and media_url is null)
          or (media_type = 'audio' and media_url is not null)
        )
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
        when 'audio' then 'Mensagem de áudio'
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

update storage.buckets
set allowed_mime_types = array[
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'audio/mp4',
  'audio/x-m4a',
  'audio/aac',
  'audio/webm',
  'audio/ogg',
  'audio/mpeg'
]
where id = 'chat-media';
