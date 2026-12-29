alter table public.room_members drop constraint if exists room_members_role_check;
alter table public.room_members add constraint room_members_role_check check (role in ('owner','admin','member'));
create table if not exists public.chat_group_role_permissions (
 room_id uuid primary key references public.chat_rooms(id) on delete cascade,
 admin_manage_settings boolean not null default true,
 admin_manage_invites boolean not null default true,
 admin_approve_requests boolean not null default true,
 admin_remove_members boolean not null default false,
 updated_at timestamptz not null default now()
);
alter table public.chat_group_role_permissions enable row level security;
drop policy if exists "Group members can read role permissions" on public.chat_group_role_permissions;
create policy "Group members can read role permissions" on public.chat_group_role_permissions for select to authenticated using (
 exists(select 1 from public.room_members rm where rm.room_id=chat_group_role_permissions.room_id and rm.user_id=(select auth.uid()))
);
revoke all on public.chat_group_role_permissions from anon,authenticated;
grant select on public.chat_group_role_permissions to authenticated;
create or replace function public.group_admin_permission(p_room_id uuid,p_permission text)
returns boolean language sql stable security definer set search_path=''
as $$
 select exists(select 1 from public.room_members rm where rm.room_id=p_room_id and rm.user_id=auth.uid() and rm.role='owner')
 or exists(select 1 from public.room_members rm join public.chat_group_role_permissions gp on gp.room_id=rm.room_id where rm.room_id=p_room_id and rm.user_id=auth.uid() and rm.role='admin' and case p_permission when 'settings' then gp.admin_manage_settings when 'invites' then gp.admin_manage_invites when 'approve_requests' then gp.admin_approve_requests when 'remove_members' then gp.admin_remove_members else false end);
$$;
revoke all on function public.group_admin_permission(uuid,text) from public,anon;
grant execute on function public.group_admin_permission(uuid,text) to authenticated;
create or replace function public.update_group_role_permissions(p_room_id uuid,p_admin_manage_settings boolean,p_admin_manage_invites boolean,p_admin_approve_requests boolean,p_admin_remove_members boolean)
returns void language plpgsql security definer set search_path=''
as $$
begin
 if auth.uid() is null or not exists(select 1 from public.room_members where room_id=p_room_id and user_id=auth.uid() and role='owner') then raise exception 'Only the group owner can change admin permissions'; end if;
 insert into public.chat_group_role_permissions(room_id,admin_manage_settings,admin_manage_invites,admin_approve_requests,admin_remove_members,updated_at) values(p_room_id,p_admin_manage_settings,p_admin_manage_invites,p_admin_approve_requests,p_admin_remove_members,now())
 on conflict(room_id) do update set admin_manage_settings=excluded.admin_manage_settings,admin_manage_invites=excluded.admin_manage_invites,admin_approve_requests=excluded.admin_approve_requests,admin_remove_members=excluded.admin_remove_members,updated_at=now();
end; $$;
revoke all on function public.update_group_role_permissions(uuid,boolean,boolean,boolean,boolean) from public,anon;
grant execute on function public.update_group_role_permissions(uuid,boolean,boolean,boolean,boolean) to authenticated;
create or replace function public.update_group_settings(p_room_id uuid,p_slow_seconds integer,p_require_approval boolean,p_invite_ttl_hours integer)
returns void language plpgsql security definer set search_path=''
as $$
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 if p_slow_seconds not between 0 and 3600 or p_invite_ttl_hours not between 1 and 8760 then raise exception 'Invalid group settings'; end if;
 if not public.group_admin_permission(p_room_id,'settings') then raise exception 'You do not have permission to update group settings'; end if;
 update public.chat_rooms set slow_mode_seconds=p_slow_seconds,require_approval=p_require_approval,invite_ttl_hours=p_invite_ttl_hours where id=p_room_id and room_type='group';
 if not found then raise exception 'Group not found'; end if;
end; $$;
create or replace function public.create_group_invite(p_room_id uuid,p_expires_hours integer default null,p_max_uses integer default null)
returns text language plpgsql security definer set search_path=''
as $$
declare v_user uuid:=auth.uid();v_code text;v_ttl integer;v_max integer;
begin
 if v_user is null then raise exception 'Authentication required'; end if;
 if not public.group_admin_permission(p_room_id,'invites') then raise exception 'You do not have permission to create invite links'; end if;
 select invite_ttl_hours into v_ttl from public.chat_rooms where id=p_room_id and room_type='group';
 if not found then raise exception 'Group not found'; end if;
 v_ttl:=coalesce(p_expires_hours,v_ttl);
 if v_ttl<1 or v_ttl>8760 then raise exception 'Expiry must be between 1 hour and 1 year'; end if;
 v_max:=p_max_uses;
 if v_max is not null and (v_max<1 or v_max>500) then raise exception 'Max uses must be between 1 and 500'; end if;
 v_code:=upper(substr(replace(gen_random_uuid()::text,'-',''),1,16));
 insert into public.chat_group_invite_links(room_id,code,created_by,expires_at,max_uses) values(p_room_id,v_code,v_user,now()+make_interval(hours=>v_ttl),v_max);
 return v_code;
end; $$;
create or replace function public.review_group_join_request(p_request_id uuid,p_approve boolean)
returns void language plpgsql security definer set search_path=''
as $$
declare v_req public.chat_group_join_requests%rowtype;v_link public.chat_group_invite_links%rowtype;v_count integer;
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 select * into v_req from public.chat_group_join_requests where id=p_request_id for update;
 if not found then raise exception 'Join request not found'; end if;
 if not public.group_admin_permission(v_req.room_id,'approve_requests') then raise exception 'You do not have permission to review join requests'; end if;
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
create or replace function public.remove_group_chat_member(p_room_id uuid,p_member_id uuid)
returns void language plpgsql security definer set search_path=''
as $$
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 if not public.group_admin_permission(p_room_id,'remove_members') then raise exception 'You do not have permission to remove members'; end if;
 if p_member_id=auth.uid() then raise exception 'You cannot remove yourself using this action'; end if;
 if exists(select 1 from public.room_members where room_id=p_room_id and user_id=p_member_id and role='owner') then raise exception 'The group owner cannot be removed'; end if;
 delete from public.room_members where room_id=p_room_id and user_id=p_member_id;
 if not found then raise exception 'Member not found'; end if;
end; $$;
revoke all on function public.update_group_settings(uuid,integer,boolean,integer) from public,anon;
revoke all on function public.create_group_invite(uuid,integer,integer) from public,anon;
revoke all on function public.review_group_join_request(uuid,boolean) from public,anon;
revoke all on function public.remove_group_chat_member(uuid,uuid) from public,anon;
grant execute on function public.update_group_settings(uuid,integer,boolean,integer) to authenticated;
grant execute on function public.create_group_invite(uuid,integer,integer) to authenticated;
grant execute on function public.review_group_join_request(uuid,boolean) to authenticated;
grant execute on function public.remove_group_chat_member(uuid,uuid) to authenticated;