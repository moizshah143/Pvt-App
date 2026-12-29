-- Phase 5.21: per-device trust records for direct-chat E2EE fingerprints.
create table if not exists public.user_encryption_trust (
  user_id uuid not null references auth.users(id) on delete cascade,
  peer_user_id uuid not null references auth.users(id) on delete cascade,
  peer_key_id uuid not null references public.user_encryption_keys(id) on delete cascade,
  peer_fingerprint text not null,
  verified_at timestamptz not null default now(),
  primary key (user_id, peer_user_id),
  constraint user_encryption_trust_not_self check (user_id <> peer_user_id)
);
create index if not exists user_encryption_trust_peer_idx
  on public.user_encryption_trust(peer_user_id, peer_key_id);
alter table public.user_encryption_trust enable row level security;
revoke all on public.user_encryption_trust from anon;
grant select, insert, update, delete on public.user_encryption_trust to authenticated;
drop policy if exists "Users read own encryption trust" on public.user_encryption_trust;
create policy "Users read own encryption trust"
  on public.user_encryption_trust for select to authenticated
  using ((select auth.uid()) = user_id);
drop policy if exists "Users add verified direct peers" on public.user_encryption_trust;
create policy "Users add verified direct peers"
  on public.user_encryption_trust for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.user_encryption_keys k
      join public.room_members own_member on own_member.user_id = user_encryption_trust.user_id
      join public.room_members peer_member on peer_member.room_id = own_member.room_id
      join public.chat_rooms r on r.id = own_member.room_id
      where k.id = user_encryption_trust.peer_key_id
        and k.user_id = user_encryption_trust.peer_user_id
        and k.fingerprint = user_encryption_trust.peer_fingerprint
        and k.revoked_at is null
        and peer_member.user_id = user_encryption_trust.peer_user_id
        and r.room_type = 'direct'
    )
  );
drop policy if exists "Users update own encryption trust" on public.user_encryption_trust;
create policy "Users update own encryption trust"
  on public.user_encryption_trust for update to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.user_encryption_keys k
      where k.id = user_encryption_trust.peer_key_id
        and k.user_id = user_encryption_trust.peer_user_id
        and k.fingerprint = user_encryption_trust.peer_fingerprint
        and k.revoked_at is null
    )
  );
drop policy if exists "Users remove own encryption trust" on public.user_encryption_trust;
create policy "Users remove own encryption trust"
  on public.user_encryption_trust for delete to authenticated
  using ((select auth.uid()) = user_id);
