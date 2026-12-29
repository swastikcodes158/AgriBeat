# AgriBeat — Automated Backups & Restore Verification Runbook

## 1. Automated Daily Backups & PITR (Supabase)

- **Daily Scheduled Backups:** Enabled automatically in Supabase Dashboard → *Project Settings → Database → Backups*.
  - Free plan: take a weekly manual logical dump via `pg_dump` (GitHub Actions cron or ops laptop).
  - Pro/Team plan: daily automated backups are retained (7–14 days); enable **Point-in-Time Recovery (PITR)** for RPO < 2 minutes if operating live field campaigns.
- **Logical Offsite Snapshot (Recommended Pre-Migration & Daily):**
  ```bash
  pg_dump "$DATABASE_URL" --format=custom --no-owner --no-privileges \
    --file="backups/agribeat_$(date -u +%Y%m%dT%H%M%SZ).dump"
  ```
- **Encryption & Access:** Store `.dump` files only in encrypted object storage (private S3/GCS bucket with 30-day lifecycle retention). **Never** commit `.dump`, `.sql` data exports, `.xlsx`, or `.csv` files containing real farmer mobile numbers to Git.

## 2. Pre-Migration / Pre-Purge Checklist

Before running destructive SQL migrations, RLS policy changes, or tenant data purges:

1. Capture a fresh logical snapshot (`pg_dump`) and record its SHA-256 checksum.
2. Run `./scripts/verify-backup-restore.sh` against the staging/read-only DB URL to record baseline row counts for demo tenant `11111111-1111-4111-8111-111111111111` (and target production tenants).
3. Ensure every migration in `supabase/` is idempotent (`IF NOT EXISTS`, `DROP ... IF EXISTS`, `NOTIFY pgrst, 'reload schema';`).
4. Confirm rollback script or backup file path is noted in the change log.

## 3. Tenant-Scoped Restore Verification (`11111111-1111-4111-8111-111111111111`)

Never restore directly over production. Always restore into an isolated staging branch or temporary Postgres database first:

```bash
createdb agribeat_restore_test
pg_restore --no-owner --no-privileges --dbname="postgresql://.../agribeat_restore_test" backups/<snapshot>.dump
DATABASE_URL="postgresql://.../agribeat_restore_test" ./scripts/verify-backup-restore.sh
```

Verify:
- `companies` contains `11111111-1111-4111-8111-111111111111` (`AGRIBEAT_DEMO`).
- Row counts match pre-snapshot totals for `employees`, `villages_beat`, `farmers`, `retailers`, `activities`, `sales_orders`, `distributors`, and `products`.
- RLS is enabled (`relrowsecurity = true`) on all tenant tables, including `sales_orders`, `stock_point_notifications`, `distributors`, `distributor_employee_assignments`, `products`, and `background_jobs`.
- Smoke-test `/admin` login and `/field` dashboard against the restored instance before promoting or signing off.
