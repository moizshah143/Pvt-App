-- Enforce the existing UI promise: each account can own at most two private invite rooms.
-- The profile-row lock serializes concurrent create requests for the same account.
create or replace function public.create_private_chat_room()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user uuid := auth.uid();
  v_room uuid;
  v_code text;
  v_count integer;
begin
  if v_user is null then
    raise exception 'Authentication required';
  end if;

  perform 1
  from public.profiles
  where user_id = v_user
  for update;

  if not found then
    raise exception 'Account profile is not ready. Please try again.';
  end if;

  select count(*) into v_count
  from public.chat_rooms r
  join public.room_members rm on rm.room_id = r.id
  where r.created_by = v_user
    and r.room_type = 'invite'
    and rm.user_id = v_user
    and rm.role = 'owner';

  if v_count >= 2 then
    raise exception 'You can create up to 2 private rooms.';
  end if;

  v_code := upper(substr(replace(pg_catalog.gen_random_uuid()::text, '-', ''), 1, 16));

  insert into public.chat_rooms(created_by, invite_code, room_type)
  values (v_user, v_code, 'invite')
  returning id into v_room;

  insert into public.room_members(room_id, user_id, role)
  values (v_room, v_user, 'owner');

  return jsonb_build_object('room_id', v_room, 'invite_code', v_code);
end;
$function$;

revoke all on function public.create_private_chat_room() from public, anon;
grant execute on function public.create_private_chat_room() to authenticated;
