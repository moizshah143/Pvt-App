-- Prevent repeated calls to the authenticated push endpoint from re-sending the same event.
create table if not exists private.push_notification_events (
  event_type text not null check (event_type in ('chat_message','friend_request')),
  event_id uuid not null,
  sender_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (event_type,event_id)
);

create index if not exists push_notification_events_created_at_idx
  on private.push_notification_events(created_at);

alter table private.push_notification_events enable row level security;
revoke all on private.push_notification_events from public, anon, authenticated;
grant usage on schema private to service_role;

create or replace function public.claim_push_notification_event(
  p_event_type text,
  p_event_id uuid,
  p_sender_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_claimed boolean := false;
begin
  if coalesce(auth.role(),'') <> 'service_role' then
    raise exception 'Service role required' using errcode = '42501';
  end if;
  if p_event_type not in ('chat_message','friend_request')
     or p_event_id is null
     or p_sender_id is null then
    raise exception 'Invalid push event';
  end if;

  insert into private.push_notification_events(event_type,event_id,sender_id)
  values (p_event_type,p_event_id,p_sender_id)
  on conflict (event_type,event_id) do nothing
  returning true into v_claimed;

  return coalesce(v_claimed,false);
end;
$function$;

revoke all on function public.claim_push_notification_event(text,uuid,uuid) from public, anon, authenticated;
grant execute on function public.claim_push_notification_event(text,uuid,uuid) to service_role;
