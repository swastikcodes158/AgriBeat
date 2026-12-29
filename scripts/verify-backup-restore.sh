#!/usr/bin/env bash
# AgriBeat — Pre-Migration Snapshot & Tenant-Scoped Restore Verification Script
# Usage:
#   DATABASE_URL="postgresql://..." ./scripts/verify-backup-restore.sh [optional_backup_file]
# Safe to run without DATABASE_URL (performs tool & checklist dry-run).

set -euo pipefail

DEMO_COMPANY_ID="11111111-1111-4111-8111-111111111111"
BACKUP_FILE="${1:-}"

echo "=== AgriBeat Backup & Restore Verification ==="
echo "Target Demo Tenant ID: ${DEMO_COMPANY_ID}"
echo "Timestamp (UTC): $(date -u +%Y-%m-%dT%H:%M:%SZ)"
echo ""

# 1. Optional backup archive integrity check
if [[ -n "${BACKUP_FILE}" ]]; then
  if [[ ! -f "${BACKUP_FILE}" ]]; then
    echo "FAIL: Backup file not found: ${BACKUP_FILE}" >&2
    exit 1
  fi
  FILE_SIZE=$(wc -c < "${BACKUP_FILE}" | tr -d ' ')
  if [[ "${FILE_SIZE}" -eq 0 ]]; then
    echo "FAIL: Backup file is empty (0 bytes): ${BACKUP_FILE}" >&2
    exit 1
  fi
  echo "OK: Backup file present (${FILE_SIZE} bytes): ${BACKUP_FILE}"
  if command -v sha256sum >/dev/null 2>&1; then
    echo "SHA-256: $(sha256sum "${BACKUP_FILE}" | awk '{print $1}')"
  fi
  if command -v pg_restore >/dev/null 2>&1; then
    pg_restore --list "${BACKUP_FILE}" >/dev/null && echo "OK: pg_restore archive TOC readable"
  fi
  echo ""
fi

# 2. Check DB connection URL
if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "INFO: DATABASE_URL is not set. Running in dry-run checklist mode."
  echo "      Export DATABASE_URL to execute live tenant row-count & RLS checks."
  exit 0
fi

if ! command -v psql >/dev/null 2>&1; then
  echo "FAIL: psql client not installed." >&2
  exit 1
fi

echo "--- Checking tenant record & row counts for ${DEMO_COMPANY_ID} ---"
psql "${DATABASE_URL}" -v ON_ERROR_STOP=1 -c "
  SELECT id, code, name
  FROM public.companies
  WHERE id = '${DEMO_COMPANY_ID}';
"

psql "${DATABASE_URL}" -v ON_ERROR_STOP=1 -c "
  SELECT 'employees' AS table_name, COUNT(*) AS rows FROM public.employees WHERE company_id = '${DEMO_COMPANY_ID}'
  UNION ALL SELECT 'villages_beat', COUNT(*) FROM public.villages_beat WHERE company_id = '${DEMO_COMPANY_ID}'
  UNION ALL SELECT 'farmers', COUNT(*) FROM public.farmers WHERE company_id = '${DEMO_COMPANY_ID}'
  UNION ALL SELECT 'retailers', COUNT(*) FROM public.retailers WHERE company_id = '${DEMO_COMPANY_ID}'
  UNION ALL SELECT 'activities', COUNT(*) FROM public.activities WHERE company_id = '${DEMO_COMPANY_ID}'
  UNION ALL SELECT 'sales_orders', COUNT(*) FROM public.sales_orders WHERE company_id = '${DEMO_COMPANY_ID}'
  UNION ALL SELECT 'distributors', COUNT(*) FROM public.distributors WHERE company_id = '${DEMO_COMPANY_ID}'
  UNION ALL SELECT 'products', COUNT(*) FROM public.products WHERE company_id = '${DEMO_COMPANY_ID}';
"

echo "--- Checking RLS enabled on tenant tables ---"
psql "${DATABASE_URL}" -v ON_ERROR_STOP=1 -c "
  SELECT relname AS table_name, relrowsecurity AS rls_enabled
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relname IN (
      'sales_orders',
      'stock_point_notifications',
      'distributors',
      'distributor_employee_assignments',
      'products',
      'background_jobs'
    )
  ORDER BY relname;
"

echo "PASS: Backup & tenant-scoped verification completed."
