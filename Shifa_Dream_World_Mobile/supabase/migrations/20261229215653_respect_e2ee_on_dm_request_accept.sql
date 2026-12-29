create or replace function public.review_chat_message_request(p_request_id uuid,p_accept boolean)
returns uuid language plpgsql security definer set search_path=''
as $$
declare v_uid uuid:=auth.uid();v_request public.chat_message_requests%rowtype;v_low uuid;v_high uuid;v_room uuid;v_code text;
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  select * into v_request from public.chat_message_requests where id=p_request_id and recipient_id=v_uid and status='pending' for update;
  if not found then raise exception 'Message request not found or already reviewed'; end if;
  if not p_accept then update public.chat_message_requests set status='declined',updated_at=now() where id=p_request_id;return null;end if;
  if exists(select 1 from public.user_blocks b where (b.blocker_id=v_uid and b.blocked_id=v_request.sender_id) or (b.blocker_id=v_request.sender_id and b.blocked_id=v_uid)) then raise exception 'This account is blocked; the request cannot be accepted';end if;
  v_low:=least(v_uid,v_request.sender_id);v_high:=greatest(v_uid,v_request.sender_id);
  select id into v_room from public.chat_rooms where room_type='direct' and direct_user_low=v_low and direct_user_high=v_high and revoked_at is null limit 1;
  if v_room is null then
    v_code:=upper(substr(replace(gen_random_uuid()::text,'-',''),1,16));
    insert into public.chat_rooms(created_by,invite_code,room_type,direct_user_low,direct_user_high) values(v_uid,v_code,'direct',v_low,v_high)
    on conflict(direct_user_low,direct_user_high) where room_type='direct' do update set revoked_at=null returning id into v_room;
  end if;
  insert into public.room_members(room_id,user_id,role) values(v_room,v_low,case when v_low=v_uid then 'owner' else 'member' end),(v_room,v_high,case when v_high=v_uid then 'owner' else 'member' end) on conflict(room_id,user_id) do nothing;
  if not exists(select 1 from public.chat_room_encryption e where e.room_id=v_room and e.enabled) then
    insert into public.chat_messages(room_id,sender_id,body) values(v_room,v_request.sender_id,v_request.initial_message);
  end if;
  update public.chat_message_requests set status='accepted',room_id=v_room,updated_at=now() where id=p_request_id;
  return v_room;
end;
$$;
revoke all on function public.review_chat_message_request(uuid,boolean) from public,anon;
grant execute on function public.review_chat_message_request(uuid,boolean) to authenticated;
