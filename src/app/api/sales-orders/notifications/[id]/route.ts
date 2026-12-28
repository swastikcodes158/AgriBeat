import { NextResponse, type NextRequest } from "next/server";
import { requireAdminSession } from "@/lib/serverAuth";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";
import type { StockPointNotification } from "@/types/database";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminSession(request);
  if (!auth.ok) return auth.response;

  try {
    const { id: notificationId } = await context.params;
    const body = (await request.json().catch(() => null)) as {
      status?: unknown;
    } | null;

    const status =
      typeof body?.status === "string" ? body.status.trim().toUpperCase() : "";

    if (
      !notificationId ||
      (status !== "ACKNOWLEDGED" && status !== "DISPATCHED")
    ) {
      return NextResponse.json(
        { error: "Status must be ACKNOWLEDGED or DISPATCHED." },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdminClient();
    const nowIso = new Date().toISOString();

    const { data: notif, error: notifErr } = await supabase
      .from("stock_point_notifications")
      .update({
        status,
        acknowledged_at: nowIso,
      })
      .eq("id", notificationId)
      .eq("company_id", auth.session.company_id)
      .select("*")
      .single();

    if (notifErr || !notif) {
      return NextResponse.json(
        {
          error: `Failed to update notification: ${notifErr?.message || "Not found"}`,
        },
        { status: 500 }
      );
    }

    // Keep linked sales_order status synchronized when marked Dispatched
    if (status === "DISPATCHED") {
      await supabase
        .from("sales_orders")
        .update({
          status: "DISPATCHED",
          dispatched_at: nowIso,
        })
        .eq("id", notif.sales_order_id)
        .eq("company_id", auth.session.company_id);
    }

    return NextResponse.json({
      notification: notif as StockPointNotification,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Unexpected error updating notification.",
      },
      { status: 500 }
    );
  }
}
