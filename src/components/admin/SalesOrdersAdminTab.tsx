"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Bell,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Loader2,
  MessageCircle,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  ShoppingCart,
  Trash2,
  Truck,
  X,
  XCircle,
} from "lucide-react";
import {
  approveSalesOrder,
  buildStockPointShareText,
  fetchFieldProducts,
  fetchSalesOrders,
  formatOrderLineSummary,
  getLineItemProductName,
  getLineItemQty,
  getSalesOrderStatusMeta,
  isPendingOrderStatus,
  rejectSalesOrder,
  updateNotificationStatus,
  updateSalesOrderQuantities,
} from "@/lib/salesOrdersApi";
import { computeLineItemKg, computeOrderWeightKg, formatKg } from "@/lib/weightUtils";
import { formatDate } from "@/lib/routing";
import { StagedModal } from "@/components/ui/StagedModal";
import { EmptyState } from "@/components/ui/EmptyState";
import {
  KpiStripSkeleton,
  SyncProgressBar,
  TableSkeleton,
} from "@/components/ui/Skeleton";
import {
  blockNegativeKeyDown,
  clampNonNegativeNumber,
} from "@/lib/numberInput";
import type {
  Product,
  SalesOrder,
  SalesOrderLineItem,
  StockPointNotification,
} from "@/types/database";

interface SalesOrdersAdminTabProps {
  companyName: string;
}

