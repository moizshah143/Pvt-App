create or replace function public.sync_friendship_on_accept()
returns trigger language plpgsql security definer set search_path to ''
as $function$
begin
  if new.id is distinct from old.id
     or new.sender_id is distinct from old.sender_id
     or new.receiver_id is distinct from old.receiver_id
     or new.created_at is distinct from old.created_at then
    raise exception 'Friend request identity fields cannot be changed';
  end if;
  if auth.uid() is null then
    raise exception 'Authentication required';
  elsif auth.uid() = old.receiver_id then
    if old.status <> 'pending' or new.status not in ('accepted', 'rejected') then
      raise exception 'Only pending requests can be accepted or rejected';
    end if;
  elsif auth.uid() = old.sender_id then
    if old.status <> 'rejected' or new.status <> 'pending' then
      raise exception 'Sender can only resend a rejected request';
    end if;
  else
    raise exception 'You cannot update this friend request';
  end if;
  if new.status = 'accepted' and old.status is distinct from 'accepted' then
    insert into public.friendships(user_low, user_high)
    values (least(new.sender_id, new.receiver_id), greatest(new.sender_id, new.receiver_id))
    on conflict do nothing;
  end if;
  new.updated_at := now();
  return new;
end;
$function$;
