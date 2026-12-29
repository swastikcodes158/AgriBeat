import { NextResponse, type NextRequest } from "next/server";
import { writeAuditLog } from "@/lib/auditLog";
import { requireAdminSession } from "@/lib/serverAuth";
import { withServerSpan } from "@/lib/serverTracing";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";
import type { SalesOrder } from "@/types/database";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  // Strictly Admin-only: requires can_edit_hierarchy === true or Admin / Business Head role
  const auth = await requireAdminSession(request, {
    requireHierarchyEditor: true,
  });
  if (!auth.ok) return auth.response;

  return withServerSpan(
    {
      company_id: auth.session.company_id,
      route: "/api/sales-orders/[id]/reject",
      operation: "sales_order.reject",
      db_table: "sales_orders",
    },
    async (span) => {
  try {
    const { id: orderId } = await context.params;
    const body = (await request.json().catch(() => null)) as {
      rejection_reason?: unknown;
    } | null;
    const reason =
      typeof body?.rejection_reason === "string"
        ? body.rejection_reason.trim().slice(0, 500)
        : "";

    if (!orderId || !reason) {
      return NextResponse.json(
        { error: "Please provide a rejection reason." },
        { status: 400 }
      );
    }

    const nowIso = new Date().toISOString();
    const supabase = getSupabaseAdminClient();
    const baseReject = {
      status: "REJECTED",
      approver_tbm_id: auth.session.id,
      rejected_at: nowIso,
      rejection_reason: reason,
    };

    const primary = await supabase
      .from("sales_orders")
      .update({ ...baseReject, rejected_by: auth.session.id })
      .eq("id", orderId)
      .eq("company_id", auth.session.company_id)
      .select("*")
      .single();

    const shouldRetryWithoutRejectedBy =
      primary.error &&
      String(primary.error.message ?? "").toLowerCase().includes("rejected_by");

    const { data, error } = shouldRetryWithoutRejectedBy
      ? await supabase
          .from("sales_orders")
          .update(baseReject)
          .eq("id", orderId)
          .eq("company_id", auth.session.company_id)
          .select("*")
          .single()
      : primary;

    if (error || !data) {
      const code = error?.code ? `[${error.code}] ` : "";
      const detail = error?.details ? ` (${error.details})` : "";
      const hint = error?.hint ? ` Hint: ${error.hint}` : "";
      return NextResponse.json(
        {
          error: `Failed to reject order: ${code}${error?.message || "Not found"}${detail}${hint}`,
        },
        { status: error?.code === "42501" ? 403 : 500 }
      );
    }

    await writeAuditLog({
      companyId: auth.session.company_id,
      actorEmployeeId: auth.session.id,
      action: "sales_order.rejected",
      entityType: "sales_order",
      entityId: (data as SalesOrder).id,
      afterJson: { status: "REJECTED", rejection_reason: reason },
      request,
    });

    span.setStatusCode(200);
    return NextResponse.json({ order: data as SalesOrder });
  } catch (err) {
    span.setStatusCode(500);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Unexpected error rejecting sales order.",
      },
      { status: 500 }
    );
  }
    }
  );
}
