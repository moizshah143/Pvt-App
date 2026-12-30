create or replace function public.list_my_social_follow_list(p_type text)
returns table (
  user_id uuid,
  display_name text,
  username text,
  avatar_url text,
  created_at timestamptz,
  is_private boolean
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Sign in required';
  end if;
  if p_type not in ('followers', 'following') then
    raise exception 'Invalid follow list type';
  end if;

  return query
  select
    p.user_id,
    case when coalesce(p.is_private, true) and not exists (
      select 1 from public.friendships f
      where (f.user_low = v_uid and f.user_high = p.user_id)
         or (f.user_high = v_uid and f.user_low = p.user_id)
    ) then 'Private account'::text else coalesce(p.display_name, p.username, 'Pvt App member') end,
    p.username,
    case when coalesce(p.is_private, true) and not exists (
      select 1 from public.friendships f
      where (f.user_low = v_uid and f.user_high = p.user_id)
         or (f.user_high = v_uid and f.user_low = p.user_id)
    ) then null::text else p.avatar_url end,
    sf.created_at,
    coalesce(p.is_private, true)
  from public.social_follows sf
  join public.profiles p
    on p.user_id = case when p_type = 'following' then sf.following_id else sf.follower_id end
  where (p_type = 'following' and sf.follower_id = v_uid)
     or (p_type = 'followers' and sf.following_id = v_uid)
  order by sf.created_at desc;
end;
$$;

revoke all on function public.list_my_social_follow_list(text) from public, anon;
grant execute on function public.list_my_social_follow_list(text) to authenticated;
