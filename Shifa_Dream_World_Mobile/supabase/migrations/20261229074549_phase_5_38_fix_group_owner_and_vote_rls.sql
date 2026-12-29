-- Phase 5.38: keep group ownership operations aligned with transferable room_members.role.
-- Also ensure members can edit their own poll vote and reminder rows without changing ownership.

create or replace function public.add_group_chat_members(p_room_id uuid, p_friend_ids uuid[])
returns integer
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_user uuid := auth.uid();
  v_friend uuid;
  v_ids uuid[];
  v_added integer := 0;
  v_total integer;
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  if not exists (
    select 1 from public.chat_rooms r
    join public.room_members rm on rm.room_id = r.id
    where r.id = p_room_id and r.room_type = 'group'
      and rm.user_id = v_user and rm.role = 'owner'
  ) then raise exception 'Only the current group owner can add members'; end if;

  select coalesce(array_agg(distinct x), array[]::uuid[]) into v_ids
  from unnest(coalesce(p_friend_ids, array[]::uuid[])) as t(x)
  where x is not null and x <> v_user;
  if cardinality(v_ids) = 0 then raise exception 'Select at least one friend'; end if;

  foreach v_friend in array v_ids loop
    if not exists (
      select 1 from public.friendships f
      where f.user_low = least(v_user, v_friend)
        and f.user_high = greatest(v_user, v_friend)
    ) then raise exception 'You can add only your approved friends'; end if;
    if exists (select 1 from public.room_members where room_id = p_room_id and user_id = v_friend) then continue; end if;
    select count(*) into v_total from public.room_members where room_id = p_room_id;
    if v_total >= 20 then raise exception 'Group is full (20 members maximum)'; end if;
    insert into public.room_members(room_id, user_id, role)
    values (p_room_id, v_friend, 'member')
    on conflict (room_id, user_id) do nothing;
    if found then v_added := v_added + 1; end if;
  end loop;
  return v_added;
end;
$function$;

create or replace function public.delete_group_chat(p_room_id uuid)
returns void language plpgsql security definer set search_path to ''
as $function$
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if not exists (
    select 1 from public.room_members rm join public.chat_rooms r on r.id = rm.room_id
    where rm.room_id = p_room_id and rm.user_id = auth.uid() and rm.role = 'owner' and r.room_type = 'group'
  ) then raise exception 'Only the current group owner can delete this group'; end if;
  delete from public.chat_rooms where id = p_room_id and room_type = 'group';
  if not found then raise exception 'Group not found'; end if;
end;
$function$;

create or replace function public.leave_group_chat(p_room_id uuid)
returns void language plpgsql security definer set search_path to ''
as $function$
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if exists (
    select 1 from public.room_members rm join public.chat_rooms r on r.id = rm.room_id
    where rm.room_id = p_room_id and rm.user_id = auth.uid() and rm.role = 'owner' and r.room_type = 'group'
  ) then raise exception 'Group owner cannot leave. Transfer ownership first.'; end if;
  delete from public.room_members rm using public.chat_rooms r
  where rm.room_id = p_room_id and rm.user_id = auth.uid() and r.id = rm.room_id and r.room_type = 'group';
  if not found then raise exception 'Group membership required'; end if;
end;
$function$;

create or replace function public.rename_group_chat(p_room_id uuid, p_name text)
returns void language plpgsql security definer set search_path to ''
as $function$
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if length(trim(coalesce(p_name, ''))) < 2 or length(trim(p_name)) > 40 then raise exception 'Group name must be 2 to 40 characters'; end if;
  if not exists (
    select 1 from public.room_members rm join public.chat_rooms r on r.id = rm.room_id
    where rm.room_id = p_room_id and rm.user_id = auth.uid() and rm.role = 'owner' and r.room_type = 'group'
  ) then raise exception 'Only the current group owner can rename this group'; end if;
  update public.chat_rooms set group_name = trim(p_name) where id = p_room_id and room_type = 'group';
end;
$function$;

create or replace function public.set_group_avatar(p_room_id uuid, p_avatar_path text)
returns void language plpgsql security definer set search_path to ''
as $function$
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if p_avatar_path is null
     or array_length(string_to_array(p_avatar_path, '/'), 1) <> 3
     or split_part(p_avatar_path, '/', 1) <> auth.uid()::text
     or split_part(p_avatar_path, '/', 2) <> 'groups'
     or split_part(p_avatar_path, '/', 3) not like p_room_id::text || '.%'
     or not (right(p_avatar_path, 4) in ('.jpg', '.png') or right(p_avatar_path, 5) = '.webp') then
    raise exception 'Invalid group avatar path';
  end if;
  if not exists (
    select 1 from public.room_members rm join public.chat_rooms r on r.id = rm.room_id
    where rm.room_id = p_room_id and rm.user_id = auth.uid() and rm.role = 'owner' and r.room_type = 'group'
  ) then raise exception 'Only the current group owner can change the group photo'; end if;
  update public.chat_rooms set group_avatar_path = p_avatar_path where id = p_room_id and room_type = 'group';
end;
$function$;

drop policy if exists "Members change own poll vote" on public.chat_group_item_votes;
create policy "Members change own poll vote" on public.chat_group_item_votes
for update to authenticated
using (
  user_id = (select auth.uid())
  and exists (select 1 from public.room_members rm where rm.room_id = chat_group_item_votes.room_id and rm.user_id = (select auth.uid()))
)
with check (
  user_id = (select auth.uid())
  and exists (select 1 from public.room_members rm where rm.room_id = chat_group_item_votes.room_id and rm.user_id = (select auth.uid()))
  and exists (
    select 1 from public.chat_group_items gi
    where gi.id = chat_group_item_votes.item_id and gi.room_id = chat_group_item_votes.room_id
      and gi.item_type = 'poll' and gi.options ? chat_group_item_votes.choice
  )
);

drop policy if exists "Users update own message reminders" on public.chat_message_reminders;
create policy "Users update own message reminders" on public.chat_message_reminders
for update to authenticated
using (
  user_id = (select auth.uid())
  and private.is_private_chat_member(room_id)
  and exists (select 1 from public.chat_messages m where m.id = chat_message_reminders.message_id and m.room_id = chat_message_reminders.room_id)
)
with check (
  user_id = (select auth.uid())
  and private.is_private_chat_member(room_id)
  and exists (select 1 from public.chat_messages m where m.id = chat_message_reminders.message_id and m.room_id = chat_message_reminders.room_id)
);
