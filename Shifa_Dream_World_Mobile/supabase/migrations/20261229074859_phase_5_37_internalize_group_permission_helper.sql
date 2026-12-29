-- Keep the permission helper internal; callers use it from SECURITY DEFINER RPCs.
REVOKE ALL ON FUNCTION public.group_admin_permission(uuid, text) FROM PUBLIC, anon, authenticated;
