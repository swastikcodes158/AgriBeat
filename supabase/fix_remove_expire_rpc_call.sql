-- AgriBeat: Fix stale Supabase DB call to removed expire_temporary_employees()
-- Run this in Supabase SQL Editor ONLY if login_with_mobile_password() still throws:
--   "function expire_temporary_employees() does not exist"
--
-- Option A (recommended): Inspect login_with_mobile_password() and remove any
-- PERFORM public.expire_temporary_employees(); line:
SELECT pg_get_functiondef(oid)
FROM pg_proc
WHERE pronamespace = 'public'::regnamespace
  AND proname IN ('login_with_mobile_password', 'verify_employee_session');

-- Option B (instant safe compatibility stub so stale DB functions stop failing):
CREATE OR REPLACE FUNCTION public.expire_temporary_employees()
RETURNS integer
LANGUAGE sql
SECURITY DEFINER
AS $$
  SELECT 0;
$$;

REVOKE ALL ON FUNCTION public.expire_temporary_employees() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.expire_temporary_employees() TO service_role, anon, authenticated;

NOTIFY pgrst, 'reload schema';
