-- AgriBeat: Village Center Coordinates, Farmer/Retailer Scope & Retailer Potential
-- Run this in Supabase SQL Editor (idempotent & safe to re-run).

-- 1. Add center_lat, center_lng, and scope columns on villages_beat
ALTER TABLE public.villages_beat
  ADD COLUMN IF NOT EXISTS center_lat double precision,
  ADD COLUMN IF NOT EXISTS center_lng double precision,
  ADD COLUMN IF NOT EXISTS scope text NOT NULL DEFAULT 'farmer';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'villages_beat_scope_check'
  ) THEN
    ALTER TABLE public.villages_beat
      ADD CONSTRAINT villages_beat_scope_check
      CHECK (scope IN ('farmer', 'retailer'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS villages_beat_company_scope_idx
  ON public.villages_beat (company_id, scope);

-- 2. Add Retailer Rabi & Kharif potential columns on retailers
ALTER TABLE public.retailers
  ADD COLUMN IF NOT EXISTS rabi_potential_kg numeric,
  ADD COLUMN IF NOT EXISTS kharif_potential_kg numeric;

-- 3. Update add_field_village RPC to accept nullable center_lat/center_lng and scope
CREATE OR REPLACE FUNCTION public.add_field_village(
  p_company_id uuid,
  p_emp_id uuid,
  p_region text,
  p_district text,
  p_tehsil text,
  p_village_name text,
  p_rabi_corn_potential_kg numeric DEFAULT 0,
  p_kharif_corn_potential_kg numeric DEFAULT 0,
  p_lat double precision DEFAULT NULL,
  p_lng double precision DEFAULT NULL,
  p_center_lat double precision DEFAULT NULL,
  p_center_lng double precision DEFAULT NULL,
  p_scope text DEFAULT 'farmer'
)
RETURNS public.villages_beat
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_scope text;
  v_lat double precision;
  v_lng double precision;
  v_row public.villages_beat;
BEGIN
  v_scope := CASE
    WHEN lower(btrim(coalesce(p_scope, 'farmer'))) = 'retailer' THEN 'retailer'
    ELSE 'farmer'
  END;
  v_lat := coalesce(p_center_lat, p_lat);
  v_lng := coalesce(p_center_lng, p_lng);

  INSERT INTO public.villages_beat (
    company_id,
    region_name,
    district,
    taluka,
    tehsil,
    village_name,
    rabi_corn_potential_kg,
    kharif_corn_potential_kg,
    lat,
    lng,
    center_lat,
    center_lng,
    scope,
    assigned_emp_id
  )
  VALUES (
    p_company_id,
    coalesce(nullif(btrim(p_region), ''), 'West Zone'),
    btrim(p_district),
    btrim(p_tehsil),
    btrim(p_tehsil),
    btrim(p_village_name),
    coalesce(p_rabi_corn_potential_kg, 0),
    coalesce(p_kharif_corn_potential_kg, 0),
    p_lat,
    p_lng,
    v_lat,
    v_lng,
    v_scope,
    p_emp_id
  )
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;
