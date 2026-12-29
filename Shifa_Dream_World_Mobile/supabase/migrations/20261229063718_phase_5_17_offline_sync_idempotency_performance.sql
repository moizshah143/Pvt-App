alter table public.chat_messages
  add column if not exists client_message_id uuid;

create unique index if not exists chat_messages_client_message_id_uidx
  on public.chat_messages(client_message_id)
  where client_message_id is not null;

create index if not exists chat_group_invite_links_created_by_idx on public.chat_group_invite_links(created_by);
create index if not exists chat_group_item_votes_item_room_idx on public.chat_group_item_votes(item_id, room_id);
create index if not exists chat_group_item_votes_user_idx on public.chat_group_item_votes(user_id);
create index if not exists chat_group_items_author_idx on public.chat_group_items(author_id);
create index if not exists chat_group_join_requests_decided_by_idx on public.chat_group_join_requests(decided_by);
create index if not exists chat_group_join_requests_invite_idx on public.chat_group_join_requests(invite_id);
create index if not exists chat_group_join_requests_user_idx on public.chat_group_join_requests(user_id);
create index if not exists chat_message_bookmarks_message_idx on public.chat_message_bookmarks(message_id);
create index if not exists chat_message_reminders_message_idx on public.chat_message_reminders(message_id);
create index if not exists chat_message_reminders_room_idx on public.chat_message_reminders(room_id);
create index if not exists chat_message_views_user_idx on public.chat_message_views(user_id);
create index if not exists chat_messages_thread_room_idx on public.chat_messages(thread_id, room_id);
create index if not exists chat_muted_rooms_room_idx on public.chat_muted_rooms(room_id);
create index if not exists chat_room_pins_message_idx on public.chat_room_pins(message_id);
create index if not exists chat_room_pins_pinned_by_idx on public.chat_room_pins(pinned_by);
create index if not exists chat_vip_contacts_vip_user_idx on public.chat_vip_contacts(vip_user_id);
