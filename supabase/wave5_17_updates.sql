-- AgriBeat Wave 5 Updates Migration
-- Multi-tenant safe, idempotent, safe to re-run in Supabase SQL Editor.

-- 1. Product Complaint packet counts (Item #2)
ALTER TABLE public.product_complaints
  ADD COLUMN IF NOT EXISTS packets_purchased integer,
  ADD COLUMN IF NOT EXISTS packets_with_complaint integer;

-- 2. Dynamic Retailer crop potentials (Item #8)
ALTER TABLE public.retailers
  ADD COLUMN IF NOT EXISTS crop_potentials jsonb NOT NULL DEFAULT '[]'::jsonb;

-- 3. Ensure second demo TBM account (9000000003) exists for Login & Leaderboard (Item #15)
DO $$
DECLARE
  v_company_id uuid;
  v_emp_id uuid;
BEGIN
  SELECT id INTO v_company_id
  FROM public.companies
  WHERE id = '11111111-1111-4111-8111-111111111111'
     OR code = 'AGRIBEAT_DEMO'
  ORDER BY CASE WHEN id = '11111111-1111-4111-8111-111111111111' THEN 0 ELSE 1 END
  LIMIT 1;

  IF v_company_id IS NOT NULL THEN
    SELECT id INTO v_emp_id
    FROM public.employees
    WHERE company_id = v_company_id AND mobile = '9000000003'
    LIMIT 1;

    IF v_emp_id IS NULL THEN
      INSERT INTO public.employees (
        company_id, emp_code, name, mobile, designation, region_name,
        access_status, employment_type, total_points, is_claimed, is_active
      )
      VALUES (
        v_company_id, 'DEMO-TBM-02', 'Priya Sharma (Demo TBM 2)', '9000000003',
        'TBM', 'West Zone', 'active', 'permanent', 12, true, true
      )
      RETURNING id INTO v_emp_id;
    ELSE
      UPDATE public.employees
      SET access_status = 'active', is_active = true
      WHERE id = v_emp_id;
    END IF;

    -- Set demo password if RPC exists
    IF EXISTS (
      SELECT 1 FROM pg_proc WHERE proname = 'set_employee_password'
    ) AND v_emp_id IS NOT NULL THEN
      PERFORM public.set_employee_password(v_emp_id, 'Demo@1234', v_emp_id);
    END IF;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
