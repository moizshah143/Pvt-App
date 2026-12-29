create table if not exists public.user_blocks(
 blocker_id uuid not null references auth.users(id) on delete cascade,
 blocked_id uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now(),
 primary key(blocker_id,blocked_id),
 constraint user_blocks_no_self check(blocker_id<>blocked_id)
);
alter table public.user_blocks enable row level security;
drop policy if exists "Users read own blocks" on public.user_blocks;
create policy "Users read own blocks" on public.user_blocks for select to authenticated using(blocker_id=(select auth.uid()));
revoke all on public.user_blocks from anon,authenticated;
grant select on public.user_blocks to authenticated;
create table if not exists public.user_reports(
 id uuid primary key default gen_random_uuid(),
 reporter_id uuid not null references auth.users(id) on delete cascade,
 reported_user_id uuid not null references auth.users(id) on delete cascade,
 category text not null check(category in ('spam','harassment','impersonation','inappropriate','other')),
 details text not null default '',
 status text not null default 'open' check(status in ('open','reviewing','resolved','dismissed')),
 created_at timestamptz not null default now(),
 constraint user_reports_no_self check(reporter_id<>reported_user_id)
);
create index if not exists user_reports_status_created_idx on public.user_reports(status,created_at desc);
alter table public.user_reports enable row level security;
drop policy if exists "Users create own reports" on public.user_reports;
create policy "Users create own reports" on public.user_reports for insert to authenticated with check(reporter_id=(select auth.uid()) and length(details)<=1000);
drop policy if exists "Users read own reports" on public.user_reports;
create policy "Users read own reports" on public.user_reports for select to authenticated using(reporter_id=(select auth.uid()));
revoke all on public.user_reports from anon,authenticated;
grant select,insert on public.user_reports to authenticated;
create or replace function public.block_social_user(p_user_id uuid)
returns void language plpgsql security definer set search_path=''
as $$
begin
 if auth.uid() is null or p_user_id=auth.uid() then raise exception 'Invalid user'; end if;
 if not exists(select 1 from public.profiles where user_id=p_user_id) then raise exception 'User not found'; end if;
 insert into public.user_blocks(blocker_id,blocked_id) values(auth.uid(),p_user_id) on conflict do nothing;
 delete from public.friendships where user_low=least(auth.uid(),p_user_id) and user_high=greatest(auth.uid(),p_user_id);
 delete from public.friend_requests where (sender_id=auth.uid() and receiver_id=p_user_id) or (sender_id=p_user_id and receiver_id=auth.uid());
end; $$;
create or replace function public.unblock_social_user(p_user_id uuid)
returns void language plpgsql security definer set search_path=''
as $$ begin delete from public.user_blocks where blocker_id=auth.uid() and blocked_id=p_user_id; end; $$;
create or replace function public.report_social_user(p_user_id uuid,p_category text,p_details text default '')
returns uuid language plpgsql security definer set search_path=''
as $$
declare v_id uuid;
begin
 if auth.uid() is null or p_user_id=auth.uid() then raise exception 'Invalid report target'; end if;
 if p_category not in ('spam','harassment','impersonation','inappropriate','other') then raise exception 'Invalid report category'; end if;
 if length(coalesce(p_details,''))>1000 then raise exception 'Report details are too long'; end if;
 insert into public.user_reports(reporter_id,reported_user_id,category,details) values(auth.uid(),p_user_id,p_category,left(coalesce(p_details,''),1000)) returning id into v_id;
 return v_id;
end; $$;
revoke all on function public.block_social_user(uuid) from public,anon;
revoke all on function public.unblock_social_user(uuid) from public,anon;
revoke all on function public.report_social_user(uuid,text,text) from public,anon;
grant execute on function public.block_social_user(uuid) to authenticated;
grant execute on function public.unblock_social_user(uuid) to authenticated;
grant execute on function public.report_social_user(uuid,text,text) to authenticated;
create or replace function public.prevent_blocked_direct_messages()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_low uuid;v_high uuid;
begin
 select direct_user_low,direct_user_high into v_low,v_high from public.chat_rooms where id=new.room_id and room_type='direct';
 if v_low is not null and v_high is not null and exists(select 1 from public.user_blocks b where (b.blocker_id=v_low and b.blocked_id=v_high) or (b.blocker_id=v_high and b.blocked_id=v_low)) then raise exception 'Messaging is unavailable because one participant has blocked the other'; end if;
 return new;
end; $$;
drop trigger if exists prevent_blocked_direct_messages on public.chat_messages;
create trigger prevent_blocked_direct_messages before insert on public.chat_messages for each row execute function public.prevent_blocked_direct_messages();