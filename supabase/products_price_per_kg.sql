-- AgriBeat: Add price_per_kg column to public.products
-- Multi-tenant safe, idempotent, safe to re-run in Supabase SQL Editor.

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS price_per_kg numeric(12,2) NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'products_price_per_kg_check'
  ) THEN
    ALTER TABLE public.products
      ADD CONSTRAINT products_price_per_kg_check CHECK (price_per_kg >= 0);
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
