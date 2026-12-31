import { NextResponse, type NextRequest } from "next/server";
import { getDownlineEmployeeIds } from "@/lib/adminAnalytics";
import { generateIdempotencyKey } from "@/lib/idempotency";
import { generateSalesOrderNumber, isTbmOrAbove } from "@/lib/salesOrdersApi";
import { requireVerifiedSession } from "@/lib/serverAuth";
import { withServerSpan } from "@/lib/serverTracing";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";
import { getPackingSizeKg, normalizePackingSizes, roundKg } from "@/lib/weightUtils";
import type {
  Employee,
  Product,
  SalesOrder,
  SalesOrderLineItem,
  StockPointNotification,
} from "@/types/database";

function isMissingTableError(
  err: { code?: string; message?: string } | null
): boolean {
  if (!err) return false;
  const code = String(err.code ?? "").toUpperCase();
  // Only true missing-table codes; NEVER treat PGRST204 (missing column) or 42501 as missing table
  if (code === "42P01" || code === "PGRST205") return true;
  if (code === "42501" || code === "PGRST204" || code === "42703") return false;
  const m = String(err.message ?? "").toLowerCase();
  if (m.includes("column")) return false;
  return (
    m.includes('relation "public.sales_orders" does not exist') ||
    m.includes("could not find the table 'public.sales_orders'")
  );
}

function formatDbError(
  context: string,
  err: { code?: string; message?: string; details?: string | null; hint?: string | null }
): string {
  const code = err.code ? `[${err.code}] ` : "";
  const detail = err.details ? ` (${err.details})` : "";
  const hint = err.hint ? ` Hint: ${err.hint}` : "";
  return `${context}: ${code}${err.message || "Unknown database error"}${detail}${hint}`;
}

