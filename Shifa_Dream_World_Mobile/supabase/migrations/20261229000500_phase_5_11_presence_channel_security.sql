drop policy if exists "Private chat members can read realtime events" on realtime.messages;
create policy "Private chat members can read realtime events" on realtime.messages for select to authenticated using (realtime.topic() ~ '^room-chat:[0-9a-f-]{36}$' and realtime.messages.extension='broadcast' and private.is_private_chat_member(split_part(realtime.topic(),':',2)::uuid));
drop policy if exists "Private chat members can send realtime events" on realtime.messages;
create policy "Private chat members can send realtime events" on realtime.messages for insert to authenticated with check (realtime.topic() ~ '^room-chat:[0-9a-f-]{36}$' and realtime.messages.extension='broadcast' and private.is_private_chat_member(split_part(realtime.topic(),':',2)::uuid));
