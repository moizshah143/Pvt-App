create or replace function public.get_social_profile_preview(p_username text)
returns table(user_id uuid,username text,display_name text,avatar_url text,bio text,is_private boolean)
language plpgsql
security definer
set search_path=''
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles%rowtype;
  v_connected boolean := false;
begin
  if v_uid is null then raise exception 'Sign in required'; end if;
  if length(btrim(coalesce(p_username,''))) < 3 or length(p_username)>24 then return; end if;
  select * into v_profile from public.profiles p where lower(p.username)=lower(btrim(p_username));
  if not found then return; end if;
  if v_profile.user_id=v_uid then v_connected:=true;
  else
    select exists(
      select 1 from public.friendships f
      where (f.user_low=v_uid and f.user_high=v_profile.user_id)
         or (f.user_high=v_uid and f.user_low=v_profile.user_id)
    ) into v_connected;
    if exists(select 1 from public.user_blocks b where (b.blocker_id=v_uid and b.blocked_id=v_profile.user_id) or (b.blocker_id=v_profile.user_id and b.blocked_id=v_uid)) then return; end if;
  end if;
  return query select v_profile.user_id,v_profile.username,
    case when not coalesce(v_profile.is_private,true) or v_connected then v_profile.display_name else null end,
    case when not coalesce(v_profile.is_private,true) or v_connected then v_profile.avatar_url else null end,
    case when not coalesce(v_profile.is_private,true) or v_connected then v_profile.bio else null end,
    coalesce(v_profile.is_private,true);
end;
$$;
revoke all on function public.get_social_profile_preview(text) from public,anon;
grant execute on function public.get_social_profile_preview(text) to authenticated;
