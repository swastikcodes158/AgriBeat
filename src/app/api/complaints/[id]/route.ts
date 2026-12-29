import { NextResponse, type NextRequest } from "next/server";
import { writeAuditLog } from "@/lib/auditLog";
import { requireAdminSession } from "@/lib/serverAuth";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";
import type { ProductComplaint } from "@/types/database";

const VALID_REVIEW_STATUSES = new Set([
  "open",
  "in_review",
  "resolved",
  "rejected",
]);

/**
 * PATCH /api/complaints/[id]
 * Admin/manager review action for product complaints.
 */
export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminSession(request);
  if (!auth.ok) return auth.response;

  try {
    const { id } = await context.params;
    const body = (await request.json().catch(() => null)) as {
      status?: unknown;
      admin_notes?: unknown;
    } | null;

    const status = String(body?.status ?? "").trim().toLowerCase();
    if (!VALID_REVIEW_STATUSES.has(status)) {
      return NextResponse.json(
        { error: "Invalid complaint status." },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdminClient();
    const { data, error } = await supabase
      .from("product_complaints")
      .update({
        status,
        admin_notes:
          typeof body?.admin_notes === "string" && body.admin_notes.trim()
            ? body.admin_notes.trim().slice(0, 800)
            : null,
        reviewed_by: auth.session.id,
        reviewed_at: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("company_id", auth.session.company_id)
      .select("*")
      .single();

    if (error || !data) {
      return NextResponse.json(
        { error: `Failed to update complaint: ${error?.message || "Not found"}` },
        { status: error?.code === "42501" ? 403 : 500 }
      );
    }

    await writeAuditLog({
      companyId: auth.session.company_id,
      actorEmployeeId: auth.session.id,
      action: `complaint.status.${status}`,
      entityType: "product_complaint",
      entityId: id,
      afterJson: {
        status,
        admin_notes:
          typeof body?.admin_notes === "string" && body.admin_notes.trim()
            ? body.admin_notes.trim().slice(0, 800)
            : null,
      },
      request,
    });

    return NextResponse.json({ complaint: data as ProductComplaint });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Unexpected error reviewing complaint.",
      },
      { status: 500 }
    );
  }
}
