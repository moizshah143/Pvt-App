-- Pvt App Phase 5.7: disappearing messages and view-once images.
alter table public.chat_rooms
  add column if not exists message_retention_seconds integer not null default 0
  check (message_retention_seconds in (0,60,3600,86400,604800));

alter table public.chat_messages
  add column if not exists expires_at timestamptz,
  add column if not exists view_once boolean not null default false;

create index if not exists chat_messages_expires_at_idx
  on public.chat_messages(expires_at) where expires_at is not null;

create table if not exists public.chat_message_views (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.chat_messages(id) on delete cascade,
  room_id uuid not null references public.chat_rooms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  viewed_at timestamptz not null default now(),
  unique(message_id,user_id)
);
create index if not exists chat_message_views_room_user_idx
  on public.chat_message_views(room_id,user_id);

alter table public.chat_message_views enable row level security;
drop policy if exists "Members read own and sent view-once receipts" on public.chat_message_views;
create policy "Members read own and sent view-once receipts"
on public.chat_message_views for select to authenticated
using (
  user_id=(select auth.uid())
  or exists(
    select 1 from public.chat_messages m
    where m.id=chat_message_views.message_id
      and m.sender_id=(select auth.uid())
      and m.room_id=chat_message_views.room_id
  )
);
grant select on public.chat_message_views to authenticated;
grant insert on public.chat_message_views to authenticated;
drop policy if exists "Members claim view-once messages once" on public.chat_message_views;
create policy "Members claim view-once messages once"
on public.chat_message_views for insert to authenticated
with check (
  user_id=(select auth.uid())
  and exists(select 1 from public.room_members rm where rm.room_id=chat_message_views.room_id and rm.user_id=(select auth.uid()))
  and exists(
    select 1 from public.chat_messages m
    where m.id=chat_message_views.message_id and m.room_id=chat_message_views.room_id
      and m.view_once=true and m.image_path is not null and m.deleted_at is null
      and (m.expires_at is null or m.expires_at>now()) and m.sender_id<>(select auth.uid())
  )
);

create or replace function public.set_room_message_retention(p_room_id uuid,p_seconds integer)
returns void language plpgsql security definer set search_path=''
as $$
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if p_seconds not in (0,60,3600,86400,604800) then raise exception 'Invalid message retention period'; end if;
  if not exists(select 1 from public.room_members rm where rm.room_id=p_room_id and rm.user_id=auth.uid()) then
    raise exception 'You are not a member of this room';
  end if;
  update public.chat_rooms set message_retention_seconds=p_seconds where id=p_room_id;
  if not found then raise exception 'Room not found'; end if;
end; $$;

create or replace function public.apply_message_retention()
returns trigger language plpgsql set search_path=''
as $$
declare v_seconds integer;
begin
  select message_retention_seconds into v_seconds
  from public.chat_rooms where id=new.room_id;
  if coalesce(v_seconds,0)>0 then
    new.expires_at:=now()+make_interval(secs=>v_seconds);
  else
    new.expires_at:=null;
  end if;
  if new.view_once and new.image_path is null then
    raise exception 'View once is currently supported for image messages only';
  end if;
  return new;
end; $$;
drop trigger if exists chat_messages_apply_retention on public.chat_messages;
create trigger chat_messages_apply_retention
before insert on public.chat_messages
for each row execute function public.apply_message_retention();

create or replace function public.claim_view_once_message(p_message_id uuid)
returns boolean language plpgsql set search_path=''
as $$
declare v_room uuid; v_sender uuid; v_path text; v_once boolean; v_expiry timestamptz; v_rows integer;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select room_id,sender_id,image_path,view_once,expires_at
    into v_room,v_sender,v_path,v_once,v_expiry
  from public.chat_messages
  where id=p_message_id and deleted_at is null
  for update;
  if not found then raise exception 'Message is unavailable'; end if;
  if not exists(select 1 from public.room_members rm where rm.room_id=v_room and rm.user_id=auth.uid()) then
    raise exception 'You are not a member of this room';
  end if;
  if not v_once or v_path is null then raise exception 'This is not a view-once image'; end if;
  if v_expiry is not null and v_expiry<=now() then raise exception 'This message has expired'; end if;
  if v_sender=auth.uid() then raise exception 'Sender can view their own sent image directly'; end if;
  insert into public.chat_message_views(message_id,room_id,user_id)
  values(p_message_id,v_room,auth.uid())
  on conflict(message_id,user_id) do nothing;
  get diagnostics v_rows=row_count;
  return v_rows=1;
end; $$;

revoke all on function public.set_room_message_retention(uuid,integer) from public,anon;
revoke all on function public.claim_view_once_message(uuid) from public,anon;
grant execute on function public.set_room_message_retention(uuid,integer) to authenticated;
grant execute on function public.claim_view_once_message(uuid) to authenticated;

do $$
begin
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='chat_message_views') then
    alter publication supabase_realtime add table public.chat_message_views;
  end if;
end $$;

-- Restrict private image reads: view-once media requires a successful claim,
-- and expired or soft-deleted media is no longer eligible for signed URLs.
drop policy if exists "Room members can view chat images" on storage.objects;
create policy "Room members can view chat images"
on storage.objects for select to authenticated
using (
  case
    when bucket_id='chat-images'
      and split_part(name,'/',1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then private.is_private_chat_member(split_part(name,'/',1)::uuid)
      and exists(
        select 1 from public.chat_messages m
        where m.room_id=split_part(storage.objects.name,'/',1)::uuid
          and m.image_path=storage.objects.name
          and m.deleted_at is null
          and (m.expires_at is null or m.expires_at>now())
          and (
            not m.view_once
            or m.sender_id=(select auth.uid())
            or exists(select 1 from public.chat_message_views v where v.message_id=m.id and v.user_id=(select auth.uid()) and v.viewed_at>now()-interval '45 seconds')
          )
      )
    else false
  end
);

create or replace function public.protect_message_privacy_fields()
returns trigger language plpgsql set search_path=''
as $$
begin
  if new.expires_at is distinct from old.expires_at then
    raise exception 'Message expiry cannot be changed after sending';
  end if;
  if new.view_once is distinct from old.view_once then
    raise exception 'View-once setting cannot be changed after sending';
  end if;
  if old.view_once and new.image_path is distinct from old.image_path and new.deleted_at is null then
    raise exception 'View-once media cannot be replaced';
  end if;
  return new;
end; $$;
drop trigger if exists chat_messages_protect_privacy on public.chat_messages;
create trigger chat_messages_protect_privacy
before update on public.chat_messages
for each row execute function public.protect_message_privacy_fields();
