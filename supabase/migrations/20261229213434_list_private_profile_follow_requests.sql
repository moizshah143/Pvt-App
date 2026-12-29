create or replace function public.list_social_follow_requests()
returns table(request_id uuid,requester_id uuid,username text,display_name text,avatar_url text,created_at timestamptz)
language plpgsql
security definer
set search_path=''
as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  return query
  select r.id,r.requester_id,p.username,p.display_name,p.avatar_url,r.created_at
  from public.social_follow_requests r
  join public.profiles p on p.user_id=r.requester_id
  where r.target_id=v_uid and r.status='pending'
  order by r.created_at desc
  limit 100;
end;
$$;
revoke all on function public.list_social_follow_requests() from public,anon;
grant execute on function public.list_social_follow_requests() to authenticated;
