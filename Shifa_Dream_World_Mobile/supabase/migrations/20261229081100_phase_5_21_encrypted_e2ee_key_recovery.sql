-- Phase 5.21: passphrase-wrapped private-key recovery envelopes.
create table if not exists public.user_encryption_key_backups (
  user_id uuid not null references auth.users(id) on delete cascade,
  key_id uuid not null references public.user_encryption_keys(id) on delete cascade,
  kdf text not null default 'PBKDF2-SHA-256',
  iterations integer not null check (iterations between 300000 and 1000000),
  salt text not null,
  iv text not null,
  ciphertext text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, key_id)
);
alter table public.user_encryption_key_backups enable row level security;
revoke all on public.user_encryption_key_backups from anon;
grant select, insert, update, delete on public.user_encryption_key_backups to authenticated;
drop policy if exists "Users manage own encrypted key backups" on public.user_encryption_key_backups;
create policy "Users manage own encrypted key backups"
  on public.user_encryption_key_backups for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
