create table if not exists public.social_notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references auth.users(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  kind text not null check (kind in ('follow','follow_request','like','comment','comment_reply','story_reaction')),
  entity_id uuid not null,
  post_id uuid references public.social_posts(id) on delete cascade,
  story_id uuid references public.social_stories(id) on delete cascade,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  constraint social_notifications_not_self check (actor_id is null or recipient_id<>actor_id)
);
create unique index if not exists social_notifications_dedupe_idx
  on public.social_notifications(recipient_id,actor_id,kind,entity_id);
create index if not exists social_notifications_unread_idx
  on public.social_notifications(recipient_id,created_at desc) where read_at is null;
alter table public.social_notifications enable row level security;
revoke all on public.social_notifications from anon,authenticated;
grant select,update(read_at) on public.social_notifications to authenticated;
drop policy if exists "users read own social notifications" on public.social_notifications;
create policy "users read own social notifications" on public.social_notifications
for select to authenticated using (recipient_id=(select auth.uid()));
drop policy if exists "users mark own social notifications read" on public.social_notifications;
create policy "users mark own social notifications read" on public.social_notifications
for update to authenticated using (recipient_id=(select auth.uid()))
with check (recipient_id=(select auth.uid()));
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
begin
  if tg_table_name='social_follows' then
    v_actor:=new.follower_id; v_recipient:=new.following_id; v_kind:='follow'; v_entity:=new.following_id;
  elsif tg_table_name='social_follow_requests' then
    v_actor:=new.requester_id; v_recipient:=new.target_id; v_kind:='follow_request'; v_entity:=new.id;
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
revoke all on function private.notify_social_event() from public,anon,authenticated;
drop trigger if exists social_notify_follow on public.social_follows;
create trigger social_notify_follow after insert on public.social_follows
for each row execute function private.notify_social_event();
drop trigger if exists social_notify_follow_request on public.social_follow_requests;
create trigger social_notify_follow_request after insert on public.social_follow_requests
for each row execute function private.notify_social_event();
drop trigger if exists social_notify_post_like on public.social_post_likes;
create trigger social_notify_post_like after insert on public.social_post_likes
for each row execute function private.notify_social_event();
drop trigger if exists social_notify_post_comment on public.social_post_comments;
create trigger social_notify_post_comment after insert on public.social_post_comments
for each row execute function private.notify_social_event();
drop trigger if exists social_notify_story_reaction on public.social_story_reactions;
create trigger social_notify_story_reaction after insert on public.social_story_reactions
for each row execute function private.notify_social_event();
create or replace function public.list_social_notifications()
returns table(id uuid,actor_id uuid,actor_username text,actor_display_name text,actor_avatar_url text,kind text,entity_id uuid,post_id uuid,story_id uuid,created_at timestamptz,read_at timestamptz)
language plpgsql
security definer
set search_path=''
as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Sign in required'; end if;
  return query
  select n.id,n.actor_id,p.username,p.display_name,p.avatar_url,n.kind,n.entity_id,n.post_id,n.story_id,n.created_at,n.read_at
  from public.social_notifications n
  left join public.profiles p on p.user_id=n.actor_id
  where n.recipient_id=v_uid
  order by n.created_at desc
  limit 60;
end;
$$;
revoke all on function public.list_social_notifications() from public,anon;
grant execute on function public.list_social_notifications() to authenticated;
create or replace function public.mark_social_notifications_read()
returns void
language plpgsql
security definer
set search_path=''
as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Sign in required'; end if;
  update public.social_notifications set read_at=now()
  where recipient_id=v_uid and read_at is null;
end;
$$;
revoke all on function public.mark_social_notifications_read() from public,anon;
grant execute on function public.mark_social_notifications_read() to authenticated;
