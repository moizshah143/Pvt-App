ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_username_format_check;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_username_format_check
  CHECK (username ~ '^[A-Za-z0-9_]{3,64}$');

CREATE OR REPLACE FUNCTION public.get_social_profile_preview(p_username text)
RETURNS TABLE(user_id uuid, username text, display_name text, avatar_url text, bio text, is_private boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_profile public.profiles%rowtype;
  v_connected boolean := false;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  IF length(btrim(coalesce(p_username,''))) < 3 OR length(p_username) > 64 THEN RETURN; END IF;
  SELECT * INTO v_profile FROM public.profiles p WHERE lower(p.username)=lower(btrim(p_username));
  IF NOT FOUND THEN RETURN; END IF;
  IF v_profile.user_id=v_uid THEN v_connected:=true;
  ELSE
    SELECT EXISTS(
      SELECT 1 FROM public.friendships f
      WHERE (f.user_low=v_uid AND f.user_high=v_profile.user_id)
         OR (f.user_high=v_uid AND f.user_low=v_profile.user_id)
    ) INTO v_connected;
    IF EXISTS(SELECT 1 FROM public.user_blocks b WHERE (b.blocker_id=v_uid AND b.blocked_id=v_profile.user_id) OR (b.blocker_id=v_profile.user_id AND b.blocked_id=v_uid)) THEN RETURN; END IF;
  END IF;
  RETURN QUERY SELECT v_profile.user_id,v_profile.username,
    CASE WHEN NOT coalesce(v_profile.is_private,true) OR v_connected THEN v_profile.display_name ELSE NULL END,
    CASE WHEN NOT coalesce(v_profile.is_private,true) OR v_connected THEN v_profile.avatar_url ELSE NULL END,
    CASE WHEN NOT coalesce(v_profile.is_private,true) OR v_connected THEN v_profile.bio ELSE NULL END,
    coalesce(v_profile.is_private,true);
END;
$function$;
