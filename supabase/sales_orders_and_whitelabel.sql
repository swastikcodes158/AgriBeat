-- AgriBeat: White-Label Demo Tenant, Sales Orders & Stock Point Notifications Migration
-- Run this in Supabase SQL Editor (idempotent & safe to re-run).

-- 1. Neutral Demo Company Tenant
INSERT INTO public.companies (id, code, name)
VALUES (
  '11111111-1111-4111-8111-111111111111',
  'AGRIBEAT_DEMO',
  'AgriBeat Demo Seeds'
)
ON CONFLICT (id) DO UPDATE
SET code = EXCLUDED.code,
    name = EXCLUDED.name;

-- 2. Sales Orders Table
CREATE TABLE IF NOT EXISTS public.sales_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  order_number text NOT NULL UNIQUE,
  distributor_name text NOT NULL,
  distributor_mobile text,
  territory text,
  stock_point_name text NOT NULL,
  stock_point_contact text,
  items_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  total_packets integer NOT NULL DEFAULT 0,
  total_amount numeric NOT NULL DEFAULT 0,
  remarks text,
  status text NOT NULL DEFAULT 'PENDING_ADMIN_APPROVAL'
    CHECK (status IN ('PENDING_ADMIN_APPROVAL', 'PENDING_TBM_APPROVAL', 'APPROVED_SENT_TO_STOCK_POINT', 'REJECTED', 'DISPATCHED')),
  created_by uuid NOT NULL REFERENCES public.employees(id),
  approver_tbm_id uuid REFERENCES public.employees(id),
  approved_at timestamptz,
  rejected_at timestamptz,
  rejected_by uuid REFERENCES public.employees(id),
  rejection_reason text,
  stock_point_notified_at timestamptz,
  dispatched_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Idempotent alignment columns for existing sales_orders tables
ALTER TABLE public.sales_orders
  ADD COLUMN IF NOT EXISTS distributor_mobile text,
  ADD COLUMN IF NOT EXISTS territory text,
  ADD COLUMN IF NOT EXISTS stock_point_name text,
  ADD COLUMN IF NOT EXISTS stock_point_contact text,
  ADD COLUMN IF NOT EXISTS items_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS total_packets integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_amount numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS remarks text,
  ADD COLUMN IF NOT EXISTS approver_tbm_id uuid REFERENCES public.employees(id),
  ADD COLUMN IF NOT EXISTS approved_at timestamptz,
  ADD COLUMN IF NOT EXISTS rejected_at timestamptz,
  ADD COLUMN IF NOT EXISTS rejected_by uuid REFERENCES public.employees(id),
  ADD COLUMN IF NOT EXISTS rejection_reason text,
  ADD COLUMN IF NOT EXISTS stock_point_notified_at timestamptz,
  ADD COLUMN IF NOT EXISTS dispatched_at timestamptz,
  ADD COLUMN IF NOT EXISTS original_total_packets integer,
  ADD COLUMN IF NOT EXISTS edited_by uuid REFERENCES public.employees(id),
  ADD COLUMN IF NOT EXISTS edited_at timestamptz,
  ADD COLUMN IF NOT EXISTS edit_notes text,
  ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();

-- Ensure status CHECK constraint allows both PENDING_ADMIN_APPROVAL and PENDING_TBM_APPROVAL
ALTER TABLE public.sales_orders
  DROP CONSTRAINT IF EXISTS sales_orders_status_check;
ALTER TABLE public.sales_orders
  ADD CONSTRAINT sales_orders_status_check
  CHECK (status IN ('PENDING_ADMIN_APPROVAL', 'PENDING_TBM_APPROVAL', 'APPROVED_SENT_TO_STOCK_POINT', 'REJECTED', 'DISPATCHED'));

CREATE INDEX IF NOT EXISTS sales_orders_company_status_idx
  ON public.sales_orders (company_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS sales_orders_created_by_idx
  ON public.sales_orders (created_by, created_at DESC);

-- 3. Stock Point Notifications Table
CREATE TABLE IF NOT EXISTS public.stock_point_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  sales_order_id uuid NOT NULL REFERENCES public.sales_orders(id) ON DELETE CASCADE,
  order_number text NOT NULL,
  stock_point_name text NOT NULL,
  stock_point_contact text,
  distributor_name text NOT NULL,
  total_packets integer NOT NULL DEFAULT 0,
  total_amount numeric NOT NULL DEFAULT 0,
  summary_text text NOT NULL,
  status text NOT NULL DEFAULT 'SENT'
    CHECK (status IN ('SENT', 'ACKNOWLEDGED', 'DISPATCHED')),
  notified_by uuid REFERENCES public.employees(id),
  notified_at timestamptz NOT NULL DEFAULT now(),
  acknowledged_at timestamptz
);

-- Idempotent alignment columns for existing stock_point_notifications tables
ALTER TABLE public.stock_point_notifications
  ADD COLUMN IF NOT EXISTS order_number text,
  ADD COLUMN IF NOT EXISTS stock_point_name text,
  ADD COLUMN IF NOT EXISTS stock_point_contact text,
  ADD COLUMN IF NOT EXISTS distributor_name text,
  ADD COLUMN IF NOT EXISTS total_packets integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_amount numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS summary_text text,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'SENT',
  ADD COLUMN IF NOT EXISTS notified_by uuid REFERENCES public.employees(id),
  ADD COLUMN IF NOT EXISTS notified_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS acknowledged_at timestamptz;

CREATE INDEX IF NOT EXISTS stock_point_notifications_company_idx
  ON public.stock_point_notifications (company_id, notified_at DESC);

-- Strict RLS: mutations/reads go through authenticated server API routes using service_role.
ALTER TABLE public.sales_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_point_notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "sales_orders_deny_anon" ON public.sales_orders;
CREATE POLICY "sales_orders_deny_anon"
  ON public.sales_orders FOR ALL TO anon USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS "stock_point_notifications_deny_anon" ON public.stock_point_notifications;
CREATE POLICY "stock_point_notifications_deny_anon"
  ON public.stock_point_notifications FOR ALL TO anon USING (false) WITH CHECK (false);

-- Refresh PostgREST schema cache so newly added columns are immediately visible
NOTIFY pgrst, 'reload schema';
