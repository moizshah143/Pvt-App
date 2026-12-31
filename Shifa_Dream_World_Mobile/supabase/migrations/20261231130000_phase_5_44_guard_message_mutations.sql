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
       and (current_setting('pvt.group_moderation_rpc', true) is distinct from 'on'
         or old.sender_id = auth.uid()
         or not public.group_admin_permission(old.room_id, 'moderate_messages')) then
      raise exception 'Group moderation RPC required';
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


-- Group moderation must pass through the audited RPC so role hierarchy and
-- moderation-log checks cannot be bypassed with a direct table update.
create or replace function public.moderate_group_message(p_message_id uuid,p_reason text)
returns void language plpgsql security definer set search_path=''
as $$
declare
  v_msg public.chat_messages%rowtype;
  v_actor uuid:=auth.uid();
  v_target_role text;
  v_reason text;
begin
  if v_actor is null then raise exception 'Authentication required'; end if;
  v_reason:=left(trim(coalesce(p_reason,'')),300);
  if length(v_reason)<3 then raise exception 'Please provide a short moderation reason'; end if;

  select * into v_msg from public.chat_messages where id=p_message_id for update;
  if not found then raise exception 'Message not found'; end if;
  if not exists(select 1 from public.chat_rooms where id=v_msg.room_id and room_type='group') then
    raise exception 'This action is only for group messages';
  end if;
  if not public.group_admin_permission(v_msg.room_id,'moderate_messages') then
    raise exception 'You do not have permission to moderate messages';
  end if;

  select role into v_target_role from public.room_members
  where room_id=v_msg.room_id and user_id=v_msg.sender_id;
  if v_target_role is null then raise exception 'Message sender is no longer a group member'; end if;
  if v_msg.sender_id=v_actor then raise exception 'Use your own message delete control'; end if;
  if v_target_role='owner' or (v_target_role='admin' and not exists(
    select 1 from public.room_members where room_id=v_msg.room_id and user_id=v_actor and role='owner'
  )) then
    raise exception 'You cannot moderate this member role';
  end if;
  if v_msg.deleted_at is not null then raise exception 'Message already removed'; end if;

  perform set_config('pvt.group_moderation_rpc','on',true);
  update public.chat_messages
  set deleted_at=now(),body='Message removed by group moderator',caption=null,
      image_path=null,audio_path=null,audio_duration_ms=null,encrypted_payload=null,
      encryption_version=0,encryption_sender_key_id=null,encryption_recipient_key_id=null
  where id=p_message_id;

  insert into public.chat_group_moderation_logs(room_id,message_id,message_sender_id,moderator_id,reason)
  values(v_msg.room_id,v_msg.id,v_msg.sender_id,v_actor,v_reason);
end;
$$;
revoke all on function public.moderate_group_message(uuid,text) from public,anon;
grant execute on function public.moderate_group_message(uuid,text) to authenticated;
