drop policy if exists "Users can read own and room member profiles" on public.profiles;
create policy "Users can read profiles by privacy"
on public.profiles for select to authenticated
using (
  user_id = (select auth.uid())
  or exists (
    select 1 from public.room_members mine
    join public.room_members peer on peer.room_id = mine.room_id
    where mine.user_id = (select auth.uid()) and peer.user_id = profiles.user_id
  )
  or exists (
    select 1 from public.friendships f
    where (f.user_low = (select auth.uid()) and f.user_high = profiles.user_id)
       or (f.user_high = (select auth.uid()) and f.user_low = profiles.user_id)
  )
  or (coalesce(is_private, true) = false and (select auth.uid()) is not null)
);

create or replace function public.search_social_profiles(p_query text)
returns table(user_id uuid, display_name text, username text, avatar_url text)
language sql security definer set search_path to ''
as $function$
  select p.user_id,
    case when not coalesce(p.is_private, true)
      or exists (select 1 from public.friendships f where
        (f.user_low = auth.uid() and f.user_high = p.user_id) or
        (f.user_high = auth.uid() and f.user_low = p.user_id))
      or exists (select 1 from public.room_members mine
        join public.room_members peer on peer.room_id = mine.room_id
        where mine.user_id = auth.uid() and peer.user_id = p.user_id)
      then p.display_name else null end,
    p.username,
    case when not coalesce(p.is_private, true)
      or exists (select 1 from public.friendships f where
        (f.user_low = auth.uid() and f.user_high = p.user_id) or
        (f.user_high = auth.uid() and f.user_low = p.user_id))
      or exists (select 1 from public.room_members mine
        join public.room_members peer on peer.room_id = mine.room_id
        where mine.user_id = auth.uid() and peer.user_id = p.user_id)
      then p.avatar_url else null end
  from public.profiles p
  where auth.uid() is not null and p.user_id <> auth.uid()
    and length(btrim(coalesce(p_query, ''))) >= 2
    and (p.username ilike '%' || btrim(p_query) || '%'
      or (not coalesce(p.is_private, true) and p.display_name ilike '%' || btrim(p_query) || '%'))
  order by case when lower(p.username) = lower(btrim(p_query)) then 0 else 1 end, p.username
  limit 20;
$function$;
