-- AgriBeat: Unified Sales & Targets Module (Schemes & Slabs removed)
-- Multi-tenant safe, idempotent, safe to re-run in Supabase SQL Editor.

-- 1. Remove deprecated Schemes & Slabs tables / flag if present
DROP TABLE IF EXISTS public.scheme_slabs CASCADE;
DROP TABLE IF EXISTS public.sales_schemes CASCADE;

ALTER TABLE public.companies
  DROP COLUMN IF EXISTS enable_schemes_targets;

-- 2. Per-Company Feature Flag (defaults FALSE — completely hidden & 404 until enabled)
ALTER TABLE public.companies
  ADD COLUMN IF NOT EXISTS enable_sales_targets boolean NOT NULL DEFAULT false;

-- 3. Unified Sales Targets table (supports period_label, packet & ₹ value targets, and LY historical baseline)
CREATE TABLE IF NOT EXISTS public.sales_targets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  emp_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  period_label text NOT NULL,
  target_packets integer NOT NULL DEFAULT 0 CHECK (target_packets >= 0),
  target_value numeric(14,2) NOT NULL DEFAULT 0 CHECK (target_value >= 0),
  last_year_packets integer NOT NULL DEFAULT 0 CHECK (last_year_packets >= 0),
  last_year_value numeric(14,2) NOT NULL DEFAULT 0 CHECK (last_year_value >= 0),
  created_by uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Upgrade legacy sales_targets tables safely (handles missing emp_id, employee_id, period_key, etc.)
ALTER TABLE public.sales_targets
  ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES public.companies(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS emp_id uuid REFERENCES public.employees(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS period_label text,
  ADD COLUMN IF NOT EXISTS target_packets integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS target_value numeric(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_year_packets integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_year_value numeric(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

DO $$
BEGIN
  -- Backfill emp_id from legacy employee_id if present, and relax NOT NULL on legacy column
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'sales_targets'
      AND column_name = 'employee_id'
  ) THEN
    EXECUTE 'UPDATE public.sales_targets SET emp_id = employee_id WHERE emp_id IS NULL';
    EXECUTE 'ALTER TABLE public.sales_targets ALTER COLUMN employee_id DROP NOT NULL';
  END IF;

  -- Backfill period_label from legacy period_key if present, and relax NOT NULL on legacy column
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'sales_targets'
      AND column_name = 'period_key'
  ) THEN
    EXECUTE 'UPDATE public.sales_targets SET period_label = period_key WHERE period_label IS NULL';
    EXECUTE 'ALTER TABLE public.sales_targets ALTER COLUMN period_key DROP NOT NULL';
  END IF;

  -- Backfill company_id from employees when missing on legacy rows
  UPDATE public.sales_targets st
  SET company_id = e.company_id
  FROM public.employees e
  WHERE st.company_id IS NULL
    AND st.emp_id = e.id;
END $$;

-- Ensure non-negative check constraints exist cleanly (idempotent)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'sales_targets_target_packets_check'
  ) THEN
    ALTER TABLE public.sales_targets
      ADD CONSTRAINT sales_targets_target_packets_check CHECK (target_packets >= 0);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'sales_targets_target_value_check'
  ) THEN
    ALTER TABLE public.sales_targets
      ADD CONSTRAINT sales_targets_target_value_check CHECK (target_value >= 0);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'sales_targets_last_year_packets_check'
  ) THEN
    ALTER TABLE public.sales_targets
      ADD CONSTRAINT sales_targets_last_year_packets_check CHECK (last_year_packets >= 0);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'sales_targets_last_year_value_check'
  ) THEN
    ALTER TABLE public.sales_targets
      ADD CONSTRAINT sales_targets_last_year_value_check CHECK (last_year_value >= 0);
  END IF;
END $$;

DROP INDEX IF EXISTS sales_targets_company_period_idx;
CREATE INDEX IF NOT EXISTS sales_targets_company_period_label_idx
  ON public.sales_targets (company_id, period_label, emp_id);

CREATE UNIQUE INDEX IF NOT EXISTS sales_targets_company_emp_period_uidx
  ON public.sales_targets (company_id, emp_id, period_label);

-- 4. Strict Tenant RLS (anon denied; reads/writes go through verified server APIs)
ALTER TABLE public.sales_targets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "sales_targets_deny_anon" ON public.sales_targets;
CREATE POLICY "sales_targets_deny_anon"
  ON public.sales_targets FOR ALL TO anon USING (false) WITH CHECK (false);

NOTIFY pgrst, 'reload schema';