export async function GET(request: NextRequest) {
  const auth = await requireVerifiedSession(request);
  if (!auth.ok) return auth.response;

  try {
    const supabase = getSupabaseAdminClient();
    const companyId = auth.session.company_id;

    const { data: orderRows, error: orderErr } = await supabase
      .from("sales_orders")
      .select("*")
      .eq("company_id", companyId)
      .order("created_at", { ascending: false });

    if (orderErr) {
      if (isMissingTableError(orderErr)) {
        return NextResponse.json({
          orders: [],
          notifications: [],
          tablesAvailable: false,
          message:
            "Table public.sales_orders is missing. Run supabase/sales_orders_and_whitelabel.sql in Supabase SQL Editor to enable Sales Orders.",
        });
      }
      return NextResponse.json(
        { error: formatDbError("Failed to load sales orders", orderErr) },
        { status: orderErr.code === "42501" ? 403 : 500 }
      );
    }

    const { data: notifRows, error: notifErr } = await supabase
      .from("stock_point_notifications")
      .select("*")
      .eq("company_id", companyId)
      .order("notified_at", { ascending: false });

    const { data: emps } = await supabase
      .from("employees")
      .select("id, name, designation, manager_id")
      .eq("company_id", companyId);

    const empList = (emps ?? []) as Employee[];
    const empMap = new Map(empList.map((e) => [e.id, e]));
    const downlineIds = getDownlineEmployeeIds(auth.session.id, empList);
    const isManager = isTbmOrAbove(auth.session.designation);

    // Scope orders: managers see downline (+ self), field reps see their own orders.
    const rawOrders = (orderRows ?? []) as SalesOrder[];
    const scopedOrders = rawOrders
      .filter((o) => {
        if (o.created_by === auth.session.id) return true;
        if (isManager && (downlineIds.has(o.created_by) || downlineIds.size <= 1)) {
          return true;
        }
        return false;
      })
      .map((o) => {
        const creator = empMap.get(o.created_by);
        const approver = o.approver_tbm_id ? empMap.get(o.approver_tbm_id) : null;
        return {
          ...o,
          items_json: Array.isArray(o.items_json) ? o.items_json : [],
          created_by_name: creator?.name ?? null,
          created_by_role: creator?.designation ?? null,
          approver_tbm_name: approver?.name ?? null,
        };
      });

    const visibleOrderIds = new Set(scopedOrders.map((o) => o.id));
    const notifications = notifErr
      ? []
      : ((notifRows ?? []) as StockPointNotification[])
          .filter((n) => isManager || visibleOrderIds.has(n.sales_order_id))
          .map((n) => ({
            ...n,
            notified_by_name: n.notified_by
              ? (empMap.get(n.notified_by)?.name ?? null)
              : null,
          }));

    return NextResponse.json({
      orders: scopedOrders,
      notifications,
      tablesAvailable: true,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Unexpected error loading sales orders.",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireVerifiedSession(request);
  if (!auth.ok) return auth.response;

  return withServerSpan(
    {
      company_id: auth.session.company_id,
      route: "/api/sales-orders",
      operation: "sales_order.create",
      db_table: "sales_orders",
    },
    async (span) => {
  try {
    const body = (await request.json().catch(() => null)) as {
      order_number?: unknown;
      idempotency_key?: unknown;
      distributor_id?: unknown;
      distributor_name?: unknown;
      distributor_mobile?: unknown;
      territory?: unknown;
      stock_point_name?: unknown;
      stock_point_contact?: unknown;
      items?: unknown;
      remarks?: unknown;
    } | null;

    const distributorId =
      typeof body?.distributor_id === "string" && body.distributor_id.trim()
        ? body.distributor_id.trim()
        : null;
    const distributorName =
      typeof body?.distributor_name === "string"
        ? body.distributor_name.trim()
        : "";
    const stockPointName =
      typeof body?.stock_point_name === "string"
        ? body.stock_point_name.trim()
        : "";

    if (!distributorName || !stockPointName) {
      return NextResponse.json(
        { error: "Distributor name and stock point name are required." },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdminClient();
    const { data: prodRows } = await supabase
      .from("products")
      .select("*")
      .eq("company_id", auth.session.company_id);

    const productMap = new Map<string, Product>();
    for (const p of (prodRows ?? []) as Product[]) {
      productMap.set(p.id, {
        ...p,
        packing_sizes: normalizePackingSizes(p.packing_sizes, p.packing_types),
      });
    }

    const rawItems = Array.isArray(body?.items) ? body.items : [];
    const items: SalesOrderLineItem[] = rawItems
      .filter(
        (item): item is Record<string, unknown> =>
          Boolean(item && typeof item === "object")
      )
      .map((item) => {
        const productId =
          typeof item.product_id === "string" && item.product_id.trim()
            ? item.product_id.trim()
            : null;
        const productName = String(
          item.product_name ?? item.hybrid_name ?? ""
        ).trim();
        const crop = String(item.crop ?? "Seed").trim() || "Seed";
        const packingType =
          typeof item.packing_type === "string" && item.packing_type.trim()
            ? item.packing_type.trim()
            : null;
        const qty = Math.max(
          0,
          Math.round(
            Number(
              item.qty_packets ??
                item.qty ??
                item.quantity ??
                item.quantity_packets ??
                0
            )
          )
        );
        const prod = productId ? productMap.get(productId) : undefined;
        const rawPacketSize = Number(item.packet_size_kg ?? item.pack_weight_kg);
        const packetSizeKg =
          Number.isFinite(rawPacketSize) && rawPacketSize > 0
            ? roundKg(rawPacketSize)
            : getPackingSizeKg(prod, packingType);
        const lineTotalKg = roundKg(qty * packetSizeKg);
        const rate = Math.max(0, Number(item.rate ?? 0) || 0);
        return {
          product_id: productId,
          product_name: productName,
          hybrid_name: productName,
          crop,
          packing_type: packingType,
          packet_size_kg: packetSizeKg,
          pack_weight_kg: packetSizeKg,
          total_kg: lineTotalKg,
          qty_packets: qty,
          quantity_packets: qty,
          rate,
          amount: Math.round(qty * rate * 100) / 100,
        };
      })
      .filter((item) => item.hybrid_name.length > 0 && item.quantity_packets > 0);

    if (items.length === 0) {
      return NextResponse.json(
        { error: "Add at least one valid product line item with quantity > 0." },
        { status: 400 }
      );
    }

    const totalPackets = items.reduce(
      (sum, i) => sum + (i.qty_packets ?? i.quantity_packets),
      0
    );
    const totalKg = roundKg(
      items.reduce((sum, i) => sum + (Number(i.total_kg) || 0), 0)
    );
    const totalAmount =
      Math.round(items.reduce((sum, i) => sum + i.amount, 0) * 100) / 100;

    const orderNumber =
      typeof body?.order_number === "string" && body.order_number.trim()
        ? body.order_number.trim()
        : generateSalesOrderNumber();

    const idempotencyKey =
      typeof body?.idempotency_key === "string" &&
      body.idempotency_key.trim().length >= 8
        ? body.idempotency_key.trim()
        : generateIdempotencyKey();

    // Idempotency dedupe check scoped strictly to (company_id, idempotency_key)
    const existingByKey = await supabase
      .from("sales_orders")
      .select("*")
      .eq("company_id", auth.session.company_id)
      .eq("idempotency_key", idempotencyKey)
      .maybeSingle();

    if (!existingByKey.error && existingByKey.data) {
      span.setStatusCode(200);
      return NextResponse.json({
        order: existingByKey.data as SalesOrder,
        deduplicated: true,
      });
    }

    const baseInsert = {
      company_id: auth.session.company_id,
      order_number: orderNumber,
      idempotency_key: idempotencyKey,
      distributor_name: distributorName,
      distributor_mobile:
        typeof body?.distributor_mobile === "string" &&
        body.distributor_mobile.trim()
          ? body.distributor_mobile.trim()
          : null,
      territory:
        typeof body?.territory === "string" && body.territory.trim()
          ? body.territory.trim()
          : null,
      stock_point_name: stockPointName,
      stock_point_contact:
        typeof body?.stock_point_contact === "string" &&
        body.stock_point_contact.trim()
          ? body.stock_point_contact.trim()
          : null,
      items_json: items,
      total_packets: totalPackets,
      total_kg: totalKg,
      total_amount: totalAmount,
      remarks:
        typeof body?.remarks === "string" && body.remarks.trim()
          ? body.remarks.trim()
          : null,
      status: "PENDING_ADMIN_APPROVAL",
      created_by: auth.session.id,
    };

    const insertWithFallback = async (
      row: typeof baseInsert & { distributor_id?: string }
    ) => {
      // First try writing both items_json and legacy items column if present
      const withBothItems = await supabase
        .from("sales_orders")
        .insert({ ...row, items } as typeof baseInsert)
        .select("*")
        .single();
      if (!withBothItems.error) return withBothItems;

      const bothMsg = String(withBothItems.error.message ?? "").toLowerCase();
      // If `items` column does not exist (expected for canonical schema), retry with items_json only
      const attempt =
        bothMsg.includes("items") &&
        (withBothItems.error.code === "PGRST204" ||
          withBothItems.error.code === "42703" ||
          bothMsg.includes("could not find"))
          ? await supabase.from("sales_orders").insert(row).select("*").single()
          : withBothItems;

      if (!attempt.error) return attempt;

      const msg = String(attempt.error.message ?? "").toLowerCase();
      // If optional idempotency_key or total_kg column isn't migrated yet, retry cleanly without it
      if (
        (msg.includes("idempotency_key") || msg.includes("total_kg")) &&
        (attempt.error.code === "PGRST204" || attempt.error.code === "42703")
      ) {
        const cleaned = { ...row } as Record<string, unknown>;
        if (msg.includes("idempotency_key")) delete cleaned.idempotency_key;
        if (msg.includes("total_kg")) delete cleaned.total_kg;
        const retryClean = await supabase
          .from("sales_orders")
          .insert(cleaned)
          .select("*")
          .single();
        if (!retryClean.error) return retryClean;
        const rMsg = String(retryClean.error.message ?? "").toLowerCase();
        if (
          (rMsg.includes("idempotency_key") || rMsg.includes("total_kg")) &&
          (retryClean.error.code === "PGRST204" || retryClean.error.code === "42703")
        ) {
          delete cleaned.idempotency_key;
          delete cleaned.total_kg;
          return supabase
            .from("sales_orders")
            .insert(cleaned)
            .select("*")
            .single();
        }
        return retryClean;
      }
      // If DB check constraint only accepts legacy 'PENDING_TBM_APPROVAL', retry cleanly
      if (attempt.error.code === "23514" || msg.includes("status_check")) {
        return supabase
          .from("sales_orders")
          .insert({ ...row, status: "PENDING_TBM_APPROVAL" })
          .select("*")
          .single();
      }
      return attempt;
    };

    const withDistId = distributorId
      ? await insertWithFallback({ ...baseInsert, distributor_id: distributorId })
      : null;

    const shouldRetryWithoutDistId =
      withDistId?.error &&
      String(withDistId.error.message ?? "").toLowerCase().includes("distributor_id");

    const { data, error } =
      withDistId && !shouldRetryWithoutDistId
        ? withDistId
        : await insertWithFallback(baseInsert);

    if (error) {
      if (isMissingTableError(error)) {
        return NextResponse.json(
          {
            error:
              "Table public.sales_orders is not initialized yet. Run supabase/sales_orders_and_whitelabel.sql in Supabase SQL Editor first.",
          },
          { status: 400 }
        );
      }
      return NextResponse.json(
        { error: formatDbError("Failed to create sales order", error) },
        { status: error.code === "42501" ? 403 : 500 }
      );
    }

    span.setStatusCode(201);
    return NextResponse.json({ order: data as SalesOrder }, { status: 201 });
  } catch (err) {
    span.setStatusCode(500);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Unexpected error creating sales order.",
      },
      { status: 500 }
    );
  }
    }
  );
}
