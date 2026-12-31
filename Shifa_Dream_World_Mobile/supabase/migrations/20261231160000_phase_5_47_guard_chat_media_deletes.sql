-- Phase 5.47: make private chat media deletable only after its message is removed.
-- Message soft-deletion queues media references inside the same transaction. This
-- allows the sender to clean up their own media without permitting deletion of
-- objects that are still attached to active messages.

create or replace function public.guard_chat_message_updates()
returns trigger
language plpgsql
security definer
set search_path=''
as $$
begin
  if old.deleted_at is not null then
    raise exception 'Deleted messages cannot be changed';
  end if;

  if new.deleted_at is distinct from old.deleted_at then
    if new.deleted_at is null then
      raise exception 'Message deletion cannot be reversed';
    end if;

    if new.body is null or new.body not in ('Message deleted', 'Message removed by group moderator')
       or new.caption is not null
       or new.image_path is not null
       or new.audio_path is not null
       or new.audio_duration_ms is not null
       or new.encrypted_payload is not null
       or new.encryption_version <> 0
       or new.encryption_sender_key_id is not null
       or new.encryption_recipient_key_id is not null then
      raise exception 'Message deletion must clear message content and media';
    end if;

    if (to_jsonb(new) - array[
      'deleted_at','body','caption','image_path','audio_path','audio_duration_ms',
      'encrypted_payload','encryption_version','encryption_sender_key_id',
      'encryption_recipient_key_id'
    ]) is distinct from (to_jsonb(old) - array[
      'deleted_at','body','caption','image_path','audio_path','audio_duration_ms',
      'encrypted_payload','encryption_version','encryption_sender_key_id',
      'encryption_recipient_key_id'
    ]) then
      raise exception 'Message identity and metadata cannot be changed';
    end if;

    if new.body = 'Message deleted' and old.sender_id is distinct from auth.uid() then
      raise exception 'You can only delete your own messages';
    end if;

    if new.body = 'Message removed by group moderator'
       and (current_setting('pvt.group_moderation_rpc', true) is distinct from 'on'
         or old.sender_id = auth.uid()
         or not public.group_admin_permission(old.room_id, 'moderate_messages')) then
      raise exception 'Group moderation RPC required';
    end if;

    -- Keep an immutable cleanup reference before the existing privacy trigger
    -- clears media paths from the message row. The queue is inaccessible to clients.
    if old.image_path is not null then
      insert into public.chat_media_cleanup_queue(bucket_id,object_path,room_id,message_id,queued_by)
      values('chat-images',old.image_path,old.room_id,old.id,auth.uid())
      on conflict(bucket_id,object_path) do nothing;
    end if;
    if old.audio_path is not null then
      insert into public.chat_media_cleanup_queue(bucket_id,object_path,room_id,message_id,queued_by)
      values('chat-audio',old.audio_path,old.room_id,old.id,auth.uid())
      on conflict(bucket_id,object_path) do nothing;
    end if;
    insert into public.chat_media_cleanup_queue(bucket_id,object_path,room_id,message_id,queued_by)
    select 'chat-files',a.file_path,old.room_id,old.id,auth.uid()
    from public.chat_message_attachments a
    where a.message_id=old.id and a.room_id=old.room_id
    on conflict(bucket_id,object_path) do nothing;

    new.deleted_at := now();
    return new;
  end if;

  if new.body is distinct from old.body then
    if old.sender_id is distinct from auth.uid() then
      raise exception 'You can only edit your own messages';
    end if;
    if old.created_at < now() - interval '15 minutes' then
      raise exception 'The 15-minute message edit window has expired';
    end if;
    if old.image_path is not null
       or old.audio_path is not null
       or old.caption is not null
       or old.encrypted_payload is not null
       or exists (
         select 1 from public.chat_message_attachments a
         where a.message_id = old.id
       ) then
      raise exception 'Only text-only messages can be edited';
    end if;
    if length(btrim(new.body)) < 1 or length(new.body) > 4000 then
      raise exception 'Message must contain 1 to 4000 characters';
    end if;

    if (to_jsonb(new) - array['body','edited_at'])
       is distinct from (to_jsonb(old) - array['body','edited_at']) then
      raise exception 'Only message text can be edited';
    end if;

    new.edited_at := now();
    return new;
  end if;

  raise exception 'No permitted message update was requested';
