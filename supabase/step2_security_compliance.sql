-- AgriBeat Step 2 Security, Privacy & Compliance Migration
-- Multi-tenant safe, idempotent, safe to re-run in Supabase SQL Editor.

-- 1. DPDP Consent, Forced Session Revocation & Bulk Export Guardrails
ALTER TABLE public.employees
  ADD COLUMN IF NOT EXISTS consent_accepted_at timestamptz,
  ADD COLUMN IF NOT EXISTS consent_version text,
  ADD COLUMN IF NOT EXISTS session_revoked_at timestamptz,
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS can_export_bulk boolean NOT NULL DEFAULT false;

ALTER TABLE public.companies
  ADD COLUMN IF NOT EXISTS allow_manager_bulk_export boolean NOT NULL DEFAULT false;

-- 2. Immutable Tenant-Scoped Audit Logs Table
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  actor_employee_id uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id text,
  before_json jsonb,
  after_json jsonb,
  ip_address text,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS audit_logs_company_created_idx
  ON public.audit_logs (company_id, created_at DESC);

CREATE INDEX IF NOT EXISTS audit_logs_company_action_idx
  ON public.audit_logs (company_id, action, created_at DESC);

-- 3. Strict Tenant RLS Baseline (anon denied; reads/writes go through verified server APIs)
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "audit_logs_deny_anon" ON public.audit_logs;
CREATE POLICY "audit_logs_deny_anon"
  ON public.audit_logs FOR ALL TO anon USING (false) WITH CHECK (false);

NOTIFY pgrst, 'reload schema';
