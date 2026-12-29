-- Pvt App: scheduled cleanup for expired text-only messages.
-- Media-bearing messages are intentionally excluded until Storage object deletion
-- is handled by a trusted server-side cleanup workflow. This prevents orphaning
-- private media objects while still removing expired text-only content.

create extension if not exists pg_cron with schema pg_catalog;

create or replace function public.cleanup_expired_text_messages()
returns integer
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_deleted integer := 0;
begin
  with candidates as (
    select m.id, m.room_id
    from public.chat_messages m
    where m.expires_at is not null
      and m.expires_at <= now()
      and m.image_path is null
      and m.audio_path is null
      and not exists (
        select 1 from public.chat_message_attachments a
        where a.message_id = m.id and a.room_id = m.room_id
      )
    order by m.expires_at asc
    limit 500
    for update skip locked
  ),
  unlink_replies as (
    update public.chat_messages child
       set reply_to = null
      from candidates c
     where child.room_id = c.room_id
       and child.reply_to = c.id
    returning child.id
  ),
  deleted as (
    delete from public.chat_messages m
     using candidates c
     where m.id = c.id and m.room_id = c.room_id
    returning m.id
  )
  select count(*)::integer into v_deleted from deleted;

  return v_deleted;
end;
$$;

revoke all on function public.cleanup_expired_text_messages() from public;
revoke all on function public.cleanup_expired_text_messages() from anon;
revoke all on function public.cleanup_expired_text_messages() from authenticated;

select cron.schedule(
  'pvt-app-expired-text-message-cleanup',
  '*/10 * * * *',
  'select public.cleanup_expired_text_messages();'
);
