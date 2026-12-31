"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Loader2,
  MessageCircle,
  Package,
  Plus,
  Send,
  ShoppingCart,
  Trash2,
  X,
} from "lucide-react";
import {
  buildStockPointShareText,
  createSalesOrder,
  fetchAssignedFieldDistributors,
  fetchFieldProducts,
  fetchSalesOrders,
  formatOrderLineSummary,
  generateSalesOrderNumber,
  getSalesOrderStatusMeta,
} from "@/lib/salesOrdersApi";
import {
  computeLineItemKg,
  computeOrderWeightKg,
  formatKg,
  getPackingSizeKg,
  roundKg,
} from "@/lib/weightUtils";
import { CheckmarkDraw } from "@/components/ui/CheckmarkDraw";
import { EmptyState } from "@/components/ui/EmptyState";
import { CardSkeleton, SyncProgressBar } from "@/components/ui/Skeleton";
import { generateIdempotencyKey } from "@/lib/idempotency";
import { isLikelyNetworkError } from "@/lib/offlineCache";
import { idbEnqueueSubmission } from "@/lib/offlineDb";
import {
  blockNegativeKeyDown,
  clampNonNegativeNumber,
} from "@/lib/numberInput";
import type { Lang } from "@/lib/i18n";
import type {
  Company,
  Distributor,
  Employee,
  Product,
  SalesOrder,
  SalesOrderLineItem,
} from "@/types/database";

interface SalesOrdersTabProps {
  employee: Employee;
  company: Company;
  lang: Lang;
}

interface OrderLineDraft {
  product_id: string;
  product_name: string;
  crop: string;
  packing_type: string;
  packet_size_kg: number;
  qty_packets: number;
}

function emptyLineDraft(): OrderLineDraft {
  return {
    product_id: "",
    product_name: "",
    crop: "",
    packing_type: "",
    packet_size_kg: 0,
    qty_packets: 0,
  };
}

