-- Pvt App: group moderation, approval workflow, role controls and expiring invite links.
alter table public.chat_rooms
  add column if not exists slow_mode_seconds integer not null default 0 check (slow_mode_seconds between 0 and 3600),
  add column if not exists require_approval boolean not null default false,
  add column if not exists invite_ttl_hours integer not null default 168 check (invite_ttl_hours between 1 and 8760);

create table if not exists public.chat_group_invite_links (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.chat_rooms(id) on delete cascade,
  code text not null unique,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  max_uses integer check (max_uses is null or max_uses between 1 and 500),
  uses_count integer not null default 0 check (uses_count >= 0)
);
create index if not exists chat_group_invite_links_room_idx on public.chat_group_invite_links(room_id,created_at desc);

create table if not exists public.chat_group_join_requests (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.chat_rooms(id) on delete cascade,
  invite_id uuid not null references public.chat_group_invite_links(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check(status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references auth.users(id) on delete set null,
  unique(room_id,user_id)
);
create index if not exists chat_group_join_requests_room_idx on public.chat_group_join_requests(room_id,status,created_at);

alter table public.chat_group_invite_links enable row level security;
alter table public.chat_group_join_requests enable row level security;
drop policy if exists "Group admins read invite links" on public.chat_group_invite_links;
create policy "Group admins read invite links" on public.chat_group_invite_links for select to authenticated
using (exists(select 1 from public.room_members rm where rm.room_id=chat_group_invite_links.room_id and rm.user_id=(select auth.uid()) and rm.role in ('owner','admin')));
drop policy if exists "Users and group admins read join requests" on public.chat_group_join_requests;
create policy "Users and group admins read join requests" on public.chat_group_join_requests for select to authenticated
using (user_id=(select auth.uid()) or exists(select 1 from public.room_members rm where rm.room_id=chat_group_join_requests.room_id and rm.user_id=(select auth.uid()) and rm.role in ('owner','admin')));
grant select on public.chat_group_invite_links,public.chat_group_join_requests to authenticated;

create or replace function public.create_group_invite(p_room_id uuid,p_expires_hours integer default null,p_max_uses integer default null)
returns text language plpgsql security definer set search_path=''
as $$
declare v_user uuid:=auth.uid(); v_code text; v_ttl integer; v_max integer;
begin
 if v_user is null then raise exception 'Authentication required'; end if;
 if not exists(select 1 from public.room_members rm where rm.room_id=p_room_id and rm.user_id=v_user and rm.role in ('owner','admin')) then raise exception 'Only group admins can create invite links'; end if;
 select invite_ttl_hours into v_ttl from public.chat_rooms where id=p_room_id and room_type='group';
 if not found then raise exception 'Group not found'; end if;
 v_ttl:=coalesce(p_expires_hours,v_ttl);
 if v_ttl<1 or v_ttl>8760 then raise exception 'Expiry must be between 1 hour and 1 year'; end if;
 v_max:=p_max_uses;
 if v_max is not null and (v_max<1 or v_max>500) then raise exception 'Max uses must be between 1 and 500'; end if;
 v_code:=upper(substr(replace(gen_random_uuid()::text,'-',''),1,16));
 insert into public.chat_group_invite_links(room_id,code,created_by,expires_at,max_uses)
 values(p_room_id,v_code,v_user,now()+make_interval(hours=>v_ttl),v_max);
 return v_code;
end; $$;

create or replace function public.request_group_join(p_code text)
returns text language plpgsql security definer set search_path=''
as $$
declare v_user uuid:=auth.uid(); v_link public.chat_group_invite_links%rowtype; v_requires boolean; v_count integer;
begin
 if v_user is null then raise exception 'Authentication required'; end if;
 select * into v_link from public.chat_group_invite_links where code=upper(trim(coalesce(p_code,''))) and revoked_at is null and expires_at>now() for update;
 if not found then raise exception 'Invite link is invalid or expired'; end if;
 if exists(select 1 from public.room_members where room_id=v_link.room_id and user_id=v_user) then return v_link.room_id::text; end if;
 if v_link.max_uses is not null and v_link.uses_count>=v_link.max_uses then raise exception 'Invite link has reached its use limit'; end if;
 select require_approval into v_requires from public.chat_rooms where id=v_link.room_id and room_type='group' for update;
 if not found then raise exception 'Group not found'; end if;
 if v_requires then
   insert into public.chat_group_join_requests(room_id,invite_id,user_id,status) values(v_link.room_id,v_link.id,v_user,'pending')
   on conflict(room_id,user_id) do update set invite_id=excluded.invite_id,status='pending',created_at=now(),decided_at=null,decided_by=null;
   return 'pending';
 end if;
 select count(*) into v_count from public.room_members where room_id=v_link.room_id;
 if v_count>=20 then raise exception 'This group is full'; end if;
 insert into public.room_members(room_id,user_id,role) values(v_link.room_id,v_user,'member') on conflict do nothing;
 update public.chat_group_invite_links set uses_count=uses_count+1 where id=v_link.id;
 return v_link.room_id::text;
end; $$;

create or replace function public.review_group_join_request(p_request_id uuid,p_approve boolean)
returns void language plpgsql security definer set search_path=''
as $$
declare v_req public.chat_group_join_requests%rowtype; v_link public.chat_group_invite_links%rowtype; v_count integer;
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 select * into v_req from public.chat_group_join_requests where id=p_request_id for update;
 if not found then raise exception 'Join request not found'; end if;
 if not exists(select 1 from public.room_members rm where rm.room_id=v_req.room_id and rm.user_id=auth.uid() and rm.role in ('owner','admin')) then raise exception 'Only group admins can review requests'; end if;
 if v_req.status<>'pending' then raise exception 'Request already reviewed'; end if;
 if p_approve then
   perform 1 from public.chat_rooms where id=v_req.room_id for update;
   select * into v_link from public.chat_group_invite_links where id=v_req.invite_id for update;
   if v_link.id is null or (v_link.max_uses is not null and v_link.uses_count>=v_link.max_uses) then raise exception 'Invite link has reached its use limit'; end if;
   select count(*) into v_count from public.room_members where room_id=v_req.room_id;
   if v_count>=20 then raise exception 'This group is full'; end if;
   insert into public.room_members(room_id,user_id,role) values(v_req.room_id,v_req.user_id,'member') on conflict do nothing;
   update public.chat_group_invite_links set uses_count=uses_count+1 where id=v_req.invite_id;
 end if;
 update public.chat_group_join_requests set status=case when p_approve then 'approved' else 'rejected' end,decided_at=now(),decided_by=auth.uid() where id=p_request_id;
end; $$;

create or replace function public.set_group_member_role(p_room_id uuid,p_member_id uuid,p_role text)
returns void language plpgsql security definer set search_path=''
as $$
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 if p_role not in ('admin','member') then raise exception 'Invalid group role'; end if;
 if not exists(select 1 from public.room_members where room_id=p_room_id and user_id=auth.uid() and role='owner') then raise exception 'Only the owner can change admin roles'; end if;
 if p_member_id=auth.uid() then raise exception 'Owner role cannot be changed'; end if;
 update public.room_members set role=p_role where room_id=p_room_id and user_id=p_member_id;
 if not found then raise exception 'Member not found'; end if;
end; $$;

create or replace function public.update_group_settings(p_room_id uuid,p_slow_seconds integer,p_require_approval boolean,p_invite_ttl_hours integer)
returns void language plpgsql security definer set search_path=''
as $$
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 if p_slow_seconds not between 0 and 3600 or p_invite_ttl_hours not between 1 and 8760 then raise exception 'Invalid group settings'; end if;
 if not exists(select 1 from public.room_members where room_id=p_room_id and user_id=auth.uid() and role in ('owner','admin')) then raise exception 'Only group admins can update settings'; end if;
 update public.chat_rooms set slow_mode_seconds=p_slow_seconds,require_approval=p_require_approval,invite_ttl_hours=p_invite_ttl_hours where id=p_room_id and room_type='group';
 if not found then raise exception 'Group not found'; end if;
end; $$;

create or replace function public.revoke_group_invite(p_room_id uuid,p_code text)
returns void language plpgsql security definer set search_path=''
as $$
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 if not exists(select 1 from public.room_members where room_id=p_room_id and user_id=auth.uid() and role in ('owner','admin')) then raise exception 'Only group admins can revoke invite links'; end if;
 update public.chat_group_invite_links set revoked_at=now() where room_id=p_room_id and code=upper(trim(p_code)) and revoked_at is null;
end; $$;

create or replace function public.enforce_group_slow_mode()
returns trigger language plpgsql set search_path=''
as $$
declare v_delay integer; v_role text; v_last timestamptz;
begin
 select r.slow_mode_seconds,rm.role into v_delay,v_role
 from public.chat_rooms r join public.room_members rm on rm.room_id=r.id
 where r.id=new.room_id and rm.user_id=new.sender_id and r.room_type='group';
 if coalesce(v_delay,0)>0 and coalesce(v_role,'member') not in ('owner','admin') then
   perform pg_advisory_xact_lock(hashtext(new.room_id::text),hashtext(new.sender_id::text));
   select max(created_at) into v_last from public.chat_messages where room_id=new.room_id and sender_id=new.sender_id;
   if v_last is not null and now()<v_last+make_interval(secs=>v_delay) then
     raise exception 'Slow mode is on. Please wait % seconds before sending another message.',greatest(1,ceil(extract(epoch from (v_last+make_interval(secs=>v_delay)-now())))::integer);
   end if;
 end if;
 return new;
end; $$;
drop trigger if exists chat_messages_group_slow_mode on public.chat_messages;
create trigger chat_messages_group_slow_mode before insert on public.chat_messages for each row execute function public.enforce_group_slow_mode();

grant execute on function public.create_group_invite(uuid,integer,integer) to authenticated;
grant execute on function public.request_group_join(text) to authenticated;
grant execute on function public.review_group_join_request(uuid,boolean) to authenticated;
grant execute on function public.set_group_member_role(uuid,uuid,text) to authenticated;
grant execute on function public.update_group_settings(uuid,integer,boolean,integer) to authenticated;
grant execute on function public.revoke_group_invite(uuid,text) to authenticated;

do $$
begin
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='chat_group_invite_links') then
   alter publication supabase_realtime add table public.chat_group_invite_links;
 end if;
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='chat_group_join_requests') then
   alter publication supabase_realtime add table public.chat_group_join_requests;
 end if;
end $$;

revoke all on function public.create_group_invite(uuid,integer,integer) from public, anon;
revoke all on function public.request_group_join(text) from public, anon;
revoke all on function public.review_group_join_request(uuid,boolean) from public, anon;
revoke all on function public.set_group_member_role(uuid,uuid,text) from public, anon;
revoke all on function public.update_group_settings(uuid,integer,boolean,integer) from public, anon;
revoke all on function public.revoke_group_invite(uuid,text) from public, anon;
grant execute on function public.create_group_invite(uuid,integer,integer) to authenticated;
grant execute on function public.request_group_join(text) to authenticated;
grant execute on function public.review_group_join_request(uuid,boolean) to authenticated;
grant execute on function public.set_group_member_role(uuid,uuid,text) to authenticated;
grant execute on function public.update_group_settings(uuid,integer,boolean,integer) to authenticated;
grant execute on function public.revoke_group_invite(uuid,text) to authenticated;
