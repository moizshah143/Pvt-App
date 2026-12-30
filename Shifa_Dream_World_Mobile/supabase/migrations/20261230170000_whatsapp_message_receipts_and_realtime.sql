-- WhatsApp-style per-message delivery/read receipts; additive and non-destructive.
create table if not exists public.chat_message_receipts (
  message_id uuid not null references public.chat_messages(id) on delete cascade,
  room_id uuid not null references public.chat_rooms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  delivered_at timestamptz,
  read_at timestamptz,
  primary key (message_id, user_id),
  constraint chat_message_receipts_message_room_fk
    foreign key (message_id, room_id)
    references public.chat_messages(id, room_id) on delete cascade,
  constraint chat_message_receipts_read_after_delivery
    check (read_at is null or delivered_at is not null)
);

create index if not exists chat_messages_room_created_desc_idx
  on public.chat_messages (room_id, created_at desc);
create index if not exists chat_messages_room_unread_idx
  on public.chat_messages (room_id, sender_id, created_at)
  where deleted_at is null;
create index if not exists chat_message_receipts_user_room_idx
  on public.chat_message_receipts (user_id, room_id, delivered_at, read_at);
create index if not exists social_stories_active_owner_idx
  on public.social_stories (user_id, expires_at desc);
create index if not exists social_story_replies_story_created_idx
  on public.social_story_replies (story_id, created_at);

alter table public.chat_message_receipts enable row level security;

drop policy if exists "Users read receipts for their messages or own device" on public.chat_message_receipts;
create policy "Users read receipts for their messages or own device"
on public.chat_message_receipts for select to authenticated
using (
  user_id = (select auth.uid())
  or exists (
    select 1 from public.chat_messages m
    where m.id = chat_message_receipts.message_id
      and m.sender_id = (select auth.uid())
  )
);

revoke all on public.chat_message_receipts from anon, authenticated;
grant select on public.chat_message_receipts to authenticated;

create or replace function public.mark_private_chat_delivered(p_room_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if not exists (
    select 1 from public.room_members rm
    where rm.room_id = p_room_id and rm.user_id = v_user_id
  ) then raise exception 'Room membership required'; end if;

  insert into public.chat_message_receipts (message_id, room_id, user_id, delivered_at)
  select m.id, m.room_id, v_user_id, now()
  from public.chat_messages m
  where m.room_id = p_room_id
    and m.sender_id <> v_user_id
    and m.deleted_at is null
    and (m.expires_at is null or m.expires_at > now())
  on conflict (message_id, user_id) do update
    set delivered_at = coalesce(public.chat_message_receipts.delivered_at, excluded.delivered_at);
end;
$function$;

revoke all on function public.mark_private_chat_delivered(uuid) from public, anon;
grant execute on function public.mark_private_chat_delivered(uuid) to authenticated;

create or replace function public.mark_private_chat_read(p_room_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_read_enabled boolean := true;
  v_now timestamptz := now();
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if not exists (
    select 1 from public.room_members rm
    where rm.room_id = p_room_id and rm.user_id = v_user_id
  ) then raise exception 'Room membership required'; end if;

  select coalesce(s.read_receipts_enabled, true)
    into v_read_enabled
  from public.user_privacy_settings s
  where s.user_id = v_user_id;

  insert into public.chat_message_receipts (message_id, room_id, user_id, delivered_at, read_at)
  select m.id, m.room_id, v_user_id, v_now, case when v_read_enabled then v_now else null end
  from public.chat_messages m
  where m.room_id = p_room_id
    and m.sender_id <> v_user_id
    and m.deleted_at is null
    and (m.expires_at is null or m.expires_at > v_now)
  on conflict (message_id, user_id) do update
    set delivered_at = coalesce(public.chat_message_receipts.delivered_at, excluded.delivered_at),
        read_at = case when v_read_enabled
          then coalesce(public.chat_message_receipts.read_at, excluded.read_at)
          else null end;

  update public.room_members
  set last_read_at = v_now,
      last_receipt_at = case when v_read_enabled then v_now else null end
  where room_id = p_room_id and user_id = v_user_id;
end;
$function$;

revoke all on function public.mark_private_chat_read(uuid) from public, anon;
grant execute on function public.mark_private_chat_read(uuid) to authenticated;

do $publication$
declare v_table text;
begin
  foreach v_table in array array['chat_message_receipts','chat_rooms','social_stories','social_story_replies']
  loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = v_table
    ) then
      execute format('alter publication supabase_realtime add table public.%I', v_table);
    end if;
  end loop;
end;
$publication$;
