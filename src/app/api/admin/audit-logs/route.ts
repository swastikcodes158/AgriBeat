import { NextResponse, type NextRequest } from "next/server";
import { requireAdminSession } from "@/lib/serverAuth";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";
import type { AuditLog, Employee } from "@/types/database";

function isMissingTableError(err: { code?: string } | null): boolean {
  const code = String(err?.code ?? "").toUpperCase();
  return code === "42P01" || code === "PGRST205";
}

/**
 * GET /api/admin/audit-logs
 * Strictly Admin-only (`requireHierarchyEditor: true`) and scoped to `session.company_id`.
 */
export async function GET(request: NextRequest) {
  const auth = await requireAdminSession(request, {
    requireHierarchyEditor: true,
  });
  if (!auth.ok) return auth.response;

  try {
    const supabase = getSupabaseAdminClient();
    const companyId = auth.session.company_id;
    const actionFilter = request.nextUrl.searchParams.get("action")?.trim() ?? "";

    let query = supabase
      .from("audit_logs")
      .select("*")
      .eq("company_id", companyId)
      .order("created_at", { ascending: false })
      .limit(200);

    if (actionFilter && actionFilter !== "ALL") {
      query = query.ilike("action", `%${actionFilter}%`);
    }

    const { data, error } = await query;
    if (error) {
      if (isMissingTableError(error)) {
        return NextResponse.json({
          logs: [],
          tablesAvailable: false,
          message:
            "Run supabase/step2_security_compliance.sql in Supabase SQL Editor to enable Audit Logs.",
        });
      }
      return NextResponse.json(
        { error: `Failed to load audit logs: ${error.message}` },
        { status: 500 }
      );
    }

    const { data: emps } = await supabase
      .from("employees")
      .select("id, name, designation")
      .eq("company_id", companyId);
    const empMap = new Map(
      ((emps ?? []) as Employee[]).map((e) => [e.id, e])
    );

    const logs = ((data ?? []) as AuditLog[]).map((row) => {
      const actor = row.actor_employee_id
        ? empMap.get(row.actor_employee_id)
        : undefined;
      return {
        ...row,
        actor_name: actor?.name ?? null,
        actor_role: actor?.designation ?? null,
      };
    });

    return NextResponse.json({ logs, tablesAvailable: true });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to load audit logs.",
      },
      { status: 500 }
    );
  }
}
