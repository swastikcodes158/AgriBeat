-- AgriBeat: Custom Positions & Recursive Downline Hierarchy Migration
-- Run this in Supabase SQL Editor (idempotent & safe to re-run).

CREATE TABLE IF NOT EXISTS public.company_positions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  position_name text NOT NULL,
  rank_level integer NOT NULL DEFAULT 10 CHECK (rank_level >= 1),
  can_edit_hierarchy boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS company_positions_company_name_uidx
  ON public.company_positions (company_id, lower(btrim(position_name)));

CREATE INDEX IF NOT EXISTS company_positions_company_rank_idx
  ON public.company_positions (company_id, rank_level ASC);

ALTER TABLE public.employees
  ADD COLUMN IF NOT EXISTS position_id uuid REFERENCES public.company_positions(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS employees_company_position_idx
  ON public.employees (company_id, position_id);

CREATE INDEX IF NOT EXISTS employees_company_manager_idx
  ON public.employees (company_id, manager_id);

-- Strict RLS: deny direct anon mutations; reads/writes go through server API using service_role.
ALTER TABLE public.company_positions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "company_positions_no_anon_write" ON public.company_positions;
CREATE POLICY "company_positions_no_anon_write"
  ON public.company_positions
  FOR ALL
  TO anon
  USING (false)
  WITH CHECK (false);

-- Recursive downline traversal helper returning root employee + all direct & indirect reports
CREATE OR REPLACE FUNCTION public.get_downline_employee_ids(
  p_company_id uuid,
  p_root_emp_id uuid
)
RETURNS TABLE (emp_id uuid)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH RECURSIVE tree AS (
    SELECT e.id, 0 AS depth
    FROM public.employees e
    WHERE e.company_id = p_company_id
      AND e.id = p_root_emp_id
    UNION
    SELECT child.id, t.depth + 1
    FROM public.employees child
    INNER JOIN tree t ON child.manager_id = t.id
    WHERE child.company_id = p_company_id
      AND t.depth < 20
  )
  SELECT DISTINCT id AS emp_id FROM tree;
$$;
