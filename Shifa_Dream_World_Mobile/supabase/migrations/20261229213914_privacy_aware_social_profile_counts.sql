create or replace function public.get_social_profile_counts(p_user_id uuid)
returns table(follower_count bigint,following_count bigint,post_count bigint)
language plpgsql
security definer
set search_path=''
as $$
declare
  v_uid uuid := auth.uid();
  v_private boolean;
  v_connected boolean := false;
begin
  if v_uid is null then raise exception 'Sign in required'; end if;
  select coalesce(p.is_private,true) into v_private from public.profiles p where p.user_id=p_user_id;
  if not found then return; end if;
  if v_uid=p_user_id then v_connected:=true;
  else
    select exists(select 1 from public.friendships f
      where (f.user_low=v_uid and f.user_high=p_user_id)
         or (f.user_high=v_uid and f.user_low=p_user_id)) into v_connected;
  end if;
  if v_private and not v_connected then return; end if;
  return query
    select
      (select count(*) from public.social_follows f where f.following_id=p_user_id),
      (select count(*) from public.social_follows f where f.follower_id=p_user_id),
      (select count(*) from public.social_posts p where p.user_id=p_user_id and p.is_reel=false);
end;
$$;
revoke all on function public.get_social_profile_counts(uuid) from public,anon;
grant execute on function public.get_social_profile_counts(uuid) to authenticated;
