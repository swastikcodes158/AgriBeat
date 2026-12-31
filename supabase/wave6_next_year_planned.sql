-- AgriBeat Wave 6: Next Year Planned Packets on activities
-- Idempotent, safe to re-run in Supabase SQL Editor.

ALTER TABLE public.activities
  ADD COLUMN IF NOT EXISTS next_year_planned_packets integer NOT NULL DEFAULT 0;

NOTIFY pgrst, 'reload schema';