export function SalesOrdersTab({ employee, company, lang }: SalesOrdersTabProps) {
  const isHi = lang === "hi";
  const companyLabel =
    typeof company.name === "string" && company.name.trim()
      ? company.name.trim()
      : "AgriBeat";

  const [orders, setOrders] = useState<SalesOrder[]>([]);
  const [assignedDistributors, setAssignedDistributors] = useState<Distributor[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [distributorsLoading, setDistributorsLoading] = useState(true);
  const [productsLoading, setProductsLoading] = useState(true);
  const [tablesAvailable, setTablesAvailable] = useState(true);
  const [tableMsg, setTableMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Create form state (strictly restricted to assigned distributor & active product dropdowns)
  const [orderNumber, setOrderNumber] = useState(generateSalesOrderNumber);
  const [idempotencyKey, setIdempotencyKey] = useState(generateIdempotencyKey);
  const [selectedDistributorId, setSelectedDistributorId] = useState("");
  const [distributorName, setDistributorName] = useState("");
  const [distributorMobile, setDistributorMobile] = useState("");
  const [territory, setTerritory] = useState(employee.territory_name || "");
  const [stockPointName, setStockPointName] = useState("");
  const [stockPointContact, setStockPointContact] = useState("");
  const [items, setItems] = useState<OrderLineDraft[]>([emptyLineDraft()]);
  const [remarks, setRemarks] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Dispatch slip viewer for already-approved orders
  const [dispatchSlip, setDispatchSlip] = useState<{
    order: SalesOrder;
    shareText: string;
  } | null>(null);
  const [copiedSlip, setCopiedSlip] = useState(false);

  // Checkmark Draw confirmation overlay after placing a Sales Order
  const [placedOrder, setPlacedOrder] = useState<SalesOrder | null>(null);

  const productMap = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products]
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    setDistributorsLoading(true);
    setProductsLoading(true);
    setError(null);
    try {
      const [ordersRes, distRes, prodRes] = await Promise.all([
        fetchSalesOrders(),
        fetchAssignedFieldDistributors(),
        fetchFieldProducts(),
      ]);
      setOrders(ordersRes.orders);
      setAssignedDistributors(distRes.distributors);
      setProducts(prodRes.products);
      const avail =
        ordersRes.tablesAvailable &&
        distRes.tablesAvailable &&
        prodRes.tablesAvailable;
      setTablesAvailable(avail);
      setTableMsg(
        ordersRes.message || distRes.message || prodRes.message || null
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load sales orders."
      );
    } finally {
      setLoading(false);
      setDistributorsLoading(false);
      setProductsLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadData();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadData]);

  function handleSelectDistributor(distId: string) {
    setSelectedDistributorId(distId);
    setError(null);
    const match = assignedDistributors.find((d) => d.id === distId);
    if (match) {
      setDistributorName(match.name);
      setDistributorMobile(match.mobile ?? "");
      setTerritory(match.territory_name ?? employee.territory_name ?? "");
      setStockPointName(match.default_stock_point_name ?? "");
      setStockPointContact(match.default_stock_point_contact ?? "");
    } else {
      setDistributorName("");
      setDistributorMobile("");
      setTerritory(employee.territory_name ?? "");
      setStockPointName("");
      setStockPointContact("");
    }
  }

  function handleSelectProduct(index: number, productId: string) {
    const selected = productMap.get(productId);
    setItems((prev) =>
      prev.map((row, idx) => {
        if (idx !== index) return row;
        if (!selected) {
          return {
            ...row,
            product_id: "",
            product_name: "",
            crop: "",
            packing_type: "",
            packet_size_kg: 0,
          };
        }
        const firstPacking = selected.packing_types[0] ?? "";
        return {
          ...row,
          product_id: selected.id,
          product_name: selected.name,
          crop: selected.crop_name,
          packing_type: firstPacking,
          packet_size_kg: firstPacking
            ? getPackingSizeKg(selected, firstPacking)
            : 0,
        };
      })
    );
  }

  function handleSelectPacking(index: number, packingLabel: string) {
    setItems((prev) =>
      prev.map((row, idx) => {
        if (idx !== index) return row;
        const selected = row.product_id
          ? productMap.get(row.product_id)
          : undefined;
        return {
          ...row,
          packing_type: packingLabel,
          packet_size_kg: packingLabel
            ? getPackingSizeKg(selected, packingLabel)
            : 0,
        };
      })
    );
  }

  function updateLineItem(index: number, patch: Partial<OrderLineDraft>) {
    setItems((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, ...patch } : row))
    );
  }

  const totalKg = useMemo(
    () =>
      roundKg(
        items.reduce(
          (sum, line) =>
            sum +
            computeLineItemKg(
              {
                product_id: line.product_id,
                product_name: line.product_name,
                hybrid_name: line.product_name,
                crop: line.crop,
                packing_type: line.packing_type,
                packet_size_kg: line.packet_size_kg || undefined,
                qty_packets: Math.max(0, Math.round(Number(line.qty_packets) || 0)),
                quantity_packets: Math.max(0, Math.round(Number(line.qty_packets) || 0)),
                rate: 0,
                amount: 0,
              },
              productMap
            ),
          0
        )
      ),
    [items, productMap]
  );

  const advisoryTotalValue = useMemo(() => {
    let sum = 0;
    for (const line of items) {
      const qty = Math.max(0, Math.round(Number(line.qty_packets) || 0));
      if (qty <= 0 || !line.product_id) continue;
      const prod = productMap.get(line.product_id);
      const price = Math.max(0, Number(prod?.price_per_kg ?? 0) || 0);
      const weightKg =
        line.packet_size_kg > 0
          ? line.packet_size_kg
          : getPackingSizeKg(prod, line.packing_type);
      if (price > 0 && weightKg > 0) {
        sum += qty * weightKg * price;
      }
    }
    return Math.round(sum * 100) / 100;
  }, [items, productMap]);

  // Field reps only see and track their own created orders
  const myOrders = useMemo(
    () => orders.filter((o) => o.created_by === employee.id),
    [employee.id, orders]
  );

  const hasAssignedDistributors = assignedDistributors.length > 0;
  const hasProducts = products.length > 0;

  async function handleSubmitOrder(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (!hasAssignedDistributors) {
      setError(
        isHi
          ? "कोई डिस्ट्रीब्यूटर आवंटित नहीं है। कृपया एडमिन से संपर्क करें।"
          : "No distributors are assigned to your account. Contact your Admin for distributor mapping."
      );
      return;
    }

    if (!hasProducts) {
      setError(
        isHi
          ? "अभी कोई सक्रिय उत्पाद उपलब्ध नहीं है। कृपया एडमिन से संपर्क करें।"
          : "No active products are configured yet. Ask your Admin to add products in the Product Catalog."
      );
      return;
    }

    if (!selectedDistributorId || !distributorName.trim()) {
      setError(
        isHi
          ? "कृपया सूची से एक डिस्ट्रीब्यूटर चुनें।"
          : "Please select a distributor from your assigned list."
      );
      return;
    }

    if (!stockPointName.trim()) {
      setError(
        isHi
          ? "स्टॉक पॉइंट का नाम अनिवार्य है।"
          : "Stock Point Name is required."
      );
      return;
    }

    const validDrafts = items.filter(
      (i) =>
        i.product_id.trim().length > 0 &&
        i.product_name.trim().length > 0 &&
        i.packing_type.trim().length > 0 &&
        Number(i.qty_packets) > 0
    );
    if (validDrafts.length === 0) {
      setError(
        isHi
          ? "कम से कम 1 उत्पाद, पैकिंग प्रकार और सही मात्रा दर्ज करें।"
          : "Select at least one product, packing type, and quantity greater than 0."
      );
      return;
    }

    const payloadItems: SalesOrderLineItem[] = validDrafts.map((d) => {
      const qty = Math.max(1, Math.round(Number(d.qty_packets) || 0));
      const prod = productMap.get(d.product_id);
      const packetSizeKg =
        d.packet_size_kg > 0
          ? roundKg(d.packet_size_kg)
          : getPackingSizeKg(prod, d.packing_type);
      const lineTotalKg = roundKg(qty * packetSizeKg);
      return {
        product_id: d.product_id,
        product_name: d.product_name,
        hybrid_name: d.product_name,
        crop: d.crop,
        packing_type: d.packing_type,
        packet_size_kg: packetSizeKg,
        pack_weight_kg: packetSizeKg,
        total_kg: lineTotalKg,
        qty_packets: qty,
        quantity_packets: qty,
        rate: 0,
        amount: 0,
      };
    });

    const orderPayload = {
      order_number: orderNumber,
      idempotency_key: idempotencyKey,
      distributor_id: selectedDistributorId,
      distributor_name: distributorName.trim(),
      distributor_mobile: distributorMobile.trim() || undefined,
      territory: territory.trim() || undefined,
      stock_point_name: stockPointName.trim(),
      stock_point_contact: stockPointContact.trim() || undefined,
      items: payloadItems,
      remarks: remarks.trim() || undefined,
    };

    const enqueueOrderOffline = async () => {
      await idbEnqueueSubmission({
        id: idempotencyKey,
        idempotencyKey,
        kind: "sales_order",
        companyId: company.id,
        empId: employee.id,
        createdAt: new Date().toISOString(),
        payload: orderPayload,
        attempts: 0,
      });
      setNotice(
        isHi
          ? `ऑर्डर ${orderNumber} ऑफ़लाइन सहेजा गया — इंटरनेट आने पर ऑटो-सिंक होगा।`
          : `Order ${orderNumber} saved offline — will auto-sync in FIFO order when online.`
      );
      setOrderNumber(generateSalesOrderNumber());
      setIdempotencyKey(generateIdempotencyKey());
      setSelectedDistributorId("");
      setDistributorName("");
      setDistributorMobile("");
      setStockPointName("");
      setStockPointContact("");
      setItems([emptyLineDraft()]);
      setRemarks("");
    };

    setSubmitting(true);
    try {
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        await enqueueOrderOffline();
        return;
      }

      const created = await createSalesOrder(orderPayload);

      setPlacedOrder(created);
      setNotice(
        isHi
          ? `ऑर्डर ${created.order_number} एडमिन स्वीकृति के लिए जमा हुआ!`
          : `Order ${created.order_number} submitted for Admin approval.`
      );
      setOrderNumber(generateSalesOrderNumber());
      setIdempotencyKey(generateIdempotencyKey());
      setSelectedDistributorId("");
      setDistributorName("");
      setDistributorMobile("");
      setStockPointName("");
      setStockPointContact("");
      setItems([emptyLineDraft()]);
      setRemarks("");
      await loadData();
    } catch (err) {
      if (isLikelyNetworkError(err)) {
        await enqueueOrderOffline();
        return;
      }
      setError(
        err instanceof Error ? err.message : "Failed to submit sales order."
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCopySlip(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedSlip(true);
      window.setTimeout(() => setCopiedSlip(false), 2200);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      setCopiedSlip(true);
      window.setTimeout(() => setCopiedSlip(false), 2200);
    }
  }

  return (
    <div className="space-y-3.5 pb-6">
      {/* Checkmark Draw Confirmation Overlay for Sales Order */}
      {placedOrder && (
        <div
          role="status"
          aria-live="polite"
          onClick={() => setPlacedOrder(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 px-6 backdrop-blur-[2px]"
        >
          <div
            className="ab-pop-in flex w-full max-w-[330px] flex-col items-center rounded-3xl border border-slate-200 bg-white px-6 py-7 text-center shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <CheckmarkDraw
              size={76}
              strokeColor="#059669"
              bgColor="#ecfdf5"
              className="mb-3"
            />
            <h3 className="text-lg font-extrabold text-slate-900">
              {isHi ? "सेल्स ऑर्डर जमा हुआ!" : "Sales Order Placed!"}
            </h3>
            <p className="mt-1 font-mono text-xs font-extrabold text-emerald-800 rounded-full bg-emerald-50 px-3 py-1 ring-1 ring-emerald-200">
              {placedOrder.order_number}
            </p>
            <p className="mt-2 text-xs text-slate-500">
              {placedOrder.distributor_name} •{" "}
              {formatKg(computeOrderWeightKg(placedOrder, productMap))}
            </p>
            <div className="mt-5 flex w-full gap-2">
              <button
                type="button"
                onClick={() => {
                  setPlacedOrder(null);
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                className="flex-1 rounded-xl bg-emerald-700 px-3 py-2.5 text-xs font-bold text-white hover:bg-emerald-800"
              >
                {isHi ? "नया ऑर्डर बनाएं" : "Create Another"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setPlacedOrder(null);
                  document
                    .getElementById("my-sales-orders-list")
                    ?.scrollIntoView({ behavior: "smooth" });
                }}
                className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                {isHi ? "ऑर्डर देखें" : "View Order"}
              </button>
            </div>
          </div>
        </div>
      )}

      <SyncProgressBar
        active={loading || distributorsLoading || productsLoading}
        label={isHi ? "सिंक हो रहा है..." : "Syncing..."}
      />

      {!tablesAvailable && (
        <div className="flex items-start gap-2 rounded-2xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <span>
            {tableMsg ||
              "Sales Orders, Distributors, or Product Catalog tables are not initialized yet. Contact your Admin."}
          </span>
        </div>
      )}

      {/* Read-only Dispatch Slip Viewer for Approved Orders */}
      {dispatchSlip && (
        <section className="space-y-2.5 rounded-2xl border-2 border-emerald-500 bg-emerald-50 p-3.5 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 text-emerald-950">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-700" />
              <div>
                <p className="text-xs font-extrabold">
                  {isHi
                    ? "स्टॉक पॉइंट डिस्पैच स्लिप"
                    : "Approved • Stock Point Dispatch Slip"}
                </p>
                <p className="text-[11px] font-medium text-emerald-800">
                  {dispatchSlip.order.order_number} →{" "}
                  {dispatchSlip.order.stock_point_name}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setDispatchSlip(null)}
              aria-label="Close"
              className="rounded-lg p-1 text-emerald-800 hover:bg-emerald-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <pre className="max-h-40 overflow-y-auto whitespace-pre-wrap rounded-xl border border-emerald-200 bg-white p-2.5 font-sans text-[11px] text-slate-800">
            {dispatchSlip.shareText}
          </pre>
          <div className="grid grid-cols-2 gap-2">
            <a
              href={`https://wa.me/${(dispatchSlip.order.stock_point_contact ?? "").replace(/\D/g, "")}?text=${encodeURIComponent(dispatchSlip.shareText)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-3 text-xs font-bold text-white hover:bg-emerald-800"
            >
              <MessageCircle className="h-4 w-4" />
              <span>WhatsApp</span>
            </a>
            <button
              type="button"
              onClick={() => void handleCopySlip(dispatchSlip.shareText)}
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3 text-xs font-bold text-emerald-900 hover:bg-emerald-100"
            >
              {copiedSlip ? (
                <Check className="h-4 w-4" />
              ) : (
                <ClipboardCopy className="h-4 w-4" />
              )}
              <span>{copiedSlip ? "Copied!" : "Copy Slip"}</span>
            </button>
          </div>
        </section>
      )}

      {error && (
        <div className="flex items-start justify-between gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-800">
          <span className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <span className="break-words">{error}</span>
          </span>
          <button
            type="button"
            onClick={() => void loadData()}
            className="shrink-0 rounded-lg border border-red-300 bg-white px-2.5 py-1 text-[11px] font-bold text-red-800 hover:bg-red-100"
          >
            {isHi ? "पुनः प्रयास" : "Retry"}
          </button>
        </div>
      )}

      {notice && (
        <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-900">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
          <span>{notice}</span>
        </div>
      )}

      {/* Create Sales Order Form */}
      <form
        onSubmit={handleSubmitOrder}
        className="space-y-3 rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-xs"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-emerald-900">
            <ShoppingCart className="h-4 w-4 text-emerald-700" />
            <span>{isHi ? "नया सेल्स ऑर्डर" : "Create Sales Order"}</span>
          </div>
          <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-700">
            {orderNumber}
          </span>
        </div>

        {/* Restricted Distributor Dropdown */}
        {!distributorsLoading && !hasAssignedDistributors && (
          <EmptyState
            compact
            icon={<ShoppingCart className="h-5 w-5 text-amber-700" />}
            title={
              isHi
                ? "कोई डिस्ट्रीब्यूटर आवंटित नहीं है"
                : "No distributors assigned yet"
            }
            description={
              isHi
                ? "ऑर्डर बनाने के लिए कृपया अपने एडमिन से डिस्ट्रीब्यूटर मैपिंग करवाएं।"
                : "Ask your Admin to assign your distributor(s) in Admin → Distributors or Employee Access before placing an order."
            }
            action={
              <button
                type="button"
                onClick={() => void loadData()}
                className="min-h-[44px] rounded-xl border border-amber-300 bg-white px-4 text-xs font-bold text-amber-900 hover:bg-amber-100"
              >
                {isHi ? "पुनः जाँचें" : "Check Again"}
              </button>
            }
          />
        )}

        <div className="grid grid-cols-1 gap-2 min-[380px]:grid-cols-2">
          <div className="min-[380px]:col-span-2">
            <label className="mb-1 block text-[11px] font-bold text-slate-700">
              {isHi ? "डिस्ट्रीब्यूटर चुनें *" : "Assigned Distributor *"}
            </label>
            <select
              required
              disabled={distributorsLoading || !hasAssignedDistributors}
              value={selectedDistributorId}
              onChange={(e) => handleSelectDistributor(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-900 outline-none focus:border-emerald-600 disabled:bg-slate-100 disabled:text-slate-500"
            >
              <option value="">
                {distributorsLoading
                  ? isHi
                    ? "लोड हो रहा है..."
                    : "Loading assigned distributors..."
                  : hasAssignedDistributors
                    ? isHi
                      ? "डिस्ट्रीब्यूटर चुनें..."
                      : "Select an assigned distributor..."
                    : isHi
                      ? "कोई डिस्ट्रीब्यूटर आवंटित नहीं"
                      : "No distributors assigned"}
              </option>
              {assignedDistributors.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                  {d.distributor_code ? ` (${d.distributor_code})` : ""}
                  {d.territory_name ? ` — ${d.territory_name}` : ""}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-bold text-slate-700">
              {isHi ? "डिस्ट्रीब्यूटर मोबाइल" : "Distributor Mobile"}
            </label>
            <input
              type="tel"
              readOnly
              value={distributorMobile}
              placeholder="Auto-filled"
              className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono text-xs text-slate-700 outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-bold text-slate-700">
              {isHi ? "क्षेत्र / टेरिटरी" : "Territory"}
            </label>
            <input
              type="text"
              value={territory}
              onChange={(e) => setTerritory(e.target.value)}
              placeholder="Auto-filled"
              className="min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900 outline-none focus:border-emerald-600"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-bold text-slate-700">
              {isHi ? "स्टॉक पॉइंट नाम *" : "Stock Point Name *"}
            </label>
            <input
              type="text"
              required
              value={stockPointName}
              onChange={(e) => setStockPointName(e.target.value)}
              placeholder="e.g. Central Depot"
              className="min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900 outline-none focus:border-emerald-600"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-bold text-slate-700">
              {isHi ? "स्टॉक पॉइंट संपर्क" : "Stock Point Contact"}
            </label>
            <input
              type="tel"
              inputMode="numeric"
              maxLength={10}
              value={stockPointContact}
              onChange={(e) =>
                setStockPointContact(e.target.value.replace(/\D/g, "").slice(0, 10))
              }
              placeholder="9XXXXXXXXX"
              className="min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900 outline-none focus:border-emerald-600"
            />
          </div>
        </div>

        {/* Line Items (Product Dropdown -> Auto Crop Pill + Packing Dropdown + Quantity) */}
        <div className="space-y-2 border-t border-slate-100 pt-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase text-slate-600">
              {isHi ? "उत्पाद विवरण" : "Line Items"}
            </span>
            <button
              type="button"
              disabled={!hasProducts}
              onClick={() => setItems((prev) => [...prev, emptyLineDraft()])}
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-1 text-[10px] font-bold text-emerald-800 ring-1 ring-emerald-200 hover:bg-emerald-100 disabled:opacity-50"
            >
              <Plus className="h-3 w-3" />
              <span>{isHi ? "उत्पाद जोड़ें" : "Add Item"}</span>
            </button>
          </div>

          {!productsLoading && !hasProducts && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs font-medium text-amber-950">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <span>
                {isHi
                  ? "अभी कोई सक्रिय उत्पाद उपलब्ध नहीं है। कृपया एडमिन से उत्पाद कैटलॉग में उत्पाद जोड़ने को कहें।"
                  : "No active products are available yet. Please ask your Admin to configure products in the Admin Product Catalog."}
              </span>
            </div>
          )}

          {items.map((line, idx) => {
            const selectedProd = line.product_id
              ? productMap.get(line.product_id)
              : undefined;
            const packingOptions = selectedProd?.packing_types ?? [];

            return (
              <div
                key={idx}
                className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5"
              >
                <div className="flex items-center gap-2">
                  <select
                    required
                    disabled={productsLoading || !hasProducts}
                    value={line.product_id}
                    onChange={(e) => handleSelectProduct(idx, e.target.value)}
                    className="min-h-[40px] min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-900 outline-none focus:border-emerald-600 disabled:bg-slate-100 disabled:text-slate-500"
                  >
                    <option value="">
                      {productsLoading
                        ? isHi
                          ? "उत्पाद लोड हो रहे हैं..."
                          : "Loading products..."
                        : hasProducts
                          ? isHi
                            ? "उत्पाद चुनें..."
                            : "Select Product..."
                          : isHi
                            ? "कोई उत्पाद उपलब्ध नहीं"
                            : "No products available"}
                    </option>
                    {products.map((p) => {
                      const pPrice = Number(p.price_per_kg ?? 0) || 0;
                      return (
                        <option key={p.id} value={p.id}>
                          {p.name}
                          {p.product_code ? ` (${p.product_code})` : ""} —{" "}
                          {p.crop_name}
                          {pPrice > 0
                            ? ` • ₹${pPrice.toLocaleString("en-IN", { maximumFractionDigits: 2 })}/kg`
                            : ""}
                        </option>
                      );
                    })}
                  </select>
                  {items.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setItems((prev) => prev.filter((_, i) => i !== idx))
                      }
                      aria-label="Remove item"
                      className="rounded-lg p-1.5 text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {/* Read-only Crop, Pack Size (kg), Total KG & Price Metadata */}
                {selectedProd && (() => {
                  const pPrice = Number(selectedProd.price_per_kg ?? 0) || 0;
                  const weightKg =
                    line.packet_size_kg > 0
                      ? line.packet_size_kg
                      : getPackingSizeKg(selectedProd, line.packing_type);
                  const qty = Math.max(0, Math.round(Number(line.qty_packets) || 0));
                  const lineKg = roundKg(qty * weightKg);
                  const estVal =
                    pPrice > 0 && lineKg > 0
                      ? Math.round(lineKg * pPrice * 100) / 100
                      : 0;
                  return (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-bold text-amber-900 ring-1 ring-amber-200">
                        {isHi ? "फसल" : "Crop"}: {selectedProd.crop_name}
                      </span>
                      {weightKg > 0 && (
                        <span className="inline-flex items-center rounded-full bg-sky-50 px-2.5 py-0.5 text-[10px] font-bold tabular-nums text-sky-900 ring-1 ring-sky-200">
                          {isHi ? "पैक" : "Pack"}: {weightKg} kg
                        </span>
                      )}
                      {pPrice > 0 && (
                        <span className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-bold tabular-nums text-emerald-900 ring-1 ring-emerald-200">
                          ₹{pPrice.toLocaleString("en-IN", { maximumFractionDigits: 2 })}/kg
                        </span>
                      )}
                      {lineKg > 0 && (
                        <span className="inline-flex items-center rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-extrabold tabular-nums text-emerald-950 ring-1 ring-emerald-300">
                          = {formatKg(lineKg)}
                        </span>
                      )}
                      {estVal > 0 && (
                        <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-semibold tabular-nums text-slate-700 ring-1 ring-slate-200">
                          {isHi ? "अनुमानित मूल्य" : "Est. Value"}: ₹
                          {estVal.toLocaleString("en-IN", { maximumFractionDigits: 2 })}
                        </span>
                      )}
                    </div>
                  );
                })()}

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
                      {isHi ? "पैकिंग प्रकार *" : "Packing Type *"}
                    </label>
                    <select
                      required
                      disabled={!selectedProd || packingOptions.length === 0}
                      value={line.packing_type}
                      onChange={(e) => handleSelectPacking(idx, e.target.value)}
                      className="min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-900 outline-none focus:border-emerald-600 disabled:bg-slate-100 disabled:text-slate-400"
                    >
                      <option value="">
                        {selectedProd
                          ? isHi
                            ? "पैकिंग चुनें..."
                            : "Select packing..."
                          : isHi
                            ? "पहले उत्पाद चुनें"
                            : "Select product first"}
                      </option>
                      {packingOptions.map((pt) => (
                        <option key={pt} value={pt}>
                          {pt}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
                      {isHi ? "मात्रा (पैकेट) *" : "Quantity (packets) *"}
                    </label>
                    <input
                      type="number"
                      required
                      min={0}
                      step={1}
                      inputMode="numeric"
                      value={line.qty_packets}
                      onKeyDown={blockNegativeKeyDown}
                      onChange={(e) =>
                        updateLineItem(idx, {
                          qty_packets: clampNonNegativeNumber(e.target.value, true),
                        })
                      }
                      onBlur={(e) =>
                        updateLineItem(idx, {
                          qty_packets: clampNonNegativeNumber(e.target.value, true),
                        })
                      }
                      placeholder="Qty (pkts)"
                      className="min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-bold tabular-nums text-slate-900 outline-none focus:border-emerald-600"
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <input
          type="text"
          value={remarks}
          onChange={(e) => setRemarks(e.target.value)}
          placeholder={isHi ? "टिप्पणी (वैकल्पिक)" : "Remarks (optional)"}
          className="min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900 outline-none focus:border-emerald-600"
        />

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-emerald-50 px-3 py-2.5 text-xs font-extrabold text-emerald-950">
          <span className="inline-flex items-center gap-1.5">
            <Package className="h-4 w-4 text-emerald-700" />
            <span>
              {isHi ? "कुल वजन" : "Total"}: {formatKg(totalKg)}
            </span>
          </span>
          {advisoryTotalValue > 0 && (
            <span className="text-[11px] font-bold tabular-nums text-emerald-800">
              {isHi ? "अनुमानित (परामर्श)" : "Est. Value (advisory)"}: ₹
              {advisoryTotalValue.toLocaleString("en-IN", {
                maximumFractionDigits: 2,
              })}
            </span>
          )}
        </div>

        <button
          type="submit"
          disabled={
            submitting ||
            !tablesAvailable ||
            !hasAssignedDistributors ||
            !hasProducts
          }
          className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-emerald-700 px-4 text-sm font-bold text-white shadow-sm hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-55"
        >
          {submitting ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Send className="h-4 w-4" />
          )}
          <span>
            {submitting
              ? isHi
                ? "जमा हो रहा है..."
                : "Submitting..."
              : isHi
                ? "एडमिन स्वीकृति हेतु जमा करें"
                : "Submit for Admin Approval"}
          </span>
        </button>
      </form>

      {/* My Sales Orders List (Read-only tracking — approvals happen in /admin) */}
      <section
        id="my-sales-orders-list"
        className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs"
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-3.5 py-2.5">
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-700">
            {isHi ? "मेरे सेल्स ऑर्डर" : "My Sales Orders"}
          </h3>
          <span className="text-[11px] font-bold text-slate-500">
            {myOrders.length}
          </span>
        </div>

        {loading && myOrders.length === 0 ? (
          <div className="p-3">
            <CardSkeleton count={2} />
          </div>
        ) : myOrders.length === 0 ? (
          <p className="p-5 text-center text-xs text-slate-500">
            {isHi ? "अभी कोई सेल्स ऑर्डर नहीं है।" : "No sales orders yet."}
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {myOrders.map((ord) => {
              const meta = getSalesOrderStatusMeta(ord.status);
              const lineItems = Array.isArray(ord.items_json)
                ? ord.items_json
                : [];
              return (
                <li key={ord.id} className="space-y-1.5 px-3.5 py-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-mono text-xs font-extrabold text-slate-900">
                        {ord.order_number}
                      </p>
                      <p className="truncate text-[11px] font-semibold text-slate-700">
                        {ord.distributor_name} → {ord.stock_point_name}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-[9px] font-bold ${meta.classes}`}
                    >
                      {isHi ? meta.labelHi : meta.label}
                    </span>
                  </div>

                  {lineItems.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {lineItems.map((li, liIdx) => (
                        <span
                          key={`${ord.id}-li-${liIdx}`}
                          className="inline-flex rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700"
                        >
                          {formatOrderLineSummary(li)}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="flex items-center justify-between text-[11px] text-slate-600">
                    <span className="font-bold">
                      Total: {formatKg(computeOrderWeightKg(ord, productMap))}
                    </span>
                    {(ord.status === "APPROVED_SENT_TO_STOCK_POINT" ||
                      ord.status === "DISPATCHED") && (
                      <button
                        type="button"
                        onClick={() =>
                          setDispatchSlip({
                            order: ord,
                            shareText: buildStockPointShareText(ord, companyLabel),
                          })
                        }
                        className="font-bold text-emerald-700 hover:underline"
                      >
                        Share Slip →
                      </button>
                    )}
                  </div>
                  {ord.status === "REJECTED" && ord.rejection_reason && (
                    <p className="rounded-lg bg-rose-50 px-2 py-1 text-[10px] font-medium text-rose-800">
                      Reason: {ord.rejection_reason}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
