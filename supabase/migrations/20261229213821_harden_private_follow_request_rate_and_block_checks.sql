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
  if not private.consume_rate_limit(v_uid,'social_follow_request',12,interval '10 minutes') then
    raise exception 'Too many follow requests. Please wait before trying again.';
  end if;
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
create or replace function public.review_social_follow_request(p_request_id uuid,p_accept boolean)
returns void
language plpgsql
security definer
set search_path=''
as $$
declare
  v_uid uuid := auth.uid();
  v_request public.social_follow_requests%rowtype;
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  select * into v_request
  from public.social_follow_requests
  where id=p_request_id and target_id=v_uid and status='pending'
  for update;
  if not found then raise exception 'Follow request not found or already reviewed'; end if;
  if p_accept and exists(select 1 from public.user_blocks b where (b.blocker_id=v_uid and b.blocked_id=v_request.requester_id) or (b.blocker_id=v_request.requester_id and b.blocked_id=v_uid)) then
    raise exception 'This account is blocked; the request cannot be accepted';
  end if;
  update public.social_follow_requests
  set status=case when p_accept then 'accepted' else 'rejected' end,updated_at=now()
  where id=p_request_id;
  if p_accept then
    insert into public.social_follows(follower_id,following_id)
    values(v_request.requester_id,v_request.target_id)
    on conflict(follower_id,following_id) do nothing;
  end if;
end;
$$;
revoke all on function public.request_social_follow(uuid) from public,anon;
grant execute on function public.request_social_follow(uuid) to authenticated;
revoke all on function public.review_social_follow_request(uuid,boolean) from public,anon;
grant execute on function public.review_social_follow_request(uuid,boolean) to authenticated;
