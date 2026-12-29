
create table if not exists public.internal_rpc_rate_limits (
  user_id uuid not null references auth.users(id) on delete cascade,
  scope text not null,
  window_started_at timestamptz not null default now(),
  request_count integer not null default 0 check (request_count >= 0),
  primary key (user_id, scope)
);
alter table public.internal_rpc_rate_limits enable row level security;
revoke all on table public.internal_rpc_rate_limits from public, anon, authenticated;

create or replace function public.enforce_chat_message_rate_limit()
returns trigger language plpgsql security definer set search_path = ''
as $function$
declare v_recent integer;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.sender_id::text, 741));
  select count(*) into v_recent from public.chat_messages
  where sender_id = new.sender_id and created_at > now() - interval '10 seconds';
  if v_recent >= 12 then
    raise exception 'You are sending messages too quickly. Please wait a few seconds.';
  end if;
  return new;
end;
$function$;

create or replace function public.enforce_friend_request_safety()
returns trigger language plpgsql security definer set search_path = ''
as $function$
declare v_recent integer;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.sender_id::text, 742));
  if exists (
    select 1 from public.user_blocks
    where (blocker_id = new.sender_id and blocked_id = new.receiver_id)
       or (blocker_id = new.receiver_id and blocked_id = new.sender_id)
  ) then
    raise exception 'Friend requests are unavailable between these accounts';
  end if;
  select count(*) into v_recent from public.friend_requests
  where sender_id = new.sender_id and created_at > now() - interval '1 hour';
  if v_recent >= 10 then
    raise exception 'Friend request limit reached. Try again later.';
  end if;
  return new;
end;
$function$;

create or replace function public.search_social_profiles(p_query text)
returns table(user_id uuid, display_name text, username text, avatar_url text)
language plpgsql security definer set search_path = ''
as $function$
declare
  v_uid uuid := auth.uid();
  v_count integer;
  v_query text := btrim(coalesce(p_query, ''));
begin
  if v_uid is null then raise exception 'Sign in required'; end if;
  if length(v_query) < 2 or length(v_query) > 40 then return; end if;

  insert into public.internal_rpc_rate_limits(user_id, scope, window_started_at, request_count)
  values (v_uid, 'social_profile_search', now(), 1)
  on conflict (user_id, scope) do update
  set window_started_at = case
        when public.internal_rpc_rate_limits.window_started_at <= now() - interval '1 minute' then now()
        else public.internal_rpc_rate_limits.window_started_at end,
      request_count = case
        when public.internal_rpc_rate_limits.window_started_at <= now() - interval '1 minute' then 1
        else public.internal_rpc_rate_limits.request_count + 1 end
  returning request_count into v_count;

  if v_count > 30 then
    raise exception 'Search limit reached. Please wait a minute and try again.';
  end if;

  return query
  select
    p.user_id,
    case when not coalesce(p.is_private, true)
      or exists (select 1 from public.friendships f
        where (f.user_low = v_uid and f.user_high = p.user_id)
           or (f.user_high = v_uid and f.user_low = p.user_id))
      or exists (select 1 from public.room_members mine
        join public.room_members peer on peer.room_id = mine.room_id
        where mine.user_id = v_uid and peer.user_id = p.user_id)
      then p.display_name else null end,
    p.username,
    case when not coalesce(p.is_private, true)
      or exists (select 1 from public.friendships f
        where (f.user_low = v_uid and f.user_high = p.user_id)
           or (f.user_high = v_uid and f.user_low = p.user_id))
      or exists (select 1 from public.room_members mine
        join public.room_members peer on peer.room_id = mine.room_id
        where mine.user_id = v_uid and peer.user_id = p.user_id)
      then p.avatar_url else null end
  from public.profiles p
  where p.user_id <> v_uid
    and (p.username ilike '%' || v_query || '%'
      or (not coalesce(p.is_private, true) and p.display_name ilike '%' || v_query || '%'))
  order by case when lower(p.username) = lower(v_query) then 0 else 1 end, p.username
  limit 20;
end;
$function$;

create index if not exists chat_messages_sender_created_idx
  on public.chat_messages (sender_id, created_at desc);
create index if not exists friend_requests_sender_created_idx
  on public.friend_requests (sender_id, created_at desc);

revoke all on function public.enforce_chat_message_rate_limit() from public, anon, authenticated;
revoke all on function public.enforce_friend_request_safety() from public, anon, authenticated;
revoke all on function public.search_social_profiles(text) from public, anon;
grant execute on function public.search_social_profiles(text) to authenticated;
