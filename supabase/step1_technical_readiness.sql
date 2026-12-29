-- AgriBeat Step 1 Technical Readiness Migration
-- Multi-tenant safe, idempotent, safe to re-run in Supabase SQL Editor.

-- 1. Per-Company Single-Device Lock & GPS Policy Columns
ALTER TABLE public.companies
  ADD COLUMN IF NOT EXISTS enforce_single_device boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS gps_max_radius_meters integer NOT NULL DEFAULT 5000,
  ADD COLUMN IF NOT EXISTS gps_max_accuracy_meters integer NOT NULL DEFAULT 150;

-- 2. Employee Device Binding & Admin Reset Audit Columns
ALTER TABLE public.employees
  ADD COLUMN IF NOT EXISTS bound_device_id text,
  ADD COLUMN IF NOT EXISTS device_reset_at timestamptz,
  ADD COLUMN IF NOT EXISTS device_reset_by uuid REFERENCES public.employees(id) ON DELETE SET NULL;

-- 3. Idempotency Keys, Server GPS Status & Photo Proof Attachments
ALTER TABLE public.activities
  ADD COLUMN IF NOT EXISTS idempotency_key text,
  ADD COLUMN IF NOT EXISTS gps_accuracy_meters numeric,
  ADD COLUMN IF NOT EXISTS gps_status text,
  ADD COLUMN IF NOT EXISTS gps_distance_meters numeric,
  ADD COLUMN IF NOT EXISTS photo_urls jsonb NOT NULL DEFAULT '[]'::jsonb;

-- Normalize any legacy gps_status values before enforcing the check constraint
UPDATE public.activities
SET gps_status = CASE
  WHEN lower(replace(btrim(gps_status), ' ', '_')) IN ('verified', 'ok', 'within_radius', 'valid', 'gps_verified', 'true', 'yes', 'in_range')
    THEN 'verified'
  WHEN lower(replace(btrim(gps_status), ' ', '_')) IN ('out_of_range', 'outside_radius', 'outside', 'far', 'flagged', 'mismatch')
    THEN 'out_of_range'
  WHEN lower(replace(btrim(gps_status), ' ', '_')) IN ('low_accuracy', 'poor_accuracy', 'weak', 'poor')
    THEN 'low_accuracy'
  ELSE 'unverified'
END
WHERE gps_status IS NOT NULL
  AND gps_status NOT IN ('verified', 'out_of_range', 'low_accuracy', 'unverified');

ALTER TABLE public.activities
  DROP CONSTRAINT IF EXISTS activities_gps_status_check;

ALTER TABLE public.activities
  ADD CONSTRAINT activities_gps_status_check
  CHECK (
    gps_status IS NULL OR
    gps_status IN ('verified', 'out_of_range', 'low_accuracy', 'unverified')
  );

CREATE UNIQUE INDEX IF NOT EXISTS activities_company_idempotency_uidx
  ON public.activities (company_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

ALTER TABLE public.sales_orders
  ADD COLUMN IF NOT EXISTS idempotency_key text;

CREATE UNIQUE INDEX IF NOT EXISTS sales_orders_company_idempotency_uidx
  ON public.sales_orders (company_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

-- 4. Recursive Hierarchy Helper for Multi-Tier RLS Policies
CREATE OR REPLACE FUNCTION public.is_in_employee_downline(
  p_company_id uuid,
  p_manager_id uuid,
  p_target_emp_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  WITH RECURSIVE downline AS (
    SELECT id FROM public.employees
    WHERE company_id = p_company_id AND id = p_manager_id
    UNION
    SELECT e.id FROM public.employees e
    INNER JOIN downline d ON e.manager_id = d.id
    WHERE e.company_id = p_company_id
  )
  SELECT EXISTS (
    SELECT 1 FROM downline WHERE id = p_target_emp_id
  );
$$;

REVOKE ALL ON FUNCTION public.is_in_employee_downline(uuid, uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_in_employee_downline(uuid, uuid, uuid) TO service_role;

-- 5. Strict Tenant RLS Baseline (anon denied; server API uses service_role with verified session)
ALTER TABLE public.companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.villages_beat ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.farmers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.retailers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_orders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "activities_deny_anon" ON public.activities;
CREATE POLICY "activities_deny_anon"
  ON public.activities FOR ALL TO anon USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS "sales_orders_deny_anon" ON public.sales_orders;
CREATE POLICY "sales_orders_deny_anon"
  ON public.sales_orders FOR ALL TO anon USING (false) WITH CHECK (false);

-- 6. Private Storage Bucket for Activity Photo Proofs (run safely with ON CONFLICT DO NOTHING)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'activity-proofs',
  'activity-proofs',
  false,
  2097152,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

NOTIFY pgrst, 'reload schema';
