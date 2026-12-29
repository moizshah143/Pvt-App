create or replace function public.request_social_follow(p_target_id uuid)
returns uuid
language plpgsql
security definer
set search_path=''
as $$
declare
  v_uid uuid := auth.uid();
  v_request_id uuid;
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  if p_target_id is null or p_target_id=v_uid then raise exception 'Invalid follow target'; end if;
  if not exists(select 1 from public.profiles p where p.user_id=p_target_id and coalesce(p.is_private,true)=true) then
    raise exception 'This profile does not require a follow request';
  end if;
  if exists(select 1 from public.user_blocks b where (b.blocker_id=v_uid and b.blocked_id=p_target_id) or (b.blocker_id=p_target_id and b.blocked_id=v_uid)) then
    raise exception 'You cannot request to follow this account';
  end if;
  if exists(select 1 from public.social_follows f where f.follower_id=v_uid and f.following_id=p_target_id) then
    raise exception 'You already follow this account';
  end if;
  insert into public.social_follow_requests(requester_id,target_id)
  values(v_uid,p_target_id)
  on conflict(requester_id,target_id) where status='pending' do nothing
  returning id into v_request_id;
  if v_request_id is null then raise exception 'Follow request already pending'; end if;
  return v_request_id;
end;
$$;
revoke all on function public.request_social_follow(uuid) from public,anon;
grant execute on function public.request_social_follow(uuid) to authenticated;
drop policy if exists "requester asks to follow private profile" on public.social_follow_requests;
revoke insert on public.social_follow_requests from authenticated;
grant select on public.social_follow_requests to authenticated;
