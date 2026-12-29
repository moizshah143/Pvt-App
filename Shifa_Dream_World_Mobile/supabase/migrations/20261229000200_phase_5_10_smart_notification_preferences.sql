
create table if not exists public.chat_notification_settings (
 user_id uuid primary key references auth.users(id) on delete cascade,
 quiet_hours_enabled boolean not null default false,
 quiet_start time not null default '22:00',
 quiet_end time not null default '08:00',
 timezone text not null default 'Asia/Karachi',
 notify_direct_messages boolean not null default true,
 notify_group_messages boolean not null default true,
 notify_friend_requests boolean not null default true,
 vip_bypass_quiet boolean not null default true,
 updated_at timestamptz not null default now(),
 constraint chat_notification_settings_timezone_length check (char_length(timezone) between 1 and 64)
);
create table if not exists public.chat_vip_contacts (
 user_id uuid not null references auth.users(id) on delete cascade,
 vip_user_id uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now(),
 primary key (user_id,vip_user_id),
 constraint chat_vip_contacts_no_self check (user_id <> vip_user_id)
);
create table if not exists public.chat_muted_rooms (
 user_id uuid not null references auth.users(id) on delete cascade,
 room_id uuid not null references public.chat_rooms(id) on delete cascade,
 created_at timestamptz not null default now(),
 primary key (user_id,room_id)
);
alter table public.chat_notification_settings enable row level security;
alter table public.chat_vip_contacts enable row level security;
alter table public.chat_muted_rooms enable row level security;
create policy "Users manage own notification settings" on public.chat_notification_settings for all to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
create policy "Users manage own VIP contacts" on public.chat_vip_contacts for all to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
create policy "Users manage own muted rooms" on public.chat_muted_rooms for all to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id and exists(select 1 from public.room_members rm where rm.room_id=chat_muted_rooms.room_id and rm.user_id=(select auth.uid())));
grant select,insert,update,delete on public.chat_notification_settings to authenticated;
grant select,insert,delete on public.chat_vip_contacts to authenticated;
grant select,insert,delete on public.chat_muted_rooms to authenticated;
