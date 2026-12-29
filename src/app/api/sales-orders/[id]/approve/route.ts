import { NextResponse, type NextRequest } from "next/server";
import { writeAuditLog } from "@/lib/auditLog";
import { enqueueBackgroundJob } from "@/lib/jobQueue";
import { buildStockPointShareText } from "@/lib/salesOrdersApi";
import { requireAdminSession } from "@/lib/serverAuth";
import { startRequestLogger } from "@/lib/serverLogger";
import { withServerSpan } from "@/lib/serverTracing";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";
import type { SalesOrder, StockPointNotification } from "@/types/database";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  // Strictly Admin-only: requires can_edit_hierarchy === true or Admin / Business Head role
  const auth = await requireAdminSession(request, {
    requireHierarchyEditor: true,
  });
  if (!auth.ok) return auth.response;

  const logger = startRequestLogger(
    "/api/sales-orders/[id]/approve",
    auth.session.company_id
  );
  const asyncNotif = request.nextUrl.searchParams.get("async") === "1";

  return withServerSpan(
    {
      company_id: auth.session.company_id,
      route: "/api/sales-orders/[id]/approve",
      operation: "sales_order.approve",
      request_id: logger.requestId,
      db_table: "sales_orders",
    },
    async (span) => {
  try {
    const { id: orderId } = await context.params;
    if (!orderId) {
      return NextResponse.json({ error: "Order id is required." }, { status: 400 });
    }

    const supabase = getSupabaseAdminClient();
    const companyId = auth.session.company_id;

    const { data: existingOrder, error: findErr } = await supabase
      .from("sales_orders")
      .select("*")
      .eq("id", orderId)
      .eq("company_id", companyId)
      .single();

    if (findErr || !existingOrder) {
      return NextResponse.json(
        { error: "Sales order not found." },
        { status: 404 }
      );
    }

    const { data: companyRow } = await supabase
      .from("companies")
      .select("name")
      .eq("id", companyId)
      .maybeSingle();
    const companyName =
      typeof companyRow?.name === "string" && companyRow.name.trim()
        ? companyRow.name.trim()
        : "AgriBeat";

    const nowIso = new Date().toISOString();

    const { data: updatedOrder, error: updateErr } = await supabase
      .from("sales_orders")
      .update({
        status: "APPROVED_SENT_TO_STOCK_POINT",
        approver_tbm_id: auth.session.id,
        approved_at: nowIso,
        stock_point_notified_at: nowIso,
        rejected_at: null,
        rejection_reason: null,
      })
      .eq("id", orderId)
      .eq("company_id", companyId)
      .select("*")
      .single();

    if (updateErr || !updatedOrder) {
      const code = updateErr?.code ? `[${updateErr.code}] ` : "";
      const detail = updateErr?.details ? ` (${updateErr.details})` : "";
      const hint = updateErr?.hint ? ` Hint: ${updateErr.hint}` : "";
      return NextResponse.json(
        {
          error: `Failed to approve order: ${code}${updateErr?.message || "Unknown error"}${detail}${hint}`,
        },
        { status: updateErr?.code === "42501" ? 403 : 500 }
      );
    }

    const orderObj = updatedOrder as SalesOrder;
    await writeAuditLog({
      companyId,
      actorEmployeeId: auth.session.id,
      action: "sales_order.approved",
      entityType: "sales_order",
      entityId: orderObj.id,
      beforeJson: { status: (existingOrder as SalesOrder).status },
      afterJson: { status: orderObj.status, total_packets: orderObj.total_packets },
      request,
    });
    const shareText = buildStockPointShareText(orderObj, companyName);

    // Optional non-blocking notification fan-out via job queue
    if (asyncNotif) {
      const job = await enqueueBackgroundJob({
        companyId,
        createdBy: auth.session.id,
        jobType: "stock_point_notification",
        payload: { sales_order_id: orderObj.id, company_name: companyName },
      });
      logger.info("Approved order with async notification job", {
        order_id: orderObj.id,
        job_id: job.id,
      });
      return NextResponse.json({
        order: orderObj,
        notification: null,
        notification_job_id: job.id,
        shareText,
      });
    }

    const { data: notification, error: notifErr } = await supabase
      .from("stock_point_notifications")
      .insert({
        company_id: companyId,
        sales_order_id: orderObj.id,
        order_number: orderObj.order_number,
        stock_point_name: orderObj.stock_point_name,
        stock_point_contact: orderObj.stock_point_contact,
        distributor_name: orderObj.distributor_name,
        total_packets: orderObj.total_packets,
        total_amount: orderObj.total_amount,
        summary_text: shareText,
        status: "SENT",
        notified_by: auth.session.id,
        notified_at: nowIso,
      })
      .select("*")
      .single();

    if (notifErr) {
      const code = notifErr.code ? `[${notifErr.code}] ` : "";
      const hint = notifErr.hint ? ` Hint: ${notifErr.hint}` : "";
      return NextResponse.json(
        {
          error: `Order approved, but failed to log stock point notification: ${code}${notifErr.message}${hint}`,
        },
        { status: notifErr.code === "42501" ? 403 : 500 }
      );
    }

    span.setStatusCode(200);
    return NextResponse.json({
      order: orderObj,
      notification: notification as StockPointNotification,
      shareText,
    });
  } catch (err) {
    span.setStatusCode(500);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Unexpected error approving sales order.",
      },
      { status: 500 }
    );
  }
    }
  );
}