export function SalesOrdersAdminTab({ companyName }: SalesOrdersAdminTabProps) {
  const [orders, setOrders] = useState<SalesOrder[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [notifications, setNotifications] = useState<StockPointNotification[]>(
    []
  );
  const [tablesAvailable, setTablesAvailable] = useState(true);
  const [tableMsg, setTableMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [retryAction, setRetryAction] = useState<(() => void) | null>(null);

  const [dispatchSlip, setDispatchSlip] = useState<{
    order: SalesOrder;
    shareText: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  const [rejectingOrder, setRejectingOrder] = useState<SalesOrder | null>(null);
  const [rejectReason, setRejectReason] = useState("");

  // Rich Edit Order modal state
  const [editingOrder, setEditingOrder] = useState<SalesOrder | null>(null);
  const [editItems, setEditItems] = useState<SalesOrderLineItem[]>([]);
  const [editStockPointName, setEditStockPointName] = useState("");
  const [editStockPointContact, setEditStockPointContact] = useState("");
  const [editRemarks, setEditRemarks] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [editSaving, setEditSaving] = useState(false);

  const productMap = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products]
  );

  function extractOrderItems(order: SalesOrder): SalesOrderLineItem[] {
    const rawOrder = order as SalesOrder & { items?: unknown };
    const candidate = Array.isArray(order.items_json)
      ? order.items_json
      : Array.isArray(rawOrder.items)
        ? rawOrder.items
        : [];
    return candidate
      .filter((item): item is SalesOrderLineItem => Boolean(item && typeof item === "object"))
      .map((item) => {
        const prodName = getLineItemProductName(item);
        const qty = getLineItemQty(item);
        const matchedProduct =
          (item.product_id ? productMap.get(item.product_id) : undefined) ??
          products.find(
            (p) => p.name.trim().toLowerCase() === prodName.toLowerCase()
          );
        return {
          product_id: item.product_id ?? matchedProduct?.id ?? null,
          product_name: prodName,
          hybrid_name: prodName,
          crop: item.crop || matchedProduct?.crop_name || "Seed",
          packing_type:
            item.packing_type ||
            matchedProduct?.packing_types[0] ||
            "Standard",
          qty_packets: qty,
          quantity_packets: qty,
          rate: 0,
          amount: 0,
        };
      });
  }

  function openEditQtyModal(order: SalesOrder) {
    setEditingOrder(order);
    const cloned = extractOrderItems(order);
    setEditItems(cloned);
    setEditStockPointName(order.stock_point_name ?? "");
    setEditStockPointContact(order.stock_point_contact ?? "");
    setEditRemarks(order.remarks ?? "");
    setEditNotes(order.edit_notes ?? "");
    setError(null);
  }

  function handleAddEditLineItem() {
    const firstProd = products[0];
    setEditItems((prev) => [
      ...prev,
      {
        product_id: firstProd?.id ?? null,
        product_name: firstProd?.name ?? "",
        hybrid_name: firstProd?.name ?? "",
        crop: firstProd?.crop_name ?? "Seed",
        packing_type: firstProd?.packing_types[0] ?? "Standard",
        qty_packets: 1,
        quantity_packets: 1,
        rate: 0,
        amount: 0,
      },
    ]);
  }

  function handleRemoveEditLineItem(index: number) {
    setEditItems((prev) => prev.filter((_, idx) => idx !== index));
  }

  function handleChangeEditProduct(index: number, productId: string) {
    const prod = productMap.get(productId);
    setEditItems((prev) =>
      prev.map((row, idx) => {
        if (idx !== index) return row;
        if (!prod) return row;
        return {
          ...row,
          product_id: prod.id,
          product_name: prod.name,
          hybrid_name: prod.name,
          crop: prod.crop_name,
          packing_type: prod.packing_types[0] ?? row.packing_type ?? "Standard",
        };
      })
    );
  }

  function updateEditLinePatch(
    index: number,
    patch: Partial<SalesOrderLineItem>
  ) {
    setEditItems((prev) =>
      prev.map((row, idx) => {
        if (idx !== index) return row;
        const next = { ...row, ...patch };
        if (patch.qty_packets !== undefined) {
          const cleanQty = Math.max(0, Math.round(Number(patch.qty_packets) || 0));
          next.qty_packets = cleanQty;
          next.quantity_packets = cleanQty;
        }
        return next;
      })
    );
  }

  const editTotalPackets = useMemo(
    () => editItems.reduce((sum, i) => sum + getLineItemQty(i), 0),
    [editItems]
  );

  async function handleSaveEditQty() {
    if (!editingOrder) return;
    if (!editStockPointName.trim()) {
      setError("Stock Point Name is required.");
      return;
    }
    const valid = editItems.filter(
      (i) => getLineItemProductName(i).length > 0 && getLineItemQty(i) > 0
    );
    if (valid.length === 0) {
      setError("Keep at least one valid product line item with quantity > 0.");
      return;
    }

    const targetOrder = editingOrder;
    const prevOrders = orders;
    const savedScrollY = typeof window !== "undefined" ? window.scrollY : 0;
    const optimisticTotal = valid.reduce((sum, i) => sum + getLineItemQty(i), 0);
    const optimisticNotes = editNotes.trim() || null;
    const optimisticSpName = editStockPointName.trim();
    const optimisticSpContact = editStockPointContact.trim() || null;
    const optimisticRemarks = editRemarks.trim() || null;

    setError(null);
    setNotice(null);
    setRetryAction(null);
    setEditSaving(true);
    // Optimistic UI update
    setOrders((prev) =>
      prev.map((o) =>
        o.id === targetOrder.id
          ? {
              ...o,
              items_json: valid,
              total_packets: optimisticTotal,
              stock_point_name: optimisticSpName,
              stock_point_contact: optimisticSpContact,
              remarks: optimisticRemarks,
              original_total_packets:
                o.original_total_packets ?? o.total_packets,
              edit_notes: optimisticNotes,
            }
          : o
      )
    );
    try {
      const updated = await updateSalesOrderQuantities(targetOrder.id, {
        items: valid,
        stock_point_name: optimisticSpName,
        stock_point_contact: optimisticSpContact,
        remarks: optimisticRemarks,
        edit_notes: optimisticNotes || undefined,
      });
      setEditingOrder(null);
      setEditItems([]);
      setEditStockPointName("");
      setEditStockPointContact("");
      setEditRemarks("");
      setEditNotes("");
      setNotice(
        `Updated order ${updated.order_number} (${formatKg(computeOrderWeightKg(updated))}).`
      );
      await loadData();
    } catch (err) {
      setOrders(prevOrders);
      window.requestAnimationFrame(() => window.scrollTo({ top: savedScrollY }));
      setError(
        err instanceof Error
          ? err.message
          : "Failed to save updated order details."
      );
      setRetryAction(() => () => void handleSaveEditQty());
    } finally {
      setEditSaving(false);
    }
  }

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [res, prodRes] = await Promise.all([
        fetchSalesOrders(),
        fetchFieldProducts().catch(() => ({ products: [] as Product[] })),
      ]);
      setOrders(res.orders);
      setNotifications(res.notifications);
      setTablesAvailable(res.tablesAvailable);
      setTableMsg(res.message ?? null);
      setProducts(prodRes.products ?? []);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load sales orders."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadData();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadData]);

  const counts = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let dispatched = 0;
    let packets = 0;
    for (const o of orders) {
      packets += Number(o.total_packets ?? 0);
      if (isPendingOrderStatus(o.status)) pending += 1;
      else if (o.status === "APPROVED_SENT_TO_STOCK_POINT") approved += 1;
      else if (o.status === "DISPATCHED") dispatched += 1;
    }
    return { total: orders.length, pending, approved, dispatched, packets };
  }, [orders]);

  const filteredOrders = useMemo(() => {
    if (statusFilter === "ALL") return orders;
    if (statusFilter === "PENDING") {
      return orders.filter((o) => isPendingOrderStatus(o.status));
    }
    return orders.filter((o) => o.status === statusFilter);
  }, [orders, statusFilter]);

  async function handleApprove(order: SalesOrder) {
    const prevOrders = orders;
    const savedScrollY = typeof window !== "undefined" ? window.scrollY : 0;
    setError(null);
    setNotice(null);
    setRetryAction(null);
    setBusyId(order.id);
    // Optimistic UI update
    setOrders((prev) =>
      prev.map((o) =>
        o.id === order.id
          ? { ...o, status: "APPROVED_SENT_TO_STOCK_POINT" }
          : o
      )
    );
    try {
      const res = await approveSalesOrder(order.id);
      setDispatchSlip({
        order: res.order,
        shareText: res.shareText || buildStockPointShareText(res.order, companyName),
      });
      setNotice(
        `Approved ${res.order.order_number} & logged notification for ${res.order.stock_point_name}.`
      );
      await loadData();
    } catch (err) {
      setOrders(prevOrders);
      window.requestAnimationFrame(() => window.scrollTo({ top: savedScrollY }));
      setError(err instanceof Error ? err.message : "Failed to approve order.");
      setRetryAction(() => () => void handleApprove(order));
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirmReject() {
    if (!rejectingOrder || !rejectReason.trim()) return;
    const target = rejectingOrder;
    const reason = rejectReason.trim();
    const prevOrders = orders;
    const savedScrollY = typeof window !== "undefined" ? window.scrollY : 0;
    setError(null);
    setRetryAction(null);
    setBusyId(target.id);
    // Optimistic UI update
    setOrders((prev) =>
      prev.map((o) =>
        o.id === target.id
          ? { ...o, status: "REJECTED", rejection_reason: reason }
          : o
      )
    );
    setRejectingOrder(null);
    setRejectReason("");
    try {
      await rejectSalesOrder(target.id, reason);
      setNotice(`Rejected ${target.order_number}.`);
      await loadData();
    } catch (err) {
      setOrders(prevOrders);
      window.requestAnimationFrame(() => window.scrollTo({ top: savedScrollY }));
      setError(err instanceof Error ? err.message : "Failed to reject order.");
      setRetryAction(() => () => {
        setRejectingOrder(target);
        setRejectReason(reason);
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleNotifStatus(
    notifId: string,
    next: "ACKNOWLEDGED" | "DISPATCHED"
  ) {
    const prevNotifs = notifications;
    const savedScrollY = typeof window !== "undefined" ? window.scrollY : 0;
    setError(null);
    setRetryAction(null);
    setBusyId(notifId);
    // Optimistic UI update
    setNotifications((prev) =>
      prev.map((n) => (n.id === notifId ? { ...n, status: next } : n))
    );
    try {
      await updateNotificationStatus(notifId, next);
      setNotice(`Notification updated to ${next}.`);
      await loadData();
    } catch (err) {
      setNotifications(prevNotifs);
      window.requestAnimationFrame(() => window.scrollTo({ top: savedScrollY }));
      setError(
        err instanceof Error ? err.message : "Failed to update notification."
      );
      setRetryAction(() => () => void handleNotifStatus(notifId, next));
    } finally {
      setBusyId(null);
    }
  }

  async function handleCopy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    }
  }

  return (
    <div className="space-y-4">
      {!tablesAvailable && (
        <div className="flex items-start gap-2 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <span>
            {tableMsg ||
              "Run supabase/sales_orders_and_whitelabel.sql in Supabase SQL Editor to enable Sales Orders & Stock Point Notifications."}
          </span>
        </div>
      )}

      {/* Dispatch Slip Banner */}
      {dispatchSlip && (
        <section className="space-y-3 rounded-2xl border-2 border-emerald-500 bg-emerald-50 p-4 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 text-emerald-950">
              <CheckCircle2 className="h-5 w-5 text-emerald-700" />
              <div>
                <h4 className="text-sm font-extrabold">
                  Stock Point Dispatch Slip — {dispatchSlip.order.order_number}
                </h4>
                <p className="text-xs text-emerald-800">
                  Notified: {dispatchSlip.order.stock_point_name}
                  {dispatchSlip.order.stock_point_contact
                    ? ` (${dispatchSlip.order.stock_point_contact})`
                    : ""}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setDispatchSlip(null)}
              className="rounded-lg p-1 text-emerald-800 hover:bg-emerald-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <pre className="max-h-48 overflow-y-auto whitespace-pre-wrap rounded-xl border border-emerald-200 bg-white p-3 font-sans text-xs text-slate-800">
            {dispatchSlip.shareText}
          </pre>
          <div className="flex flex-wrap gap-2">
            <a
              href={`https://wa.me/${(dispatchSlip.order.stock_point_contact ?? "").replace(/\D/g, "")}?text=${encodeURIComponent(dispatchSlip.shareText)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800"
            >
              <MessageCircle className="h-4 w-4" />
              <span>Share / Notify Stock Point (WhatsApp)</span>
            </a>
            <button
              type="button"
              onClick={() => void handleCopy(dispatchSlip.shareText)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-4 py-2 text-xs font-bold text-emerald-900 hover:bg-emerald-100"
            >
              {copied ? (
                <Check className="h-4 w-4" />
              ) : (
                <ClipboardCopy className="h-4 w-4" />
              )}
              <span>{copied ? "Copied!" : "Copy Slip"}</span>
            </button>
          </div>
        </section>
      )}

      {error && (
        <div className="flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-800">
          <span className="min-w-0 break-words">{error}</span>
          <button
            type="button"
            onClick={() => {
              if (retryAction) retryAction();
              else void loadData();
            }}
            className="min-h-[36px] shrink-0 rounded-lg border border-red-300 bg-white px-3 py-1 text-[11px] font-bold text-red-800 hover:bg-red-100"
          >
            Retry
          </button>
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-900">
          {notice}
        </div>
      )}

      {/* KPI Strip (CLS-safe min-height & responsive grid) */}
      {loading && orders.length === 0 ? (
        <KpiStripSkeleton count={5} />
      ) : (
        <section className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
          {[
            { label: "Total Orders", value: counts.total, color: "text-slate-900" },
            { label: "Pending Approval", value: counts.pending, color: "text-amber-700" },
            { label: "Approved / Sent", value: counts.approved, color: "text-emerald-800" },
            { label: "Dispatched", value: counts.dispatched, color: "text-sky-800" },
            { label: "Total Packets", value: counts.packets, color: "text-indigo-800" },
          ].map((kpi) => (
            <article
              key={kpi.label}
              className="min-h-[82px] rounded-2xl border border-slate-200/85 bg-white p-3.5 shadow-sm"
            >
              <p className="text-[11px] font-bold text-slate-500">{kpi.label}</p>
              <p className={`mt-1 text-2xl font-extrabold tabular-nums ${kpi.color}`}>
                {kpi.value.toLocaleString("en-IN")}
              </p>
            </article>
          ))}
        </section>
      )}

      <SyncProgressBar active={loading} label="Syncing sales orders..." />

      {/* Orders Table */}
      <section className="overflow-hidden rounded-2xl border border-slate-200/85 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
          <div className="flex items-center gap-2">
            <ShoppingCart className="h-4 w-4 text-emerald-700" />
            <h3 className="text-sm font-bold text-slate-900">
              Sales Orders &amp; Approval Queue
            </h3>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex flex-wrap gap-1">
              {[
                "ALL",
                "PENDING",
                "APPROVED_SENT_TO_STOCK_POINT",
                "DISPATCHED",
                "REJECTED",
              ].map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStatusFilter(s)}
                  className={`rounded-full px-2.5 py-1 text-[10px] font-bold transition ${
                    statusFilter === s
                      ? "bg-emerald-700 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {s === "ALL"
                    ? "All"
                    : s === "PENDING"
                      ? "Pending"
                      : s === "APPROVED_SENT_TO_STOCK_POINT"
                        ? "Approved"
                        : s === "DISPATCHED"
                          ? "Dispatched"
                          : "Rejected"}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => void loadData()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {loading && orders.length === 0 ? (
          <TableSkeleton rows={5} cols={6} />
        ) : filteredOrders.length === 0 ? (
          <div className="p-4">
            <EmptyState
              compact
              icon={<ShoppingCart className="h-5 w-5" />}
              title={
                statusFilter === "ALL"
                  ? "No sales orders yet"
                  : `No ${statusFilter.toLowerCase().replace(/_/g, " ")} orders`
              }
              description={
                statusFilter === "ALL"
                  ? "New distributor sales orders submitted from /field will appear here for Admin approval."
                  : "Try switching back to All orders or refresh the queue."
              }
              action={
                statusFilter !== "ALL" ? (
                  <button
                    type="button"
                    onClick={() => setStatusFilter("ALL")}
                    className="rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800"
                  >
                    Show All Orders
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void loadData()}
                    className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                  >
                    Refresh Queue
                  </button>
                )
              }
            />
          </div>
        ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[960px] text-left text-xs">
            <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Order #</th>
                <th className="px-3 py-3">Distributor / Territory</th>
                <th className="px-3 py-3">Stock Point</th>
                <th className="px-3 py-3">Items (Product • Crop • Packing)</th>
                <th className="px-3 py-3 text-right">Total Packets</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredOrders.map((ord) => {
                  const meta = getSalesOrderStatusMeta(ord.status);
                  const busy = busyId === ord.id;
                  return (
                    <tr key={ord.id} className="min-h-[72px] hover:bg-slate-50/60">
                      <td className="px-4 py-3 font-mono font-bold text-slate-900">
                        {ord.order_number}
                      </td>
                      <td className="px-3 py-3">
                        <p className="font-bold text-slate-900">
                          {ord.distributor_name}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {ord.territory || "—"}
                          {ord.distributor_mobile
                            ? ` • ${ord.distributor_mobile}`
                            : ""}
                        </p>
                      </td>
                      <td className="px-3 py-3 text-slate-700">
                        <p className="font-semibold">{ord.stock_point_name}</p>
                        {ord.stock_point_contact && (
                          <p className="font-mono text-[10px] text-slate-500">
                            {ord.stock_point_contact}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex max-w-[260px] flex-wrap gap-1">
                          {(Array.isArray(ord.items_json) ? ord.items_json : []).map(
                            (li, liIdx) => (
                              <span
                                key={`${ord.id}-li-${liIdx}`}
                                className="inline-flex rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-800"
                              >
                                {formatOrderLineSummary(li)}
                              </span>
                            )
                          )}
                        </div>
                        <p className="mt-1 text-[10px] text-slate-500">
                          By {ord.created_by_name || "Employee"}
                          {ord.created_by_role ? ` (${ord.created_by_role})` : ""}
                        </p>
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums">
                        <p className="font-bold text-slate-900">
                          <Package className="mr-1 inline h-3 w-3 text-emerald-700" />
                          {formatKg(computeOrderWeightKg(ord))}
                        </p>
                        {typeof ord.original_total_packets === "number" &&
                          ord.original_total_packets !== ord.total_packets && (
                            <span
                              title={ord.edit_notes || "Quantity adjusted by admin"}
                              className="mt-0.5 inline-block rounded bg-indigo-50 px-1.5 py-0.5 text-[9px] font-bold text-indigo-800"
                            >
                              Orig: {ord.original_total_packets.toLocaleString("en-IN")} units
                            </span>
                          )}
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={`inline-flex min-w-[148px] items-center justify-center rounded-full border px-2.5 py-0.5 text-center text-[10px] font-bold ${meta.classes}`}
                        >
                          {meta.label}
                        </span>
                        {ord.status === "REJECTED" && ord.rejection_reason && (
                          <p className="mt-1 max-w-[160px] truncate text-[10px] text-rose-700">
                            {ord.rejection_reason}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          {ord.status !== "DISPATCHED" &&
                            ord.status !== "REJECTED" && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => openEditQtyModal(ord)}
                                className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-[11px] font-bold text-indigo-800 hover:bg-indigo-100 disabled:opacity-50"
                              >
                                <Pencil className="h-3 w-3" />
                                Edit Qty
                              </button>
                            )}
                          {isPendingOrderStatus(ord.status) && (
                            <>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleApprove(ord)}
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
                              >
                                {busy ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <CheckCircle2 className="h-3 w-3" />
                                )}
                                Approve &amp; Inform Stock Point
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => {
                                  setRejectingOrder(ord);
                                  setRejectReason("");
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-bold text-rose-800 hover:bg-rose-100 disabled:opacity-50"
                              >
                                <XCircle className="h-3 w-3" />
                                Reject
                              </button>
                            </>
                          )}
                          {(ord.status === "APPROVED_SENT_TO_STOCK_POINT" ||
                            ord.status === "DISPATCHED") && (
                            <button
                              type="button"
                              onClick={() =>
                                setDispatchSlip({
                                  order: ord,
                                  shareText: buildStockPointShareText(
                                    ord,
                                    companyName
                                  ),
                                })
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100"
                            >
                              <MessageCircle className="h-3 w-3" />
                              Dispatch Slip
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
        )}
      </section>

      {/* Stock Point Notifications Log */}
      <section className="overflow-hidden rounded-2xl border border-slate-200/85 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-sky-700" />
            <h3 className="text-sm font-bold text-slate-900">
              Stock Point Notifications Log ({notifications.length})
            </h3>
          </div>
        </div>
        {notifications.length === 0 ? (
          <div className="p-4">
            <EmptyState
              compact
              icon={<Bell className="h-5 w-5" />}
              title="No stock point notifications yet"
              description="Approve a pending sales order to generate an instant dispatch notification for the Stock Point."
              action={
                <button
                  type="button"
                  onClick={() => void loadData()}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  Refresh Log
                </button>
              }
            />
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {notifications.map((n) => (
              <li
                key={n.id}
                className="flex min-h-[76px] flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-slate-900">
                      {n.order_number}
                    </span>
                    <span className="font-semibold text-slate-700">
                      {n.stock_point_name}
                    </span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                      {n.status}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Distributor: {n.distributor_name} • {formatKg(n.total_packets)} •{" "}
                    {formatDate(n.notified_at)}
                  </p>
                  {n.summary_text && (
                    <pre className="mt-1.5 max-h-24 overflow-y-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-2 font-sans text-[10px] text-slate-700">
                      {n.summary_text}
                    </pre>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  {n.status === "SENT" && (
                    <button
                      type="button"
                      disabled={busyId === n.id}
                      onClick={() => void handleNotifStatus(n.id, "ACKNOWLEDGED")}
                      className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                    >
                      Acknowledge
                    </button>
                  )}
                  {n.status !== "DISPATCHED" && (
                    <button
                      type="button"
                      disabled={busyId === n.id}
                      onClick={() => void handleNotifStatus(n.id, "DISPATCHED")}
                      className="inline-flex items-center gap-1 rounded-lg bg-sky-700 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-sky-800 disabled:opacity-50"
                    >
                      <Truck className="h-3 w-3" />
                      Mark Dispatched
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Rich Edit Order Modal */}
      <StagedModal
        open={Boolean(editingOrder)}
        onClose={() => {
          if (!editSaving) setEditingOrder(null);
        }}
        ariaLabel={
          editingOrder
            ? `Edit order ${editingOrder.order_number}`
            : "Edit Order"
        }
        maxWidthClass="max-w-2xl"
      >
        {editingOrder && (
          <>
            <div className="flex items-center justify-between gap-2 bg-gradient-to-r from-indigo-950 to-indigo-800 px-5 py-3.5 text-white">
              <div>
                <h4 className="text-sm font-extrabold">
                  Edit Order — {editingOrder.order_number}
                </h4>
                <p className="text-[11px] text-indigo-100">
                  {editingOrder.distributor_name}
                  {editingOrder.territory ? ` • ${editingOrder.territory}` : ""}
                </p>
              </div>
              <button
                type="button"
                disabled={editSaving}
                onClick={() => setEditingOrder(null)}
                aria-label="Close"
                className="rounded-lg p-1 text-white/80 hover:bg-white/15 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              {/* Stock Point Details */}
              <div className="grid grid-cols-2 gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5">
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-700">
                    Stock Point Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={editStockPointName}
                    onChange={(e) => setEditStockPointName(e.target.value)}
                    placeholder="e.g. Central Depot"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-indigo-600"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-700">
                    Stock Point Contact
                  </label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    value={editStockPointContact}
                    onChange={(e) =>
                      setEditStockPointContact(
                        e.target.value.replace(/\D/g, "").slice(0, 10)
                      )
                    }
                    placeholder="9XXXXXXXXX"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 outline-none focus:border-indigo-600"
                  />
                </div>
                <div className="col-span-2">
                  <label className="mb-1 block text-[11px] font-bold text-slate-700">
                    Order Remarks
                  </label>
                  <input
                    type="text"
                    value={editRemarks}
                    onChange={(e) => setEditRemarks(e.target.value)}
                    placeholder="Order remarks visible to Stock Point..."
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-indigo-600"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-100 bg-indigo-50/70 px-3.5 py-2 text-[11px] font-semibold text-indigo-950">
                <span>
                  Original Total:{" "}
                  <strong>{formatKg(computeOrderWeightKg(editingOrder))}</strong>
                </span>
                <div className="flex items-center gap-3">
                  <span>
                    Updated Total:{" "}
                    <strong className="text-emerald-800">
                      {formatKg(
                        editItems.reduce(
                          (sum, li) => sum + computeLineItemKg(li),
                          0
                        )
                      )}
                    </strong>
                    <span className="ml-1 text-[10px] text-slate-500">
                      ({editTotalPackets} units)
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={handleAddEditLineItem}
                    className="inline-flex items-center gap-1 rounded-lg bg-indigo-700 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-indigo-800"
                  >
                    <Plus className="h-3 w-3" />
                    <span>Add Item</span>
                  </button>
                </div>
              </div>

              {/* Editable Line Items */}
              <div className="space-y-2.5">
                {editItems.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50 py-5 text-center text-xs text-slate-500">
                    No line items yet. Click &ldquo;Add Item&rdquo; above.
                  </p>
                ) : (
                  editItems.map((line, idx) => {
                    const prodName = getLineItemProductName(line);
                    const qtyVal = getLineItemQty(line);
                    const matchedProd =
                      (line.product_id
                        ? productMap.get(line.product_id)
                        : undefined) ??
                      products.find(
                        (p) =>
                          p.name.trim().toLowerCase() === prodName.toLowerCase()
                      );
                    const packingOptions = Array.from(
                      new Set([
                        ...(matchedProd?.packing_types ?? []),
                        line.packing_type || "Standard",
                      ])
                    ).filter(Boolean);

                    return (
                      <div
                        key={`edit-li-${idx}`}
                        className="grid grid-cols-12 items-end gap-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-2xs"
                      >
                        <div className="col-span-5">
                          <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
                            Product
                          </label>
                          {products.length > 0 ? (
                            <select
                              value={matchedProd?.id ?? ""}
                              onChange={(e) =>
                                handleChangeEditProduct(idx, e.target.value)
                              }
                              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-bold text-slate-900 outline-none focus:border-indigo-600"
                            >
                              {!matchedProd && (
                                <option value="">{prodName || "Select..."}</option>
                              )}
                              {products.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.name} — {p.crop_name}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <input
                              type="text"
                              value={prodName}
                              onChange={(e) =>
                                updateEditLinePatch(idx, {
                                  product_name: e.target.value,
                                  hybrid_name: e.target.value,
                                })
                              }
                              className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs font-bold text-slate-900 outline-none focus:border-indigo-600"
                            />
                          )}
                          <span className="mt-1 inline-flex rounded-full bg-amber-50 px-2 py-0 text-[9px] font-bold text-amber-900 ring-1 ring-amber-200">
                            Crop: {line.crop || matchedProd?.crop_name || "Seed"}
                          </span>
                        </div>

                        <div className="col-span-4">
                          <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
                            Packing Type
                          </label>
                          <select
                            value={line.packing_type || "Standard"}
                            onChange={(e) =>
                              updateEditLinePatch(idx, {
                                packing_type: e.target.value,
                              })
                            }
                            className="w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-indigo-600"
                          >
                            {packingOptions.map((pt) => (
                              <option key={pt} value={pt}>
                                {pt}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="col-span-2">
                          <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
                            Qty
                          </label>
                          <input
                            type="number"
                            min={0}
                            step={1}
                            value={qtyVal}
                            onKeyDown={blockNegativeKeyDown}
                            onChange={(e) =>
                              updateEditLinePatch(idx, {
                                qty_packets: clampNonNegativeNumber(e.target.value, true),
                              })
                            }
                            onBlur={(e) =>
                              updateEditLinePatch(idx, {
                                qty_packets: clampNonNegativeNumber(e.target.value, true),
                              })
                            }
                            aria-label={`Quantity for ${prodName}`}
                            className="w-full rounded-lg border border-indigo-300 bg-white px-2 py-2 text-center text-xs font-extrabold tabular-nums text-slate-900 outline-none focus:border-indigo-600"
                          />
                        </div>

                        <div className="col-span-1 flex justify-end pb-1">
                          <button
                            type="button"
                            disabled={editItems.length <= 1}
                            onClick={() => handleRemoveEditLineItem(idx)}
                            aria-label="Remove line item"
                            className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50 disabled:opacity-30"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <div>
                <label
                  htmlFor="so-edit-notes"
                  className="mb-1 block text-xs font-bold text-slate-700"
                >
                  Admin Edit Notes (Optional)
                </label>
                <textarea
                  id="so-edit-notes"
                  rows={2}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="e.g. Adjusted based on depot stock availability..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>

              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={editSaving}
                  onClick={() => setEditingOrder(null)}
                  className="flex-1 rounded-xl border border-slate-300 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={editSaving || editTotalPackets <= 0}
                  onClick={() => void handleSaveEditQty()}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-indigo-700 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-indigo-800 disabled:opacity-60"
                >
                  {editSaving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {editSaving ? "Saving..." : "Save Order Changes"}
                  </span>
                </button>
              </div>
            </div>
          </>
        )}
      </StagedModal>

      {/* Reject Modal */}
      <StagedModal
        open={Boolean(rejectingOrder)}
        onClose={() => setRejectingOrder(null)}
        ariaLabel={
          rejectingOrder
            ? `Reject order ${rejectingOrder.order_number}`
            : "Reject Order"
        }
        maxWidthClass="max-w-md"
      >
        {rejectingOrder && (
          <div className="space-y-3 p-5">
            <h4 className="text-sm font-extrabold text-rose-900">
              Reject Order {rejectingOrder.order_number}
            </h4>
            <textarea
              rows={3}
              required
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Enter rejection reason..."
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 outline-none focus:border-rose-500"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setRejectingOrder(null)}
                className="flex-1 rounded-xl border border-slate-300 py-2 text-xs font-bold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!rejectReason.trim() || busyId === rejectingOrder.id}
                onClick={() => void handleConfirmReject()}
                className="flex-1 rounded-xl bg-rose-700 py-2 text-xs font-bold text-white disabled:opacity-50"
              >
                Confirm Reject
              </button>
            </div>
          </div>
        )}
      </StagedModal>
    </div>
  );
}
