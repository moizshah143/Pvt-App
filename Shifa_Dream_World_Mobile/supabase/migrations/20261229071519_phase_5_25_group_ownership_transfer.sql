create or replace function public.transfer_group_ownership(p_room_id uuid,p_target_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if p_target_user_id = auth.uid() then
    raise exception 'You are already the owner';
  end if;
  if not exists (
    select 1 from public.room_members
    where room_id=p_room_id and user_id=auth.uid() and role='owner'
  ) then
    raise exception 'Only the current group owner can transfer ownership';
  end if;
  if not exists (
    select 1 from public.room_members
    where room_id=p_room_id and user_id=p_target_user_id and role='member'
  ) then
    raise exception 'Target must be an existing group member';
  end if;
  update public.room_members set role='member'
  where room_id=p_room_id and user_id=auth.uid() and role='owner';
  update public.room_members set role='owner'
  where room_id=p_room_id and user_id=p_target_user_id and role='member';
end;
$$;
revoke all on function public.transfer_group_ownership(uuid,uuid) from public,anon;
grant execute on function public.transfer_group_ownership(uuid,uuid) to authenticated;