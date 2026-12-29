import { NextResponse, type NextRequest } from "next/server";
import { writeAuditLog } from "@/lib/auditLog";
import { requireAdminSession } from "@/lib/serverAuth";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";

const ALLOWED_STATUSES = new Set([
  "active",
  "blocked",
  "pending",
  "rejected",
  "expired",
]);

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminSession(request, {
    requireHierarchyEditor: true,
  });
  if (!auth.ok) return auth.response;

  try {
    const { id: targetEmpId } = await context.params;
    const body = (await request.json().catch(() => null)) as {
      status?: unknown;
      rejection_reason?: unknown;
    } | null;

    const status =
      typeof body?.status === "string" ? body.status.trim().toLowerCase() : "";
    const rejectionReason =
      typeof body?.rejection_reason === "string" &&
      body.rejection_reason.trim().length > 0
        ? body.rejection_reason.trim().slice(0, 500)
        : null;

    if (!targetEmpId || !ALLOWED_STATUSES.has(status)) {
      return NextResponse.json(
        { error: "Valid employee id and status are required." },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdminClient();

    if (status === "rejected") {
      const nowIso = new Date().toISOString();
      const fullPayload = {
        access_status: "rejected",
        rejected_at: nowIso,
        rejection_reason: rejectionReason,
        active_device_id: null,
        active_device_info: null,
        device_locked_at: null,
        session_revoked_at: nowIso,
        is_active: false,
      };
      const primary = await supabase
        .from("employees")
        .update(fullPayload)
        .eq("id", targetEmpId)
        .eq("company_id", auth.session.company_id);

      if (primary.error) {
        // Fallback if optional rejection/device columns are not yet present
        const fallback = await supabase
          .from("employees")
          .update({ access_status: "rejected" })
          .eq("id", targetEmpId)
          .eq("company_id", auth.session.company_id);
        if (fallback.error) {
          return NextResponse.json(
            { error: `Failed to reject request: ${fallback.error.message}` },
            { status: 500 }
          );
        }
      }
      await writeAuditLog({
        companyId: auth.session.company_id,
        actorEmployeeId: auth.session.id,
        action: "employee.status.rejected",
        entityType: "employee",
        entityId: targetEmpId,
        afterJson: { access_status: "rejected", rejection_reason: rejectionReason },
        request,
      });
      return NextResponse.json({ ok: true });
    }

    if (status === "active") {
      const approvePrimary = await supabase
        .from("employees")
        .update({
          access_status: "active",
          rejected_at: null,
          rejection_reason: null,
          is_active: true,
        })
        .eq("id", targetEmpId)
        .eq("company_id", auth.session.company_id);
      if (approvePrimary.error) {
        const approveFallback = await supabase
          .from("employees")
          .update({ access_status: "active" })
          .eq("id", targetEmpId)
          .eq("company_id", auth.session.company_id);
        if (approveFallback.error) {
          return NextResponse.json(
            {
              error: `Failed to approve employee: ${approveFallback.error.message}`,
            },
            { status: 500 }
          );
        }
      }
      await writeAuditLog({
        companyId: auth.session.company_id,
        actorEmployeeId: auth.session.id,
        action: "employee.status.active",
        entityType: "employee",
        entityId: targetEmpId,
        afterJson: { access_status: "active", is_active: true },
        request,
      });
      return NextResponse.json({ ok: true });
    }

    const nowIso = new Date().toISOString();
    const revokeUpdate =
      status === "blocked" || status === "expired"
        ? {
            access_status: status,
            session_revoked_at: nowIso,
            is_active: false,
          }
        : { access_status: status };

    const primaryStatusRes = await supabase
      .from("employees")
      .update(revokeUpdate)
      .eq("id", targetEmpId)
      .eq("company_id", auth.session.company_id);

    const { error } = primaryStatusRes.error
      ? await supabase
          .from("employees")
          .update({ access_status: status })
          .eq("id", targetEmpId)
          .eq("company_id", auth.session.company_id)
      : primaryStatusRes;

    if (error) {
      return NextResponse.json(
        { error: `Failed to update employee status: ${error.message}` },
        { status: 500 }
      );
    }

    await writeAuditLog({
      companyId: auth.session.company_id,
      actorEmployeeId: auth.session.id,
      action: `employee.status.${status}`,
      entityType: "employee",
      entityId: targetEmpId,
      afterJson: revokeUpdate,
      request,
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Unexpected error updating status.",
      },
      { status: 500 }
    );
  }
}
