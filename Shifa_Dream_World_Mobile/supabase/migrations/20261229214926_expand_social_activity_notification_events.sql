alter table public.social_notifications drop constraint if exists social_notifications_kind_check;
alter table public.social_notifications add constraint social_notifications_kind_check
  check (kind in ('follow','follow_request','follow_accepted','friend_request','like','comment','comment_reply','story_reaction'));
create or replace function private.notify_social_event()
returns trigger
language plpgsql
security definer
set search_path=''
as $$
declare
  v_actor uuid;
  v_recipient uuid;
  v_kind text;
  v_entity uuid;
  v_post uuid := null;
  v_story uuid := null;
  v_request uuid := null;
begin
  if tg_table_name='social_follows' then
    select r.id into v_request from public.social_follow_requests r
      where r.requester_id=new.follower_id and r.target_id=new.following_id and r.status='accepted'
      order by r.updated_at desc limit 1;
    if v_request is not null then
      v_actor:=new.following_id; v_recipient:=new.follower_id; v_kind:='follow_accepted'; v_entity:=v_request;
    else
      v_actor:=new.follower_id; v_recipient:=new.following_id; v_kind:='follow'; v_entity:=new.following_id;
    end if;
  elsif tg_table_name='social_follow_requests' then
    v_actor:=new.requester_id; v_recipient:=new.target_id; v_kind:='follow_request'; v_entity:=new.id;
    if new.status<>'pending' then return new; end if;
  elsif tg_table_name='friend_requests' then
    v_actor:=new.sender_id; v_recipient:=new.receiver_id; v_kind:='friend_request'; v_entity:=new.id;
    if new.status<>'pending' then return new; end if;
  elsif tg_table_name='social_post_likes' then
    v_actor:=new.user_id; v_post:=new.post_id; v_entity:=new.post_id; v_kind:='like';
    select p.user_id into v_recipient from public.social_posts p where p.id=new.post_id;
  elsif tg_table_name='social_post_comments' then
    v_actor:=new.user_id; v_post:=new.post_id; v_entity:=new.id;
    v_kind:=case when new.parent_comment_id is null then 'comment' else 'comment_reply' end;
    select p.user_id into v_recipient from public.social_posts p where p.id=new.post_id;
  elsif tg_table_name='social_story_reactions' then
    v_actor:=new.user_id; v_story:=new.story_id; v_entity:=new.story_id; v_kind:='story_reaction';
    select s.user_id into v_recipient from public.social_stories s where s.id=new.story_id;
  else
    return new;
  end if;
  if v_actor is null or v_recipient is null or v_actor=v_recipient then return new; end if;
  if exists(select 1 from public.user_blocks b where
    (b.blocker_id=v_actor and b.blocked_id=v_recipient) or
    (b.blocker_id=v_recipient and b.blocked_id=v_actor)) then return new; end if;
  insert into public.social_notifications(recipient_id,actor_id,kind,entity_id,post_id,story_id)
  values(v_recipient,v_actor,v_kind,v_entity,v_post,v_story)
  on conflict(recipient_id,actor_id,kind,entity_id) do nothing;
  return new;
end;
$$;
drop trigger if exists social_notify_friend_request on public.friend_requests;
create trigger social_notify_friend_request after insert on public.friend_requests
for each row execute function private.notify_social_event();
