alter table private.push_notification_events drop constraint if exists push_notification_events_event_type_check;
alter table private.push_notification_events add constraint push_notification_events_event_type_check check (event_type in ('chat_message','friend_request','dm_request'));
create or replace function public.claim_push_notification_event(p_event_type text,p_event_id uuid,p_sender_id uuid)
returns boolean language plpgsql security definer set search_path=''
as $$
declare v_claimed boolean:=false;
begin
  if p_event_type not in ('chat_message','friend_request','dm_request') or p_event_id is null or p_sender_id is null then raise exception 'Invalid push event';end if;
  insert into private.push_notification_events(event_type,event_id,sender_id) values(p_event_type,p_event_id,p_sender_id)
  on conflict(event_type,event_id) do nothing returning true into v_claimed;
  return coalesce(v_claimed,false);
end;
$$;
revoke all on function public.claim_push_notification_event(text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.claim_push_notification_event(text,uuid,uuid) to service_role;
