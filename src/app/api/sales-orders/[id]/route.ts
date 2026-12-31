import { NextResponse, type NextRequest } from "next/server";
import { requireAdminSession } from "@/lib/serverAuth";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";
import { getPackingSizeKg, normalizePackingSizes, roundKg } from "@/lib/weightUtils";
import type { Product, SalesOrder, SalesOrderLineItem } from "@/types/database";

/**
 * PATCH /api/sales-orders/[id]
 * Allows Admin Console leaders to edit line item quantities before final dispatch.
 * Preserves `original_total_packets` on the first edit and logs `edited_by`, `edited_at`, and `edit_notes`.
 */
export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminSession(request);
  if (!auth.ok) return auth.response;

  try {
    const { id: orderId } = await context.params;
    const body = (await request.json().catch(() => null)) as {
      items?: unknown;
      stock_point_name?: unknown;
      stock_point_contact?: unknown;
      remarks?: unknown;
      edit_notes?: unknown;
    } | null;

    if (!orderId) {
      return NextResponse.json(
        { error: "Order id is required." },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdminClient();
    const companyId = auth.session.company_id;
    const { data: prodRows } = await supabase
      .from("products")
      .select("*")
      .eq("company_id", companyId);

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
        { error: "At least one line item with quantity > 0 is required." },
        { status: 400 }
      );
    }

    const { data: existing, error: findErr } = await supabase
      .from("sales_orders")
      .select("*")
      .eq("id", orderId)
      .eq("company_id", companyId)
      .single();

    if (findErr || !existing) {
      return NextResponse.json(
        { error: "Sales order not found." },
        { status: 404 }
      );
    }

    const existingOrder = existing as SalesOrder;
    const statusUpper = String(existingOrder.status ?? "").toUpperCase();
    if (statusUpper === "DISPATCHED" || statusUpper === "REJECTED") {
      return NextResponse.json(
        {
          error: `Cannot edit quantities for a ${statusUpper.toLowerCase()} order.`,
        },
        { status: 409 }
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
    const originalTotalPackets =
      existingOrder.original_total_packets ?? existingOrder.total_packets;
    const editNotes =
      typeof body?.edit_notes === "string" && body.edit_notes.trim()
        ? body.edit_notes.trim().slice(0, 500)
        : null;
    const nowIso = new Date().toISOString();

    const hasStockPointName =
      body !== null && Object.prototype.hasOwnProperty.call(body, "stock_point_name");
    const hasStockPointContact =
      body !== null &&
      Object.prototype.hasOwnProperty.call(body, "stock_point_contact");
    const hasRemarks =
      body !== null && Object.prototype.hasOwnProperty.call(body, "remarks");

    const nextStockPointName =
      hasStockPointName && typeof body?.stock_point_name === "string"
        ? body.stock_point_name.trim()
        : existingOrder.stock_point_name;

    if (!nextStockPointName) {
      return NextResponse.json(
        { error: "Stock Point Name is required." },
        { status: 400 }
      );
    }

    const nextStockPointContact = hasStockPointContact
      ? typeof body?.stock_point_contact === "string" &&
        body.stock_point_contact.trim()
        ? body.stock_point_contact.trim()
        : null
      : existingOrder.stock_point_contact;

    const nextRemarks = hasRemarks
      ? typeof body?.remarks === "string" && body.remarks.trim()
        ? body.remarks.trim()
        : null
      : existingOrder.remarks;

    const fullUpdates: Partial<SalesOrder> = {
      items_json: items,
      total_packets: totalPackets,
      total_kg: totalKg,
      total_amount: totalAmount,
      stock_point_name: nextStockPointName,
      stock_point_contact: nextStockPointContact,
      remarks: nextRemarks,
      original_total_packets: originalTotalPackets,
      edited_by: auth.session.id,
      edited_at: nowIso,
      edit_notes: editNotes,
    };

    const primary = await supabase
      .from("sales_orders")
      .update(fullUpdates)
      .eq("id", orderId)
      .eq("company_id", companyId)
      .select("*")
      .single();

    if (!primary.error && primary.data) {
      return NextResponse.json({ order: primary.data as SalesOrder });
    }

    // Fallback if optional audit columns (original_total_packets, edited_by, etc.) aren't migrated yet
    const fallback = await supabase
      .from("sales_orders")
      .update({
        items_json: items,
        total_packets: totalPackets,
        total_amount: totalAmount,
        stock_point_name: nextStockPointName,
        stock_point_contact: nextStockPointContact,
        remarks: nextRemarks,
      })
      .eq("id", orderId)
      .eq("company_id", companyId)
      .select("*")
      .single();

    if (fallback.error || !fallback.data) {
      return NextResponse.json(
        {
          error: `Failed to update order quantities: ${
            fallback.error?.message || primary.error?.message || "Unknown error"
          }`,
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      order: {
        ...(fallback.data as SalesOrder),
        original_total_packets: originalTotalPackets,
        edited_by: auth.session.id,
        edited_at: nowIso,
        edit_notes: editNotes,
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Unexpected error updating order quantities.",
      },
      { status: 500 }
    );
  }
}
