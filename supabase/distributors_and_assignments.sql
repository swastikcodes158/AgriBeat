-- AgriBeat: Employee-Wise Distributor Management & Assignments Migration
-- Run this in Supabase SQL Editor (idempotent & safe to re-run).

CREATE TABLE IF NOT EXISTS public.distributors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  name text NOT NULL,
  distributor_code text,
  mobile text,
  territory_name text,
  default_stock_point_name text,
  default_stock_point_contact text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS distributors_company_active_idx
  ON public.distributors (company_id, is_active, name);

CREATE TABLE IF NOT EXISTS public.distributor_employee_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  distributor_id uuid NOT NULL REFERENCES public.distributors(id) ON DELETE CASCADE,
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  assigned_by uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (distributor_id, employee_id)
);

ALTER TABLE public.distributor_employee_assignments
  ADD COLUMN IF NOT EXISTS assigned_by uuid REFERENCES public.employees(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS dist_emp_assign_emp_idx
  ON public.distributor_employee_assignments (company_id, employee_id);

-- Drop prior version if parameter names differed (e.g. p_employee_id vs p_emp_id)
DROP FUNCTION IF EXISTS public.set_employee_distributors(uuid, uuid, uuid[], uuid);

-- Atomic RPC to replace an employee's mapped distributors in one transaction
CREATE OR REPLACE FUNCTION public.set_employee_distributors(
  p_company_id uuid,
  p_emp_id uuid,
  p_distributor_ids uuid[],
  p_assigned_by uuid DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  IF p_distributor_ids IS NULL OR array_length(p_distributor_ids, 1) IS NULL THEN
    DELETE FROM public.distributor_employee_assignments
    WHERE company_id = p_company_id
      AND employee_id = p_emp_id;
    RETURN;
  END IF;

  DELETE FROM public.distributor_employee_assignments
  WHERE company_id = p_company_id
    AND employee_id = p_emp_id
    AND NOT (distributor_id = ANY(p_distributor_ids));

  INSERT INTO public.distributor_employee_assignments (
    company_id,
    distributor_id,
    employee_id,
    assigned_by
  )
  SELECT p_company_id, dist_id, p_emp_id, p_assigned_by
  FROM unnest(p_distributor_ids) AS dist_id
  ON CONFLICT (distributor_id, employee_id) DO UPDATE
    SET assigned_by = EXCLUDED.assigned_by;
END;
$$;

REVOKE ALL ON FUNCTION public.set_employee_distributors(uuid, uuid, uuid[], uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_employee_distributors(uuid, uuid, uuid[], uuid) TO service_role;

ALTER TABLE public.sales_orders
  ADD COLUMN IF NOT EXISTS distributor_id uuid REFERENCES public.distributors(id) ON DELETE SET NULL;

-- Strict RLS: mutations/reads go through authenticated server API routes using service_role.
ALTER TABLE public.distributors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.distributor_employee_assignments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "distributors_deny_anon" ON public.distributors;
CREATE POLICY "distributors_deny_anon"
  ON public.distributors FOR ALL TO anon USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS "dist_emp_assignments_deny_anon" ON public.distributor_employee_assignments;
CREATE POLICY "dist_emp_assignments_deny_anon"
  ON public.distributor_employee_assignments FOR ALL TO anon USING (false) WITH CHECK (false);
