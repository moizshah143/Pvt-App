drop policy if exists "Room members can listen to voice messages" on storage.objects;
create policy "Room members can listen to active voice messages"
on storage.objects for select to authenticated
using (
  case
    when bucket_id = 'chat-audio'
      and split_part(name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then private.is_private_chat_member(split_part(name, '/', 1)::uuid)
      and exists (
        select 1 from public.chat_messages m
        where m.room_id = split_part(objects.name, '/', 1)::uuid
          and m.audio_path = objects.name
          and m.deleted_at is null
          and (m.expires_at is null or m.expires_at > now())
      )
    else false
  end
);

drop policy if exists "Room members can read chat files" on storage.objects;
create policy "Room members can read active chat files"
on storage.objects for select to authenticated
using (
  case
    when bucket_id = 'chat-files'
      and split_part(name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then private.is_private_chat_member(split_part(name, '/', 1)::uuid)
      and exists (
        select 1 from public.chat_message_attachments a
        join public.chat_messages m on m.id = a.message_id and m.room_id = a.room_id
        where a.room_id = split_part(objects.name, '/', 1)::uuid
          and a.file_path = objects.name
          and m.deleted_at is null
          and (m.expires_at is null or m.expires_at > now())
      )
    else false
  end
);

drop policy if exists "Room members can read chat attachments" on public.chat_message_attachments;
create policy "Room members can read active chat attachments"
on public.chat_message_attachments for select to authenticated
using (
  private.is_private_chat_member(room_id)
  and exists (
    select 1 from public.chat_messages m
    where m.id = chat_message_attachments.message_id
      and m.room_id = chat_message_attachments.room_id
      and m.deleted_at is null
      and (m.expires_at is null or m.expires_at > now())
  )
);
