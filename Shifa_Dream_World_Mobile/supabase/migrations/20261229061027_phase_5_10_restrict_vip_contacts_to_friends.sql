
drop policy if exists "Users manage own VIP contacts" on public.chat_vip_contacts;
drop policy if exists "Users read own VIP contacts" on public.chat_vip_contacts;
drop policy if exists "Users add friends as VIP contacts" on public.chat_vip_contacts;
drop policy if exists "Users remove own VIP contacts" on public.chat_vip_contacts;
create policy "Users read own VIP contacts" on public.chat_vip_contacts
for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users add friends as VIP contacts" on public.chat_vip_contacts
for insert to authenticated with check (
  (select auth.uid()) = user_id
  and exists (
    select 1 from public.friendships f
    where f.user_low = least((select auth.uid()), vip_user_id)
      and f.user_high = greatest((select auth.uid()), vip_user_id)
  )
);
create policy "Users remove own VIP contacts" on public.chat_vip_contacts
for delete to authenticated using ((select auth.uid()) = user_id);
