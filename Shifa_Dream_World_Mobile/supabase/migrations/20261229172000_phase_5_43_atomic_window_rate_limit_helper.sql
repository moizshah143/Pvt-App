create or replace function private.consume_rate_limit(
  p_user_id uuid,
  p_scope text,
  p_limit integer,
  p_window interval
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare v_count integer;
begin
  if p_user_id is null or p_scope is null or p_limit < 1 or p_window <= interval '0 seconds' then
    return false;
  end if;
  insert into private.internal_rpc_rate_limits(user_id, scope, window_started_at, request_count)
  values (p_user_id, p_scope, now(), 1)
  on conflict (user_id, scope) do update
  set window_started_at = case
        when private.internal_rpc_rate_limits.window_started_at <= now() - p_window then now()
        else private.internal_rpc_rate_limits.window_started_at end,
      request_count = case
        when private.internal_rpc_rate_limits.window_started_at <= now() - p_window then 1
        else private.internal_rpc_rate_limits.request_count + 1 end
  returning request_count into v_count;
  return v_count <= p_limit;
end;
$function$;
revoke all on function private.consume_rate_limit(uuid, text, integer, interval) from public, anon, authenticated;

create or replace function public.enforce_chat_message_rate_limit()
returns trigger language plpgsql security definer set search_path = ''
as $function$
begin
  if not private.consume_rate_limit(new.sender_id, 'chat_message', 12, interval '10 seconds') then
    raise exception 'You are sending messages too quickly. Please wait a few seconds.';
  end if;
  return new;
end;
$function$;

create or replace function public.enforce_friend_request_safety()
returns trigger language plpgsql security definer set search_path = ''
as $function$
begin
  if exists (
    select 1 from public.user_blocks
    where (blocker_id = new.sender_id and blocked_id = new.receiver_id)
       or (blocker_id = new.receiver_id and blocked_id = new.sender_id)
  ) then
    raise exception 'Friend requests are unavailable between these accounts';
  end if;
  if not private.consume_rate_limit(new.sender_id, 'friend_request', 10, interval '1 hour') then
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
  v_query text := btrim(coalesce(p_query, ''));
begin
  if v_uid is null then raise exception 'Sign in required'; end if;
  if length(v_query) < 2 or length(v_query) > 40 then return; end if;
  if not private.consume_rate_limit(v_uid, 'social_profile_search', 30, interval '1 minute') then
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

drop index if exists public.chat_messages_sender_created_idx;
drop index if exists public.friend_requests_sender_created_idx;
