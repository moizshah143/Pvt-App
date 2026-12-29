create or replace function public.enforce_chat_message_rate_limit()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_recent integer;
begin
 select count(*) into v_recent from public.chat_messages where sender_id=new.sender_id and created_at>now()-interval '10 seconds';
 if v_recent>=12 then raise exception 'You are sending messages too quickly. Please wait a few seconds.'; end if;
 return new;
end; $$;
drop trigger if exists enforce_chat_message_rate_limit on public.chat_messages;
create trigger enforce_chat_message_rate_limit before insert on public.chat_messages for each row execute function public.enforce_chat_message_rate_limit();
create or replace function public.enforce_friend_request_safety()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_recent integer;
begin
 if exists(select 1 from public.user_blocks where (blocker_id=new.sender_id and blocked_id=new.receiver_id) or (blocker_id=new.receiver_id and blocked_id=new.sender_id)) then raise exception 'Friend requests are unavailable between these accounts'; end if;
 select count(*) into v_recent from public.friend_requests where sender_id=new.sender_id and created_at>now()-interval '1 hour';
 if v_recent>=10 then raise exception 'Friend request limit reached. Try again later.'; end if;
 return new;
end; $$;
drop trigger if exists enforce_friend_request_safety on public.friend_requests;
create trigger enforce_friend_request_safety before insert on public.friend_requests for each row execute function public.enforce_friend_request_safety();
revoke all on function public.prevent_blocked_direct_messages() from public,anon,authenticated;
revoke all on function public.enforce_chat_message_rate_limit() from public,anon,authenticated;
revoke all on function public.enforce_friend_request_safety() from public,anon,authenticated;