end;
$$;

-- This helper is used only by Storage DELETE policies. A path is deletable by
-- an authenticated room member only after the matching message was soft-deleted
-- and the same user queued that exact object for cleanup.
create or replace function private.can_delete_queued_chat_media(p_bucket text,p_path text)
returns boolean
language sql
stable
security definer
set search_path=''
as $$
  select
    -- Preferred path: a soft-deleted message queued this exact object.
    exists (
      select 1
      from public.chat_media_cleanup_queue q
      join public.chat_messages m on m.id=q.message_id and m.room_id=q.room_id
      where q.bucket_id=p_bucket
        and q.object_path=p_path
        and q.queued_by=auth.uid()
        and q.processed_at is null
        and q.failed_permanently_at is null
        and m.deleted_at is not null
        and exists (
          select 1 from public.room_members rm
          where rm.room_id=q.room_id and rm.user_id=auth.uid()
        )
    )
    or
    -- Roll back an upload that never became an active message, or clean up
    -- an expired message. The caller must own the uploader folder in the path.
    (
      p_bucket in ('chat-images','chat-audio','chat-files')
      and split_part(p_path,'/',1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      and split_part(p_path,'/',2)=auth.uid()::text
      and exists (
        select 1 from public.room_members rm
        where rm.room_id=split_part(p_path,'/',1)::uuid and rm.user_id=auth.uid()
      )
      and not exists (
        select 1 from public.chat_messages m
        where m.room_id=split_part(p_path,'/',1)::uuid
          and m.deleted_at is null
          and (m.expires_at is null or m.expires_at>now())
          and (m.image_path=p_path or m.audio_path=p_path)
      )
      and not exists (
        select 1
        from public.chat_message_attachments a
        join public.chat_messages m on m.id=a.message_id and m.room_id=a.room_id
        where a.room_id=split_part(p_path,'/',1)::uuid
          and a.file_path=p_path
          and m.deleted_at is null
          and (m.expires_at is null or m.expires_at>now())
      )
    );
$$;
revoke all on function private.can_delete_queued_chat_media(text,text) from public,anon;
grant execute on function private.can_delete_queued_chat_media(text,text) to authenticated;

drop policy if exists "Users can delete their own chat images" on storage.objects;
create policy "Users can delete queued chat images"
on storage.objects for delete to authenticated
using (
  bucket_id='chat-images'
  and private.can_delete_queued_chat_media(bucket_id,name)
);

drop policy if exists "Users can delete their own voice messages" on storage.objects;
create policy "Users can delete queued voice messages"
on storage.objects for delete to authenticated
using (
  bucket_id='chat-audio'
  and private.can_delete_queued_chat_media(bucket_id,name)
);

drop policy if exists "Users can delete own chat files" on storage.objects;
create policy "Users can delete queued chat files"
on storage.objects for delete to authenticated
using (
  bucket_id='chat-files'
  and private.can_delete_queued_chat_media(bucket_id,name)
);

drop policy if exists "Users can remove their own chat attachments" on public.chat_message_attachments;
create policy "Users can remove attachments after message deletion"
on public.chat_message_attachments for delete to authenticated
using (
  user_id=auth.uid()
  and private.is_private_chat_member(room_id)
  and exists (
    select 1 from public.chat_messages m
    where m.id=chat_message_attachments.message_id
      and m.room_id=chat_message_attachments.room_id
      and (m.deleted_at is not null or (m.expires_at is not null and m.expires_at<=now()))
  )
);

comment on function private.can_delete_queued_chat_media(text,text)
is 'Allows deletion only for the caller-owned queued media of a soft-deleted chat message.';
