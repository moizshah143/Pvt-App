create table if not exists public.chat_message_requests (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references auth.users(id) on delete cascade,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  initial_message text not null check (char_length(btrim(initial_message)) between 1 and 500),
  status text not null default 'pending' check (status in ('pending','accepted','declined','cancelled')),
  room_id uuid references public.chat_rooms(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chat_message_requests_not_self check (sender_id<>recipient_id)
);
create unique index if not exists chat_message_requests_one_pending_pair
  on public.chat_message_requests(sender_id,recipient_id) where status='pending';
create index if not exists chat_message_requests_recipient_pending
  on public.chat_message_requests(recipient_id,created_at desc) where status='pending';
alter table public.chat_message_requests enable row level security;
revoke all on public.chat_message_requests from anon,authenticated;
grant select on public.chat_message_requests to authenticated;
drop policy if exists "participants read message requests" on public.chat_message_requests;
create policy "participants read message requests" on public.chat_message_requests
for select to authenticated using (sender_id=(select auth.uid()) or recipient_id=(select auth.uid()));
create or replace function public.send_chat_message_request(p_recipient_id uuid,p_message text)
returns uuid
language plpgsql
security definer
set search_path=''
as $$
declare v_uid uuid:=auth.uid();v_id uuid;v_message text:=btrim(coalesce(p_message,''));
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  if p_recipient_id is null or p_recipient_id=v_uid then raise exception 'Invalid recipient'; end if;
  if char_length(v_message)<1 or char_length(v_message)>500 then raise exception 'Message request must be 1–500 characters'; end if;
  if not private.consume_rate_limit(v_uid,'chat_message_request',5,interval '10 minutes') then raise exception 'Too many message requests. Please wait before trying again.'; end if;
  if not exists(select 1 from public.profiles p where p.user_id=p_recipient_id) then raise exception 'Recipient not found'; end if;
  if exists(select 1 from public.user_blocks b where (b.blocker_id=v_uid and b.blocked_id=p_recipient_id) or (b.blocker_id=p_recipient_id and b.blocked_id=v_uid)) then raise exception 'You cannot message this account'; end if;
  if exists(select 1 from public.friendships f where f.user_low=least(v_uid,p_recipient_id) and f.user_high=greatest(v_uid,p_recipient_id)) then raise exception 'You are already friends. Start a chat instead.'; end if;
  if exists(select 1 from public.chat_rooms r where r.room_type='direct' and r.direct_user_low=least(v_uid,p_recipient_id) and r.direct_user_high=greatest(v_uid,p_recipient_id) and r.revoked_at is null) then raise exception 'A direct chat already exists'; end if;
  insert into public.chat_message_requests(sender_id,recipient_id,initial_message) values(v_uid,p_recipient_id,v_message)
  on conflict(sender_id,recipient_id) where status='pending' do nothing returning id into v_id;
  if v_id is null then raise exception 'Message request already pending'; end if;
  return v_id;
end;
$$;
revoke all on function public.send_chat_message_request(uuid,text) from public,anon;
grant execute on function public.send_chat_message_request(uuid,text) to authenticated;
create or replace function public.list_chat_message_requests()
returns table(request_id uuid,sender_id uuid,username text,display_name text,avatar_url text,initial_message text,created_at timestamptz)
language plpgsql security definer set search_path=''
as $$
declare v_uid uuid:=auth.uid();
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  return query select r.id,r.sender_id,p.username,p.display_name,p.avatar_url,r.initial_message,r.created_at
  from public.chat_message_requests r join public.profiles p on p.user_id=r.sender_id
  where r.recipient_id=v_uid and r.status='pending' order by r.created_at desc limit 100;
end;
$$;
revoke all on function public.list_chat_message_requests() from public,anon;
grant execute on function public.list_chat_message_requests() to authenticated;
create or replace function public.review_chat_message_request(p_request_id uuid,p_accept boolean)
returns uuid
language plpgsql security definer set search_path=''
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
  update public.chat_message_requests set status='accepted',room_id=v_room,updated_at=now() where id=p_request_id;
  return v_room;
end;
$$;
revoke all on function public.review_chat_message_request(uuid,boolean) from public,anon;
grant execute on function public.review_chat_message_request(uuid,boolean) to authenticated;
alter table public.social_notifications drop constraint if exists social_notifications_kind_check;
alter table public.social_notifications add constraint social_notifications_kind_check check (kind in ('follow','follow_request','follow_accepted','friend_request','dm_request','like','comment','comment_reply','story_reaction'));
create or replace function private.notify_social_event()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_actor uuid;v_recipient uuid;v_kind text;v_entity uuid;v_post uuid:=null;v_story uuid:=null;v_request uuid:=null;
begin
  if tg_table_name='social_follows' then
    select r.id into v_request from public.social_follow_requests r where r.requester_id=new.follower_id and r.target_id=new.following_id and r.status='accepted' order by r.updated_at desc limit 1;
    if v_request is not null then v_actor:=new.following_id;v_recipient:=new.follower_id;v_kind:='follow_accepted';v_entity:=v_request;
    else v_actor:=new.follower_id;v_recipient:=new.following_id;v_kind:='follow';v_entity:=new.following_id;end if;
  elsif tg_table_name='social_follow_requests' then v_actor:=new.requester_id;v_recipient:=new.target_id;v_kind:='follow_request';v_entity:=new.id;if new.status<>'pending' then return new;end if;
  elsif tg_table_name='friend_requests' then v_actor:=new.sender_id;v_recipient:=new.receiver_id;v_kind:='friend_request';v_entity:=new.id;if new.status<>'pending' then return new;end if;
  elsif tg_table_name='chat_message_requests' then v_actor:=new.sender_id;v_recipient:=new.recipient_id;v_kind:='dm_request';v_entity:=new.id;if new.status<>'pending' then return new;end if;
  elsif tg_table_name='social_post_likes' then v_actor:=new.user_id;v_post:=new.post_id;v_entity:=new.post_id;v_kind:='like';select p.user_id into v_recipient from public.social_posts p where p.id=new.post_id;
  elsif tg_table_name='social_post_comments' then v_actor:=new.user_id;v_post:=new.post_id;v_entity:=new.id;v_kind:=case when new.parent_comment_id is null then 'comment' else 'comment_reply' end;select p.user_id into v_recipient from public.social_posts p where p.id=new.post_id;
  elsif tg_table_name='social_story_reactions' then v_actor:=new.user_id;v_story:=new.story_id;v_entity:=new.story_id;v_kind:='story_reaction';select s.user_id into v_recipient from public.social_stories s where s.id=new.story_id;
  else return new;end if;
  if v_actor is null or v_recipient is null or v_actor=v_recipient then return new;end if;
  if exists(select 1 from public.user_blocks b where (b.blocker_id=v_actor and b.blocked_id=v_recipient) or (b.blocker_id=v_recipient and b.blocked_id=v_actor)) then return new;end if;
  insert into public.social_notifications(recipient_id,actor_id,kind,entity_id,post_id,story_id) values(v_recipient,v_actor,v_kind,v_entity,v_post,v_story) on conflict(recipient_id,actor_id,kind,entity_id) do nothing;
  return new;
end;
$$;
drop trigger if exists social_notify_dm_request on public.chat_message_requests;
create trigger social_notify_dm_request after insert on public.chat_message_requests for each row execute function private.notify_social_event();
