-- Phase 5.31: cover foreign-key lookups flagged by the database performance advisor.
-- Additive and safe to re-run; no user data is modified.
create index if not exists chat_messages_encryption_recipient_key_id_idx
  on public.chat_messages (encryption_recipient_key_id);
create index if not exists chat_messages_encryption_sender_key_id_idx
  on public.chat_messages (encryption_sender_key_id);
create index if not exists chat_room_encryption_enabled_by_idx
  on public.chat_room_encryption (enabled_by);
create index if not exists chat_scheduled_messages_reply_to_idx
  on public.chat_scheduled_messages (reply_to);
create index if not exists chat_scheduled_messages_room_id_idx
  on public.chat_scheduled_messages (room_id);
create index if not exists chat_scheduled_messages_sent_message_id_idx
  on public.chat_scheduled_messages (sent_message_id);
create index if not exists chat_scheduled_messages_thread_id_idx
  on public.chat_scheduled_messages (thread_id);
create index if not exists user_blocks_blocked_id_idx
  on public.user_blocks (blocked_id);
create index if not exists user_encryption_key_backups_key_id_idx
  on public.user_encryption_key_backups (key_id);
create index if not exists user_encryption_trust_peer_key_id_idx
  on public.user_encryption_trust (peer_key_id);
create index if not exists user_reports_reported_user_id_idx
  on public.user_reports (reported_user_id);
create index if not exists user_reports_reporter_id_idx
  on public.user_reports (reporter_id);
