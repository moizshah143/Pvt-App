create table if not exists public.social_follow_requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references auth.users(id) on delete cascade,
  target_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted','rejected','cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint social_follow_requests_not_self check (requester_id <> target_id)
);
create unique index if not exists social_follow_requests_one_pending_pair
  on public.social_follow_requests(requester_id,target_id) where status='pending';
create index if not exists social_follow_requests_target_pending
  on public.social_follow_requests(target_id,created_at desc) where status='pending';
alter table public.social_follow_requests enable row level security;
revoke all on public.social_follow_requests from anon, authenticated;
grant select, insert on public.social_follow_requests to authenticated;
drop policy if exists "participants read follow requests" on public.social_follow_requests;
create policy "participants read follow requests" on public.social_follow_requests
for select to authenticated using (requester_id=(select auth.uid()) or target_id=(select auth.uid()));
drop policy if exists "requester asks to follow private profile" on public.social_follow_requests;
create policy "requester asks to follow private profile" on public.social_follow_requests
for insert to authenticated with check (
  requester_id=(select auth.uid())
  and requester_id<>target_id
  and exists(select 1 from public.profiles p where p.user_id=target_id and coalesce(p.is_private,true)=true)
  and not exists(select 1 from public.social_follows f where f.follower_id=requester_id and f.following_id=target_id)
);
create or replace function public.review_social_follow_request(p_request_id uuid,p_accept boolean)
returns void
language plpgsql
security definer
set search_path=''
as $$
declare
  v_uid uuid := auth.uid();
  v_request public.social_follow_requests%rowtype;
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  select * into v_request
  from public.social_follow_requests
  where id=p_request_id and target_id=v_uid and status='pending'
  for update;
  if not found then raise exception 'Follow request not found or already reviewed'; end if;
  update public.social_follow_requests
  set status=case when p_accept then 'accepted' else 'rejected' end,updated_at=now()
  where id=p_request_id;
  if p_accept then
    insert into public.social_follows(follower_id,following_id)
    values(v_request.requester_id,v_request.target_id)
    on conflict(follower_id,following_id) do nothing;
  end if;
end;
$$;
revoke all on function public.review_social_follow_request(uuid,boolean) from public,anon;
grant execute on function public.review_social_follow_request(uuid,boolean) to authenticated;
