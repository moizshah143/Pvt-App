drop policy if exists "Users can view their scheduled messages" on public.chat_scheduled_messages;
create policy "Users can view their scheduled messages" on public.chat_scheduled_messages
for select to authenticated
using (sender_id=(select auth.uid()));
drop policy if exists "Users can cancel their pending scheduled messages" on public.chat_scheduled_messages;
create policy "Users can update their pending scheduled messages" on public.chat_scheduled_messages
for update to authenticated
using (sender_id=(select auth.uid()) and sent_at is null and cancelled_at is null)
with check (
  sender_id=(select auth.uid()) and (
    (sent_at is null and cancelled_at is not null)
    or
    (sent_at is not null and cancelled_at is null and exists (
      select 1 from public.chat_messages m
      where m.id=chat_scheduled_messages.sent_message_id
        and m.sender_id=(select auth.uid())
        and m.client_message_id=chat_scheduled_messages.id
        and m.room_id=chat_scheduled_messages.room_id
    ))
  )
);
