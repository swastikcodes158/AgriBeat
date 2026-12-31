-- AgriBeat: Structured Product Packing Sizes (KG) & Downstream Weight Columns
-- Multi-tenant safe, idempotent, safe to re-run in Supabase SQL Editor.

-- 1. Products: structured packing_sizes [{ label, size_kg }] + optional default pack_weight_kg
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS packing_sizes jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS pack_weight_kg numeric(12,3);

-- 2. Sales Orders: exact persisted weight in KG
ALTER TABLE public.sales_orders
  ADD COLUMN IF NOT EXISTS total_kg numeric(14,3) NOT NULL DEFAULT 0;

-- 3. Activities: persisted sown & next-year planned weights in KG
ALTER TABLE public.activities
  ADD COLUMN IF NOT EXISTS sown_crop_kg numeric(14,3) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS next_year_planned_kg numeric(14,3) NOT NULL DEFAULT 0;

-- Backfill products.packing_sizes from legacy packing_types string arrays where empty
UPDATE public.products p
SET packing_sizes = COALESCE(
  (
    SELECT jsonb_agg(
      jsonb_build_object(
        'label', trim(elem),
        'size_kg',
          CASE
            WHEN lower(elem) ~ '([0-9]+(\.[0-9]+)?)\s*(kg|kgs|kilo|kilogram)' THEN
              (substring(lower(elem) FROM '([0-9]+(\.[0-9]+)?)\s*(?:kg|kgs|kilo|kilogram)'))::numeric
            WHEN lower(elem) ~ '([0-9]+(\.[0-9]+)?)\s*(g|gm|gms|gram|grams)' THEN
              round(((substring(lower(elem) FROM '([0-9]+(\.[0-9]+)?)\s*(?:g|gm|gms|gram|grams)'))::numeric / 1000.0), 3)
            ELSE 1
          END
      )
    )
    FROM jsonb_array_elements_text(COALESCE(p.packing_types, '[]'::jsonb)) AS elem
    WHERE trim(elem) <> ''
  ),
  '[]'::jsonb
)
WHERE COALESCE(jsonb_array_length(p.packing_sizes), 0) = 0
  AND COALESCE(jsonb_array_length(p.packing_types), 0) > 0;

NOTIFY pgrst, 'reload schema';
