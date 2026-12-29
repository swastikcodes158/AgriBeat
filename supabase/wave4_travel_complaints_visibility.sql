-- AgriBeat Wave 4: Odometer Travel Logs, Product Complaints & Role-Based Visibility
-- Multi-tenant safe, idempotent, safe to re-run in Supabase SQL Editor.

-- 1. Employee Odometer Rollup Columns
ALTER TABLE public.employees
  ADD COLUMN IF NOT EXISTS last_odometer_reading numeric,
  ADD COLUMN IF NOT EXISTS last_odometer_at timestamptz,
  ADD COLUMN IF NOT EXISTS total_logged_km numeric NOT NULL DEFAULT 0;

-- 2. Odometer Travel Logs (Day Start / Day End)
CREATE TABLE IF NOT EXISTS public.travel_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  emp_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  log_date date NOT NULL DEFAULT CURRENT_DATE,
  start_odometer numeric NOT NULL CHECK (start_odometer >= 0),
  start_photo_url text,
  started_at timestamptz NOT NULL DEFAULT now(),
  start_idempotency_key text,
  end_odometer numeric CHECK (end_odometer IS NULL OR end_odometer >= 0),
  end_photo_url text,
  ended_at timestamptz,
  end_idempotency_key text,
  distance_km numeric,
  status text NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'closed')),
  checkout_applied boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Ensure required columns exist if travel_logs was previously created with an older schema
ALTER TABLE public.travel_logs
  ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES public.companies(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS emp_id uuid REFERENCES public.employees(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS log_date date NOT NULL DEFAULT CURRENT_DATE,
  ADD COLUMN IF NOT EXISTS start_odometer numeric,
  ADD COLUMN IF NOT EXISTS start_photo_url text,
  ADD COLUMN IF NOT EXISTS started_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS start_idempotency_key text,
  ADD COLUMN IF NOT EXISTS end_odometer numeric,
  ADD COLUMN IF NOT EXISTS end_photo_url text,
  ADD COLUMN IF NOT EXISTS ended_at timestamptz,
  ADD COLUMN IF NOT EXISTS end_idempotency_key text,
  ADD COLUMN IF NOT EXISTS distance_km numeric,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'open',
  ADD COLUMN IF NOT EXISTS checkout_applied boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();

-- Backfill emp_id from legacy employee_id column if present
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'travel_logs'
      AND column_name = 'employee_id'
  ) THEN
    EXECUTE 'UPDATE public.travel_logs SET emp_id = employee_id WHERE emp_id IS NULL AND employee_id IS NOT NULL';
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS travel_logs_company_emp_date_idx
  ON public.travel_logs (company_id, emp_id, log_date DESC);

CREATE UNIQUE INDEX IF NOT EXISTS travel_logs_start_idemp_uidx
  ON public.travel_logs (company_id, start_idempotency_key)
  WHERE start_idempotency_key IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS travel_logs_end_idemp_uidx
  ON public.travel_logs (company_id, end_idempotency_key)
  WHERE end_idempotency_key IS NOT NULL;

-- 3. Product Complaints Module (5 Fixed Subdivisions)
CREATE TABLE IF NOT EXISTS public.product_complaints (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  emp_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  subdivision text NOT NULL
    CHECK (subdivision IN ('germination', 'vigour', 'physical_purity', 'crop_performance', 'other')),
  other_reason text,
  product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  product_name text NOT NULL,
  batch_number text NOT NULL,
  farmer_id uuid REFERENCES public.farmers(id) ON DELETE SET NULL,
  farmer_name text,
  distributor_id uuid REFERENCES public.distributors(id) ON DELETE SET NULL,
  distributor_name text,
  remarks text,
  photo_urls jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'in_review', 'resolved', 'rejected')),
  admin_notes text,
  reviewed_by uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  idempotency_key text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Ensure required columns exist if product_complaints was previously created with an older schema
ALTER TABLE public.product_complaints
  ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES public.companies(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS emp_id uuid REFERENCES public.employees(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS subdivision text,
  ADD COLUMN IF NOT EXISTS other_reason text,
  ADD COLUMN IF NOT EXISTS product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS product_name text,
  ADD COLUMN IF NOT EXISTS batch_number text,
  ADD COLUMN IF NOT EXISTS farmer_id uuid REFERENCES public.farmers(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS farmer_name text,
  ADD COLUMN IF NOT EXISTS distributor_id uuid REFERENCES public.distributors(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS distributor_name text,
  ADD COLUMN IF NOT EXISTS remarks text,
  ADD COLUMN IF NOT EXISTS photo_urls jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'open',
  ADD COLUMN IF NOT EXISTS admin_notes text,
  ADD COLUMN IF NOT EXISTS reviewed_by uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS idempotency_key text,
  ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();

-- Backfill emp_id from legacy employee_id column if present
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'product_complaints'
      AND column_name = 'employee_id'
  ) THEN
    EXECUTE 'UPDATE public.product_complaints SET emp_id = employee_id WHERE emp_id IS NULL AND employee_id IS NOT NULL';
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS product_complaints_company_status_idx
  ON public.product_complaints (company_id, status, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS product_complaints_idemp_uidx
  ON public.product_complaints (company_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

-- 4. Strict Tenant RLS Baseline (anon denied; server APIs enforce reporting tree via service_role)
ALTER TABLE public.travel_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_complaints ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "travel_logs_deny_anon" ON public.travel_logs;
CREATE POLICY "travel_logs_deny_anon"
  ON public.travel_logs FOR ALL TO anon USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS "product_complaints_deny_anon" ON public.product_complaints;
CREATE POLICY "product_complaints_deny_anon"
  ON public.product_complaints FOR ALL TO anon USING (false) WITH CHECK (false);

NOTIFY pgrst, 'reload schema';
