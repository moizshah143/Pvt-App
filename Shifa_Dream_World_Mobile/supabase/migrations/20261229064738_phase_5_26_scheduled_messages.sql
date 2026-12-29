create table if not exists public.chat_scheduled_messages (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.chat_rooms(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 4000),
  reply_to uuid references public.chat_messages(id) on delete set null,
  thread_id uuid references public.chat_group_items(id) on delete set null,
  scheduled_for timestamptz not null,
  sent_message_id uuid references public.chat_messages(id) on delete set null,
  sent_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  constraint chat_scheduled_messages_state_check check (not (sent_at is not null and cancelled_at is not null))
);
alter table public.chat_scheduled_messages enable row level security;
grant select,insert,update on public.chat_scheduled_messages to authenticated;
drop policy if exists "Users can view their scheduled messages" on public.chat_scheduled_messages;
create policy "Users can view their scheduled messages" on public.chat_scheduled_messages
for select to authenticated
using (sender_id=(select auth.uid()) and exists (
  select 1 from public.room_members rm where rm.room_id=chat_scheduled_messages.room_id and rm.user_id=(select auth.uid())
));
drop policy if exists "Members can schedule their own messages" on public.chat_scheduled_messages;
create policy "Members can schedule their own messages" on public.chat_scheduled_messages
for insert to authenticated
with check (sender_id=(select auth.uid()) and scheduled_for>now() and exists (
  select 1 from public.room_members rm where rm.room_id=chat_scheduled_messages.room_id and rm.user_id=(select auth.uid())
));
drop policy if exists "Users can cancel their pending scheduled messages" on public.chat_scheduled_messages;
create policy "Users can cancel their pending scheduled messages" on public.chat_scheduled_messages
for update to authenticated
using (sender_id=(select auth.uid()) and sent_at is null and cancelled_at is null and exists (
  select 1 from public.room_members rm where rm.room_id=chat_scheduled_messages.room_id and rm.user_id=(select auth.uid())
))
with check (sender_id=(select auth.uid()) and sent_at is null and cancelled_at is not null and exists (
  select 1 from public.room_members rm where rm.room_id=chat_scheduled_messages.room_id and rm.user_id=(select auth.uid())
));
create index if not exists chat_scheduled_messages_due_idx
on public.chat_scheduled_messages(scheduled_for) where sent_at is null and cancelled_at is null;
create index if not exists chat_scheduled_messages_sender_room_idx
on public.chat_scheduled_messages(sender_id,room_id,scheduled_for desc);
