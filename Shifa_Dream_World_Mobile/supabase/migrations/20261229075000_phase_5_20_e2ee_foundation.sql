create table if not exists public.user_encryption_keys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  algorithm text not null default 'ECDH-P256/HKDF-SHA256/AES-256-GCM',
  public_key jsonb not null,
  fingerprint text not null,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  constraint user_encryption_keys_public_key_object check (jsonb_typeof(public_key)='object')
);
create unique index if not exists user_encryption_keys_one_active_per_user
on public.user_encryption_keys(user_id) where revoked_at is null;
create index if not exists user_encryption_keys_user_history_idx
on public.user_encryption_keys(user_id,created_at desc);
alter table public.user_encryption_keys enable row level security;
revoke all on public.user_encryption_keys from anon,authenticated;
grant select,insert,update on public.user_encryption_keys to authenticated;
drop policy if exists "Users can read own and direct peers encryption keys" on public.user_encryption_keys;
create policy "Users can read own and direct peers encryption keys"
on public.user_encryption_keys for select to authenticated
using (
  user_id=(select auth.uid())
  or exists (
    select 1 from public.room_members mine
    join public.room_members peer on peer.room_id=mine.room_id
    join public.chat_rooms r on r.id=mine.room_id
    where mine.user_id=(select auth.uid())
      and peer.user_id=user_encryption_keys.user_id
      and r.room_type='direct'
  )
);
drop policy if exists "Users can publish own encryption key" on public.user_encryption_keys;
create policy "Users can publish own encryption key"
on public.user_encryption_keys for insert to authenticated
with check (user_id=(select auth.uid()) and revoked_at is null);
drop policy if exists "Users can rotate own encryption key" on public.user_encryption_keys;
create policy "Users can rotate own encryption key"
on public.user_encryption_keys for update to authenticated
using (user_id=(select auth.uid()))
with check (user_id=(select auth.uid()));
create table if not exists public.chat_room_encryption (
  room_id uuid primary key references public.chat_rooms(id) on delete cascade,
  enabled boolean not null default false,
  enabled_by uuid not null references auth.users(id),
  enabled_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.chat_room_encryption enable row level security;
revoke all on public.chat_room_encryption from anon,authenticated;
grant select,insert,update on public.chat_room_encryption to authenticated;
drop policy if exists "Direct room members can view encryption state" on public.chat_room_encryption;
create policy "Direct room members can view encryption state"
on public.chat_room_encryption for select to authenticated
using (exists(select 1 from public.room_members rm where rm.room_id=chat_room_encryption.room_id and rm.user_id=(select auth.uid())));
drop policy if exists "Direct room members can enable encryption" on public.chat_room_encryption;
create policy "Direct room members can enable encryption"
on public.chat_room_encryption for insert to authenticated
with check (
  enabled_by=(select auth.uid()) and exists(
    select 1 from public.room_members rm join public.chat_rooms r on r.id=rm.room_id
    where rm.room_id=chat_room_encryption.room_id and rm.user_id=(select auth.uid()) and r.room_type='direct'
  )
);
drop policy if exists "Direct room members can change encryption state" on public.chat_room_encryption;
create policy "Direct room members can change encryption state"
on public.chat_room_encryption for update to authenticated
using (exists(select 1 from public.room_members rm where rm.room_id=chat_room_encryption.room_id and rm.user_id=(select auth.uid())))
with check (exists(select 1 from public.room_members rm where rm.room_id=chat_room_encryption.room_id and rm.user_id=(select auth.uid())));
alter table public.chat_messages add column if not exists encrypted_payload jsonb;
alter table public.chat_messages add column if not exists encryption_version smallint not null default 0;
alter table public.chat_messages add column if not exists encryption_sender_key_id uuid references public.user_encryption_keys(id) on delete set null;
alter table public.chat_messages add column if not exists encryption_recipient_key_id uuid references public.user_encryption_keys(id) on delete set null;
alter table public.chat_messages drop constraint if exists chat_messages_content_check;
alter table public.chat_messages add constraint chat_messages_content_check check (
  ((length(trim(body))>0) and image_path is null and audio_path is null and encrypted_payload is null and encryption_version=0)
  or (image_path is not null and body='' and audio_path is null and encrypted_payload is null and encryption_version=0)
  or (audio_path is not null and body='' and image_path is null and encrypted_payload is null and encryption_version=0)
  or (encrypted_payload is not null and jsonb_typeof(encrypted_payload)='object' and body='' and image_path is null and audio_path is null and encryption_version=1)
);
create index if not exists chat_messages_encrypted_room_idx
on public.chat_messages(room_id,created_at) where encryption_version=1;
