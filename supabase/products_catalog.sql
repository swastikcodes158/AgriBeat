-- AgriBeat: Tenant Product Catalog & Packing Types Migration
-- Run this in Supabase SQL Editor (idempotent & safe to re-run).

CREATE TABLE IF NOT EXISTS public.products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  name text NOT NULL,
  product_code text,
  crop_name text NOT NULL,
  price_per_kg numeric(12,2) NOT NULL DEFAULT 0 CHECK (price_per_kg >= 0),
  packing_types jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS products_company_active_idx
  ON public.products (company_id, is_active, name);

-- Strict RLS: mutations/reads go through authenticated server API routes using service_role.
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "products_deny_anon" ON public.products;
CREATE POLICY "products_deny_anon"
  ON public.products FOR ALL TO anon USING (false) WITH CHECK (false);
