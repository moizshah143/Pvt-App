
drop policy if exists "Friends can read visible online presence" on realtime.messages;
create policy "Friends can read visible online presence" on realtime.messages
for select to authenticated using (
  realtime.messages.extension = 'presence'
  and exists (
    select 1 from public.user_privacy_settings s
    where s.user_id = case
      when (select realtime.topic()) ~ '^pvt-presence:[0-9a-fA-F-]{36}$'
      then split_part((select realtime.topic()), ':', 2)::uuid
      else null::uuid
    end
    and (
      s.user_id = (select auth.uid())
      or s.online_status_visibility = 'everyone'
      or (s.online_status_visibility = 'friends' and exists (
        select 1 from public.friendships f
        where f.user_low = least((select auth.uid()), s.user_id)
          and f.user_high = greatest((select auth.uid()), s.user_id)
      ))
    )
  )
);
