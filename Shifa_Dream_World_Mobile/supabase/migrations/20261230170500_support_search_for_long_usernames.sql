CREATE OR REPLACE FUNCTION public.search_social_profiles(p_query text)
RETURNS TABLE(user_id uuid, display_name text, username text, avatar_url text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_query text := btrim(coalesce(p_query, ''));
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  IF length(v_query) < 2 OR length(v_query) > 64 THEN RETURN; END IF;
  IF NOT private.consume_rate_limit(v_uid, 'social_profile_search', 30, interval '1 minute') THEN
    RAISE EXCEPTION 'Search limit reached. Please wait a minute and try again.';
  END IF;

  RETURN QUERY
  SELECT
    p.user_id,
    CASE WHEN NOT coalesce(p.is_private, true)
      OR EXISTS (SELECT 1 FROM public.friendships f
        WHERE (f.user_low = v_uid AND f.user_high = p.user_id)
           OR (f.user_high = v_uid AND f.user_low = p.user_id))
      OR EXISTS (SELECT 1 FROM public.room_members mine
        JOIN public.room_members peer ON peer.room_id = mine.room_id
        WHERE mine.user_id = v_uid AND peer.user_id = p.user_id)
      THEN p.display_name ELSE NULL END,
    p.username,
    CASE WHEN NOT coalesce(p.is_private, true)
      OR EXISTS (SELECT 1 FROM public.friendships f
        WHERE (f.user_low = v_uid AND f.user_high = p.user_id)
           OR (f.user_high = v_uid AND f.user_low = p.user_id))
      OR EXISTS (SELECT 1 FROM public.room_members mine
        JOIN public.room_members peer ON peer.room_id = mine.room_id
        WHERE mine.user_id = v_uid AND peer.user_id = p.user_id)
      THEN p.avatar_url ELSE NULL END
  FROM public.profiles p
  WHERE p.user_id <> v_uid
    AND (p.username ILIKE '%' || v_query || '%'
      OR (NOT coalesce(p.is_private, true) AND p.display_name ILIKE '%' || v_query || '%'))
  ORDER BY CASE WHEN lower(p.username) = lower(v_query) THEN 0 ELSE 1 END, p.username
  LIMIT 20;
END;
$function$;