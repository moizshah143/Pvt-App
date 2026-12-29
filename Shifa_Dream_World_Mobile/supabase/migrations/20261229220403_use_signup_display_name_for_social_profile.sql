create or replace function public.handle_new_social_profile()
returns trigger
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_base text;
  v_username text;
  v_display_name text;
begin
  v_base := lower(regexp_replace(coalesce(split_part(new.email, '@', 1), 'member'), '[^a-zA-Z0-9_]', '', 'g'));
  if char_length(v_base) < 3 then v_base := 'member'; end if;
  v_username := left(v_base, 14) || '_' || left(replace(new.id::text, '-', ''), 7);
  v_display_name := btrim(coalesce(new.raw_user_meta_data->>'display_name', ''));
  if char_length(v_display_name) < 2 or char_length(v_display_name) > 40 then
    v_display_name := coalesce(nullif(split_part(new.email, '@', 1), ''), 'New member');
  end if;
  insert into public.profiles(user_id, display_name, username)
  values (new.id, v_display_name, v_username)
  on conflict (user_id) do nothing;
  return new;
end;
$function$;