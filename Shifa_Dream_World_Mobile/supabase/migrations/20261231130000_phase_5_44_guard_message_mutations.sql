-- Phase 5.44: enforce message edit/delete rules in the database, not only in the UI.
-- Authenticated clients may soft-delete their own messages, but cannot hard-delete rows
-- or move messages between rooms / rewrite immutable message metadata.

revoke delete on table public.chat_messages from authenticated;
drop policy if exists "Senders can delete own messages" on public.chat_messages;

create or replace function public.guard_chat_message_updates()
returns trigger
language plpgsql
set search_path=''
as $$
begin
  if old.deleted_at is not null then
    raise exception 'Deleted messages cannot be changed';
  end if;

  -- Soft deletion is the only supported removal path. Keep message identity,
  -- room, sender, timestamps, threading, expiry and view-once metadata immutable.
  if new.deleted_at is distinct from old.deleted_at then
    if new.deleted_at is null then
      raise exception 'Message deletion cannot be reversed';
    end if;

    if new.body not in ('Message deleted', 'Message removed by group moderator')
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
       and (old.sender_id = auth.uid()
         or not public.group_admin_permission(old.room_id, 'moderate_messages')) then
      raise exception 'Group moderation permission required';
    end if;

    new.deleted_at := now();
    return new;
  end if;

  -- Text edits are limited to the sender, the first 15 minutes, and text-only
  -- messages. The timestamp is assigned by the database.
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

revoke all on function public.guard_chat_message_updates() from public, anon, authenticated;

drop trigger if exists chat_messages_guard_updates on public.chat_messages;
create trigger chat_messages_guard_updates
before update on public.chat_messages
for each row execute function public.guard_chat_message_updates();
