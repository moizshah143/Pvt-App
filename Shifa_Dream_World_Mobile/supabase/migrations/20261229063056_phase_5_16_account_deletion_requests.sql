create table if not exists public.account_deletion_requests (
  user_id uuid primary key,
  status text not null default 'pending' check (status in ('pending','processing','completed','cancelled')),
  requested_at timestamptz not null default now(),
  cancelled_at timestamptz
);
alter table public.account_deletion_requests enable row level security;
revoke all on public.account_deletion_requests from anon, public;
grant select, insert, update on public.account_deletion_requests to authenticated;
drop policy if exists "Users can view own deletion request" on public.account_deletion_requests;
create policy "Users can view own deletion request"
on public.account_deletion_requests for select to authenticated
using ((select auth.uid()) = user_id);
drop policy if exists "Users can create own deletion request" on public.account_deletion_requests;
create policy "Users can create own deletion request"
on public.account_deletion_requests for insert to authenticated
with check ((select auth.uid()) = user_id and status = 'pending' and cancelled_at is null);
drop policy if exists "Users can cancel pending own deletion request" on public.account_deletion_requests;
drop policy if exists "Users can manage own pending deletion request" on public.account_deletion_requests;
create policy "Users can manage own pending deletion request"
on public.account_deletion_requests for update to authenticated
using ((select auth.uid()) = user_id and status in ('pending','cancelled'))
with check ((select auth.uid()) = user_id and status in ('pending','cancelled') and (status <> 'cancelled' or cancelled_at is not null));