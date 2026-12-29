-- AgriBeat Village Potentials Upgrade (Corn / Bajra / Others + Custom Potentials)
-- Multi-tenant safe, idempotent, backward-compatible with legacy rabi/kharif columns.

ALTER TABLE public.villages_beat
  ADD COLUMN IF NOT EXISTS corn_potential_kg numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS bajra_potential_kg numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS others_potential_kg numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS custom_potentials jsonb NOT NULL DEFAULT '[]'::jsonb;

-- Ensure coordinates allow safe manual edits
ALTER TABLE public.villages_beat
  ADD COLUMN IF NOT EXISTS lat double precision,
  ADD COLUMN IF NOT EXISTS lng double precision,
  ADD COLUMN IF NOT EXISTS tehsil text;

NOTIFY pgrst, 'reload schema';
