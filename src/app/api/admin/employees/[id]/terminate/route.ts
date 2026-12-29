import { NextResponse, type NextRequest } from "next/server";
import { writeAuditLog } from "@/lib/auditLog";
import { cacheDel, cacheKeyVillages } from "@/lib/serverCache";
import { requireAdminSession } from "@/lib/serverAuth";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminSession(request, {
    requireHierarchyEditor: true,
  });
  if (!auth.ok) return auth.response;

  try {
    const { id: terminatedEmpId } = await context.params;
    const body = (await request.json().catch(() => null)) as {
      replacementEmpId?: unknown;
    } | null;

    const replacementEmpId =
      typeof body?.replacementEmpId === "string"
        ? body.replacementEmpId.trim()
        : "";

    if (!terminatedEmpId || !replacementEmpId || terminatedEmpId === replacementEmpId) {
      return NextResponse.json(
        { error: "Valid departing and replacement employee IDs are required." },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdminClient();
    const nowIso = new Date().toISOString();

    const terminatePrimary = await supabase
      .from("employees")
      .update({
        access_status: "terminated",
        terminated_at: nowIso,
        session_revoked_at: nowIso,
        is_active: false,
      })
      .eq("id", terminatedEmpId)
      .eq("company_id", auth.session.company_id);

    if (terminatePrimary.error) {
      const terminateFallback = await supabase
        .from("employees")
        .update({ access_status: "terminated" })
        .eq("id", terminatedEmpId)
        .eq("company_id", auth.session.company_id);

      if (terminateFallback.error) {
        return NextResponse.json(
          {
            error: `Failed to terminate employee: ${terminateFallback.error.message}`,
          },
          { status: 500 }
        );
      }
    }

    const { data: moved, error: moveError } = await supabase
      .from("villages_beat")
      .update({ assigned_emp_id: replacementEmpId })
      .eq("assigned_emp_id", terminatedEmpId)
      .eq("company_id", auth.session.company_id)
      .select("id");

    if (moveError) {
      return NextResponse.json(
        {
          error: `Employee terminated, but failed to transfer villages: ${moveError.message}`,
        },
        { status: 500 }
      );
    }

    await writeAuditLog({
      companyId: auth.session.company_id,
      actorEmployeeId: auth.session.id,
      action: "employee.terminated",
      entityType: "employee",
      entityId: terminatedEmpId,
      afterJson: {
        access_status: "terminated",
        is_active: false,
        session_revoked_at: nowIso,
        replacement_emp_id: replacementEmpId,
        transferred_villages: (moved ?? []).length,
      },
      request,
    });

    await cacheDel(cacheKeyVillages(auth.session.company_id));
    return NextResponse.json({ transferredCount: (moved ?? []).length });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Unexpected error terminating employee.",
      },
      { status: 500 }
    );
  }
}
