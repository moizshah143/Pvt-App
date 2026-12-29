alter table public.chat_group_role_permissions add column if not exists admin_moderate_messages boolean not null default true;
drop function if exists public.update_group_role_permissions(uuid,boolean,boolean,boolean,boolean);
create or replace function public.update_group_role_permissions(p_room_id uuid,p_admin_manage_settings boolean,p_admin_manage_invites boolean,p_admin_approve_requests boolean,p_admin_remove_members boolean,p_admin_moderate_messages boolean)
returns void language plpgsql security definer set search_path=''
as $$
begin
 if auth.uid() is null or not exists(select 1 from public.room_members where room_id=p_room_id and user_id=auth.uid() and role='owner') then raise exception 'Only the group owner can change admin permissions'; end if;
 insert into public.chat_group_role_permissions(room_id,admin_manage_settings,admin_manage_invites,admin_approve_requests,admin_remove_members,admin_moderate_messages,updated_at) values(p_room_id,p_admin_manage_settings,p_admin_manage_invites,p_admin_approve_requests,p_admin_remove_members,p_admin_moderate_messages,now())
 on conflict(room_id) do update set admin_manage_settings=excluded.admin_manage_settings,admin_manage_invites=excluded.admin_manage_invites,admin_approve_requests=excluded.admin_approve_requests,admin_remove_members=excluded.admin_remove_members,admin_moderate_messages=excluded.admin_moderate_messages,updated_at=now();
end; $$;
revoke all on function public.update_group_role_permissions(uuid,boolean,boolean,boolean,boolean,boolean) from public,anon;
grant execute on function public.update_group_role_permissions(uuid,boolean,boolean,boolean,boolean,boolean) to authenticated;
create or replace function public.group_admin_permission(p_room_id uuid,p_permission text)
returns boolean language sql stable security definer set search_path=''
as $$
 select exists(select 1 from public.room_members rm where rm.room_id=p_room_id and rm.user_id=auth.uid() and rm.role='owner')
 or exists(select 1 from public.room_members rm join public.chat_group_role_permissions gp on gp.room_id=rm.room_id where rm.room_id=p_room_id and rm.user_id=auth.uid() and rm.role='admin' and case p_permission when 'settings' then gp.admin_manage_settings when 'invites' then gp.admin_manage_invites when 'approve_requests' then gp.admin_approve_requests when 'remove_members' then gp.admin_remove_members when 'moderate_messages' then gp.admin_moderate_messages else false end);
$$;
create table if not exists public.chat_group_moderation_logs(id uuid primary key default gen_random_uuid(),room_id uuid not null references public.chat_rooms(id) on delete cascade,message_id uuid not null,message_sender_id uuid not null,moderator_id uuid not null,reason text not null,created_at timestamptz not null default now());
create index if not exists chat_group_moderation_logs_room_created_idx on public.chat_group_moderation_logs(room_id,created_at desc);
alter table public.chat_group_moderation_logs enable row level security;
drop policy if exists "Group managers read moderation logs" on public.chat_group_moderation_logs;
create policy "Group managers read moderation logs" on public.chat_group_moderation_logs for select to authenticated using(exists(select 1 from public.room_members rm where rm.room_id=chat_group_moderation_logs.room_id and rm.user_id=(select auth.uid()) and rm.role in ('owner','admin')));
revoke all on public.chat_group_moderation_logs from anon,authenticated;
grant select on public.chat_group_moderation_logs to authenticated;
create or replace function public.moderate_group_message(p_message_id uuid,p_reason text)
returns void language plpgsql security definer set search_path=''
as $$
declare v_msg public.chat_messages%rowtype;v_actor uuid:=auth.uid();v_target_role text;v_reason text;
begin
 if v_actor is null then raise exception 'Authentication required'; end if;
 v_reason:=left(trim(coalesce(p_reason,'')),300);
 if length(v_reason)<3 then raise exception 'Please provide a short moderation reason'; end if;
 select * into v_msg from public.chat_messages where id=p_message_id for update;
 if not found then raise exception 'Message not found'; end if;
 if not exists(select 1 from public.chat_rooms where id=v_msg.room_id and room_type='group') then raise exception 'This action is only for group messages'; end if;
 if not public.group_admin_permission(v_msg.room_id,'moderate_messages') then raise exception 'You do not have permission to moderate messages'; end if;
 select role into v_target_role from public.room_members where room_id=v_msg.room_id and user_id=v_msg.sender_id;
 if v_target_role is null then raise exception 'Message sender is no longer a group member'; end if;
 if v_msg.sender_id=v_actor then raise exception 'Use your own message delete control'; end if;
 if v_target_role='owner' or (v_target_role='admin' and not exists(select 1 from public.room_members where room_id=v_msg.room_id and user_id=v_actor and role='owner')) then raise exception 'You cannot moderate this member role'; end if;
 if v_msg.deleted_at is not null then raise exception 'Message already removed'; end if;
 update public.chat_messages set deleted_at=now(),body='Message removed by group moderator',caption=null,image_path=null,audio_path=null,audio_duration_ms=null,encrypted_payload=null,encryption_version=0,encryption_sender_key_id=null,encryption_recipient_key_id=null where id=p_message_id;
 insert into public.chat_group_moderation_logs(room_id,message_id,message_sender_id,moderator_id,reason) values(v_msg.room_id,v_msg.id,v_msg.sender_id,v_actor,v_reason);
end; $$;
revoke all on function public.moderate_group_message(uuid,text) from public,anon;
grant execute on function public.moderate_group_message(uuid,text) to authenticated;