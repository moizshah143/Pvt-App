revoke update on public.user_encryption_keys from authenticated;
drop policy if exists "Users can rotate own encryption key" on public.user_encryption_keys;
drop policy if exists "Direct room members can view encryption state" on public.chat_room_encryption;
create policy "Direct room members can view encryption state"
on public.chat_room_encryption for select to authenticated
using (exists(
  select 1 from public.room_members rm join public.chat_rooms r on r.id=rm.room_id
  where rm.room_id=chat_room_encryption.room_id and rm.user_id=(select auth.uid()) and r.room_type='direct'
));
drop policy if exists "Direct room members can change encryption state" on public.chat_room_encryption;
create policy "Direct room members can change encryption state"
on public.chat_room_encryption for update to authenticated
using (exists(
  select 1 from public.room_members rm join public.chat_rooms r on r.id=rm.room_id
  where rm.room_id=chat_room_encryption.room_id and rm.user_id=(select auth.uid()) and r.room_type='direct'
))
with check (exists(
  select 1 from public.room_members rm join public.chat_rooms r on r.id=rm.room_id
  where rm.room_id=chat_room_encryption.room_id and rm.user_id=(select auth.uid()) and r.room_type='direct'
));
