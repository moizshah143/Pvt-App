create table if not exists public.account_backup_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  file_size_bytes bigint not null check (file_size_bytes > 0),
  media_count integer not null default 0 check (media_count >= 0),
  message_count integer not null default 0 check (message_count >= 0),
  format_version integer not null default 1,
  created_at timestamptz not null default now()
);
alter table public.account_backup_logs enable row level security;
grant select, insert on public.account_backup_logs to authenticated;
drop policy if exists "Users can view their own backup history" on public.account_backup_logs;
create policy "Users can view their own backup history" on public.account_backup_logs
for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "Users can add their own backup history" on public.account_backup_logs;
create policy "Users can add their own backup history" on public.account_backup_logs
for insert to authenticated with check (user_id = (select auth.uid()));
create index if not exists account_backup_logs_user_created_idx
on public.account_backup_logs(user_id, created_at desc);
