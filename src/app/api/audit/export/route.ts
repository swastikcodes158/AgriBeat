import { NextResponse, type NextRequest } from "next/server";
import { writeAuditLog } from "@/lib/auditLog";
import {
  requireVerifiedSession,
  resolveServerHierarchyPermissions,
} from "@/lib/serverAuth";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";

/**
 * POST /api/audit/export
 * Role-based guardrail for CSV / Excel bulk exports.
 * Blocks field officers and lower managers unless explicitly enabled via
 * `employees.can_export_bulk` or `companies.allow_manager_bulk_export`.
 * Logs every allowed (and denied) attempt into `public.audit_logs`.
 */
export async function POST(request: NextRequest) {
  const auth = await requireVerifiedSession(request);
  if (!auth.ok) return auth.response;

  try {
    const body = (await request.json().catch(() => null)) as {
      format?: unknown;
      scope?: unknown;
      entity_type?: unknown;
      row_count?: unknown;
    } | null;

    const format = String(body?.format ?? "csv").trim().toLowerCase();
    const scope = String(body?.scope ?? "filtered").trim().slice(0, 80);
    const entityType = String(body?.entity_type ?? "directory").trim().slice(0, 60);
    const rowCount = Number.isFinite(Number(body?.row_count))
      ? Math.max(0, Math.round(Number(body?.row_count)))
      : null;

    const perms = await resolveServerHierarchyPermissions(auth.session);
    const supabase = getSupabaseAdminClient();

    let allowed = perms.isCompanyRootAdmin || perms.canEditHierarchy;

    if (!allowed) {
      const [{ data: empRow }, { data: compRow }] = await Promise.all([
        supabase
          .from("employees")
          .select("can_export_bulk")
          .eq("id", auth.session.id)
          .eq("company_id", auth.session.company_id)
          .maybeSingle(),
        supabase
          .from("companies")
          .select("allow_manager_bulk_export")
          .eq("id", auth.session.company_id)
          .maybeSingle(),
      ]);

      const empAllows =
        (empRow as { can_export_bulk?: boolean | null } | null)
          ?.can_export_bulk === true;
      const compAllows =
        (compRow as { allow_manager_bulk_export?: boolean | null } | null)
          ?.allow_manager_bulk_export === true;

      if (empAllows || compAllows) {
        allowed = true;
      }
    }

    if (!allowed) {
      await writeAuditLog({
        companyId: auth.session.company_id,
        actorEmployeeId: auth.session.id,
        action: `export.${format}.denied`,
        entityType,
        afterJson: { scope, row_count: rowCount, reason: "role_guardrail" },
        request,
      });
      return NextResponse.json(
        {
          error:
            "Forbidden: Bulk exports are restricted to Admins unless explicitly enabled for your role or company.",
        },
        { status: 403 }
      );
    }

    await writeAuditLog({
      companyId: auth.session.company_id,
      actorEmployeeId: auth.session.id,
      action: `export.${format}`,
      entityType,
      afterJson: { scope, row_count: rowCount },
      request,
    });

    return NextResponse.json({ allowed: true });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Export guardrail check failed.",
      },
      { status: 500 }
    );
  }
}
