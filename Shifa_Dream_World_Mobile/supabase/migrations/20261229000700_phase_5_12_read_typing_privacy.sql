
alter table public.user_privacy_settings
  add column if not exists read_receipts_enabled boolean not null default true,
  add column if not exists typing_indicators_enabled boolean not null default true;

create or replace function public.mark_private_chat_read(p_room_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_read_enabled boolean := true;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select coalesce(s.read_receipts_enabled, true)
    into v_read_enabled
  from public.user_privacy_settings s
  where s.user_id = auth.uid();
  update public.room_members
  set last_read_at = case when v_read_enabled then now() else null end
  where room_id = p_room_id and user_id = auth.uid();
  if not found then raise exception 'Room membership required'; end if;
end;
$function$;
revoke all on function public.mark_private_chat_read(uuid) from public, anon;
grant execute on function public.mark_private_chat_read(uuid) to authenticated;
