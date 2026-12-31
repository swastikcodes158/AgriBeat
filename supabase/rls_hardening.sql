-- ============================================================================
-- AgriBeat (Multi-Tenant) — Strict Supabase Row Level Security (RLS) Hardening
-- ============================================================================
-- IMPORTANT ROLLOUT ORDER:
--   1. Set server-only SESSION_SECRET and SUPABASE_SERVICE_ROLE_KEY in
--      `.env.local` AND Vercel Project Settings -> Environment Variables.
--   2. Deploy the updated Next.js app (so /api/admin/* and /api/auth/* run
--      with SUPABASE_SERVICE_ROLE_KEY).
--   3. THEN execute this script in Supabase SQL Editor.
--
-- Notes:
--   - `service_role` automatically bypasses RLS (used ONLY by server API routes).
--   - Public `anon` keys are blocked from direct admin writes on `employees`,
--     `villages_beat`, and `form_fields`, and blocked from scraping `employees`.
--   - Password/session RPCs (`login_with_mobile_password`,
--     `claim_employee_profile`, `verify_employee_session`,
--     `get_unclaimed_employees`, `register_employee_with_password`,
--     `set_employee_password`) should be `SECURITY DEFINER` with strict checks.
-- ============================================================================

-- 1. Enable RLS on every table
ALTER TABLE public.companies     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employees     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.villages_beat ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.farmers       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.retailers     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.form_fields   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activities    ENABLE ROW LEVEL SECURITY;

-- 2. Drop legacy overly-permissive policies if present
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN (
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN (
        'companies', 'employees', 'villages_beat',
        'farmers', 'retailers', 'form_fields', 'activities'
      )
  ) LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I', r.policyname, r.schemaname, r.tablename);
  END LOOP;
END $$;

-- 3. Revoke broad write privileges from anon / public on admin-only tables
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.companies     FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.employees     FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.villages_beat FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.form_fields   FROM anon;
REVOKE DELETE, TRUNCATE                 ON public.farmers       FROM anon;
REVOKE DELETE, TRUNCATE                 ON public.retailers     FROM anon;
REVOKE UPDATE, DELETE, TRUNCATE         ON public.activities    FROM anon;

-- 4. Explicit deny-by-default policies for anon on admin tables
--    (No anon SELECT/INSERT/UPDATE/DELETE policy on `employees` blocks direct
--     PostgREST scraping of mobile numbers & password_hash!)
--    Allow read-only public lookup of company code row needed by login UI.
CREATE POLICY "companies_anon_read_code"
  ON public.companies
  FOR SELECT
  TO anon
  USING (code = 'AGRIBEAT_DEMO');

--    Field App (/field) read/write rules while field uses anon client:
--    (Once /field is migrated to server API routes too, tighten these to service_role only.)
CREATE POLICY "villages_beat_anon_read"
  ON public.villages_beat
  FOR SELECT
  TO anon
  USING (region_name IS NOT NULL);

CREATE POLICY "form_fields_anon_read_active"
  ON public.form_fields
  FOR SELECT
  TO anon
  USING (is_active = true);

CREATE POLICY "farmers_anon_read"
  ON public.farmers
  FOR SELECT
  TO anon
  USING (true);

CREATE POLICY "farmers_anon_insert"
  ON public.farmers
  FOR INSERT
  TO anon
  WITH CHECK (mobile ~ '^[6-9][0-9]{9}$');

CREATE POLICY "farmers_anon_update"
  ON public.farmers
  FOR UPDATE
  TO anon
  USING (true)
  WITH CHECK (mobile ~ '^[6-9][0-9]{9}$');

CREATE POLICY "retailers_anon_read"
  ON public.retailers
  FOR SELECT
  TO anon
  USING (true);

CREATE POLICY "retailers_anon_insert"
  ON public.retailers
  FOR INSERT
  TO anon
  WITH CHECK (mobile ~ '^[6-9][0-9]{9}$');

CREATE POLICY "retailers_anon_update"
  ON public.retailers
  FOR UPDATE
  TO anon
  USING (true)
  WITH CHECK (mobile ~ '^[6-9][0-9]{9}$');

CREATE POLICY "activities_anon_read"
  ON public.activities
  FOR SELECT
  TO anon
  USING (true);

CREATE POLICY "activities_anon_insert"
  ON public.activities
  FOR INSERT
  TO anon
  WITH CHECK (emp_id IS NOT NULL AND village_id IS NOT NULL);

-- 5. Full access exclusively for Supabase service_role (server-side /api/admin/*)
CREATE POLICY "companies_service_role_all"     ON public.companies     FOR ALL TO service_role USING (true) WITH CHECK (true);
CREATE POLICY "employees_service_role_all"     ON public.employees     FOR ALL TO service_role USING (true) WITH CHECK (true);
CREATE POLICY "villages_beat_service_role_all" ON public.villages_beat FOR ALL TO service_role USING (true) WITH CHECK (true);
CREATE POLICY "farmers_service_role_all"       ON public.farmers       FOR ALL TO service_role USING (true) WITH CHECK (true);
CREATE POLICY "retailers_service_role_all"     ON public.retailers     FOR ALL TO service_role USING (true) WITH CHECK (true);
CREATE POLICY "form_fields_service_role_all"   ON public.form_fields   FOR ALL TO service_role USING (true) WITH CHECK (true);
CREATE POLICY "activities_service_role_all"    ON public.activities    FOR ALL TO service_role USING (true) WITH CHECK (true);

-- 6. Verification query — run after applying to confirm RLS is ON for all 7 tables
SELECT tablename, rowsecurity
FROM pg_tables
WHERE schemaname = 'public'
  AND tablename IN (
    'companies', 'employees', 'villages_beat',
    'farmers', 'retailers', 'form_fields', 'activities'
  )
ORDER BY tablename;
