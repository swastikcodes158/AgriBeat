import { NextResponse, type NextRequest } from "next/server";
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
      const fullPayload = {
        access_status: "rejected",
        rejected_at: new Date().toISOString(),
        rejection_reason: rejectionReason,
        active_device_id: null,
        active_device_info: null,
        device_locked_at: null,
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
      return NextResponse.json({ ok: true });
    }

    if (status === "active") {
      const approvePrimary = await supabase
        .from("employees")
        .update({
          access_status: "active",
          rejected_at: null,
          rejection_reason: null,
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
      return NextResponse.json({ ok: true });
    }

    const { error } = await supabase
      .from("employees")
      .update({ access_status: status })
      .eq("id", targetEmpId)
      .eq("company_id", auth.session.company_id);

    if (error) {
      return NextResponse.json(
        { error: `Failed to update employee status: ${error.message}` },
        { status: 500 }
      );
    }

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
