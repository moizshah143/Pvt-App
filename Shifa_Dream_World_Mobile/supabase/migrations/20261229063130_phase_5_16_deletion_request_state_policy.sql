drop policy if exists "Users can cancel pending own deletion request" on public.account_deletion_requests;
drop policy if exists "Users can manage own pending deletion request" on public.account_deletion_requests;
create policy "Users can manage own pending deletion request"
on public.account_deletion_requests for update to authenticated
using ((select auth.uid()) = user_id and status in ('pending','cancelled'))
with check ((select auth.uid()) = user_id and status in ('pending','cancelled') and (status <> 'cancelled' or cancelled_at is not null));