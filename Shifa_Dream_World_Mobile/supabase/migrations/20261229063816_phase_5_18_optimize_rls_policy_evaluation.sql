drop policy if exists "Users can read profiles of friends and request partners" on public.profiles;
drop policy if exists "Students can update their own profile" on public.profiles;
drop policy if exists "Users can read own and room member profiles" on public.profiles;
create policy "Users can read own and room member profiles"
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
  or exists (
    select 1 from public.friend_requests r
    where (r.sender_id = (select auth.uid()) and r.receiver_id = profiles.user_id)
       or (r.receiver_id = (select auth.uid()) and r.sender_id = profiles.user_id)
  )
);
drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile" on public.profiles for update to authenticated
using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "Users can view their friendships" on public.friendships;
create policy "Users can view their friendships" on public.friendships for select to authenticated
using (user_low = (select auth.uid()) or user_high = (select auth.uid()));
drop policy if exists "Users can read their friend requests" on public.friend_requests;
create policy "Users can read their friend requests" on public.friend_requests for select to authenticated
using (sender_id = (select auth.uid()) or receiver_id = (select auth.uid()));
drop policy if exists "Users can send friend requests" on public.friend_requests;
create policy "Users can send friend requests" on public.friend_requests for insert to authenticated
with check (sender_id = (select auth.uid()) and sender_id <> receiver_id and status = 'pending');
drop policy if exists "Receivers can respond to friend requests" on public.friend_requests;
create policy "Receivers can respond to friend requests" on public.friend_requests for update to authenticated
using (receiver_id = (select auth.uid()) and status = 'pending')
with check (receiver_id = (select auth.uid()) and status in ('accepted','rejected'));
