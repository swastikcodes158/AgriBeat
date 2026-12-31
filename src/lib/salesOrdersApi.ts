import { fetchWithTimeout } from "@/lib/fetchWithTimeout";
import {
  computeLineItemKg,
  computeOrderWeightKg,
  formatKg,
} from "@/lib/weightUtils";
import type {
  Distributor,
  Product,
  SalesOrder,
  SalesOrderLineItem,
  StockPointNotification,
} from "@/types/database";

export function getLineItemProductName(item: SalesOrderLineItem): string {
  const raw = item as SalesOrderLineItem & { name?: string | null };
  return String(raw.product_name || raw.hybrid_name || raw.name || "").trim();
}

export function getLineItemQty(item: SalesOrderLineItem): number {
  const rawItem = item as SalesOrderLineItem & {
    qty?: number | string | null;
    quantity?: number | string | null;
  };
  const raw =
    rawItem.qty_packets ??
    rawItem.qty ??
    rawItem.quantity ??
    rawItem.quantity_packets ??
    0;
  return Math.max(0, Math.round(Number(raw) || 0));
}

export function isPendingOrderStatus(
  status: string | null | undefined
): boolean {
  const s = String(status ?? "").toUpperCase();
  return (
    s === "PENDING_ADMIN_APPROVAL" ||
    s === "PENDING_TBM_APPROVAL" ||
    s === "PENDING"
  );
}

export function formatOrderLineSummary(
  item: SalesOrderLineItem,
  productMap?: Map<string, Partial<Product>>
): string {
  const name = getLineItemProductName(item) || "Product";
  const crop = String(item.crop || "Seed").trim();
  const packing = String(item.packing_type || "Standard").trim();
  const kg = computeLineItemKg(item, productMap);
  return `${name} (${crop}) • ${packing} — ${formatKg(kg)}`;
}

export function generateSalesOrderNumber(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  const rand = String(Math.floor(1000 + Math.random() * 9000));
  return `SO-${y}${m}${d}-${rand}`;
}

export function buildStockPointShareText(
  order: Pick<
    SalesOrder,
    | "order_number"
    | "distributor_name"
    | "distributor_mobile"
    | "territory"
    | "stock_point_name"
    | "items_json"
    | "total_packets"
    | "total_kg"
    | "total_amount"
    | "remarks"
  >,
  companyName = "AgriBeat"
): string {
  const items = Array.isArray(order.items_json) ? order.items_json : [];
  const lines = items
    .map((item, idx) => `${idx + 1}. ${formatOrderLineSummary(item)}`)
    .join("\n");
  const totalKg = computeOrderWeightKg(order);

  return [
    `*${companyName} — Stock Point Dispatch Alert*`,
    `Order #: ${order.order_number}`,
    `Distributor: ${order.distributor_name}${order.distributor_mobile ? ` (${order.distributor_mobile})` : ""}`,
    `Territory: ${order.territory || "—"}`,
    `Stock Point: ${order.stock_point_name}`,
    "",
    "*Items:*",
    lines || "—",
    "",
    `*Total Volume:* ${formatKg(totalKg)}`,
    order.remarks ? `Remarks: ${order.remarks}` : "",
    "",
    "Approved by Admin. Please confirm & prepare dispatch.",
  ]
    .filter(Boolean)
    .join("\n");
}

export function getSalesOrderStatusMeta(status: string | null | undefined): {
  label: string;
  labelHi: string;
  classes: string;
} {
  switch (String(status ?? "").toUpperCase()) {
    case "APPROVED_SENT_TO_STOCK_POINT":
      return {
        label: "Approved • Sent to Stock Point",
        labelHi: "स्वीकृत • स्टॉक पॉइंट भेजा गया",
        classes: "border-emerald-200 bg-emerald-100 text-emerald-900",
      };
    case "REJECTED":
      return {
        label: "Rejected",
        labelHi: "अस्वीकृत",
        classes: "border-rose-200 bg-rose-100 text-rose-900",
      };
    case "DISPATCHED":
      return {
        label: "Dispatched",
        labelHi: "डिस्पैच हुआ",
        classes: "border-sky-200 bg-sky-100 text-sky-900",
      };
    default:
      return {
        label: "Pending Admin Approval",
        labelHi: "एडमिन स्वीकृति लंबित",
        classes: "border-amber-200 bg-amber-100 text-amber-900",
      };
  }
}

export function isTbmOrAbove(designation: string | null | undefined): boolean {
  const d = String(designation ?? "").trim().toLowerCase();
  return (
    d.includes("tbm") ||
    d.includes("zonal") ||
    d.includes("regional head") ||
    d.includes("business head") ||
    d === "zh" ||
    d === "zm" ||
    d === "bh" ||
    d === "swbh" ||
    d === "admin" ||
    d === "super admin"
  );
}

export interface SalesOrdersPayload {
  orders: SalesOrder[];
  notifications: StockPointNotification[];
  tablesAvailable: boolean;
  message?: string;
}

export async function fetchSalesOrders(): Promise<SalesOrdersPayload> {
  const res = await fetchWithTimeout("/api/sales-orders", {
    method: "GET",
    cache: "no-store",
    credentials: "same-origin",
  });
  const payload = (await res.json().catch(() => null)) as
    | (SalesOrdersPayload & { error?: string })
    | null;
  if (!res.ok) {
    throw new Error(payload?.error || "Failed to load sales orders.");
  }
  return {
    orders: payload?.orders ?? [],
    notifications: payload?.notifications ?? [],
    tablesAvailable: payload?.tablesAvailable ?? true,
    message: payload?.message,
  };
}

export async function createSalesOrder(input: {
  order_number?: string;
  idempotency_key?: string;
  distributor_id?: string;
  distributor_name: string;
  distributor_mobile?: string;
  territory?: string;
  stock_point_name: string;
  stock_point_contact?: string;
  items: SalesOrderLineItem[];
  remarks?: string;
}): Promise<SalesOrder> {
  const res = await fetchWithTimeout("/api/sales-orders", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const payload = (await res.json().catch(() => null)) as {
    order?: SalesOrder;
    error?: string;
  } | null;
  if (!res.ok || !payload?.order) {
    throw new Error(payload?.error || "Failed to create sales order.");
  }
  return payload.order;
}

export async function approveSalesOrder(orderId: string): Promise<{
  order: SalesOrder;
  notification: StockPointNotification;
  shareText: string;
}> {
  const res = await fetchWithTimeout(
    `/api/sales-orders/${encodeURIComponent(orderId)}/approve`,
    {
      method: "POST",
      credentials: "same-origin",
    }
  );
  const payload = (await res.json().catch(() => null)) as {
    order?: SalesOrder;
    notification?: StockPointNotification;
    shareText?: string;
    error?: string;
  } | null;
  if (!res.ok || !payload?.order || !payload?.notification) {
    throw new Error(payload?.error || "Failed to approve sales order.");
  }
  return {
    order: payload.order,
    notification: payload.notification,
    shareText: payload.shareText || buildStockPointShareText(payload.order),
  };
}

export async function rejectSalesOrder(
  orderId: string,
  rejectionReason: string
): Promise<SalesOrder> {
  const res = await fetchWithTimeout(
    `/api/sales-orders/${encodeURIComponent(orderId)}/reject`,
    {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rejection_reason: rejectionReason }),
    }
  );
  const payload = (await res.json().catch(() => null)) as {
    order?: SalesOrder;
    error?: string;
  } | null;
  if (!res.ok || !payload?.order) {
    throw new Error(payload?.error || "Failed to reject sales order.");
  }
  return payload.order;
}

export async function updateSalesOrderQuantities(
  orderId: string,
  input: {
    items: SalesOrderLineItem[];
    stock_point_name?: string;
    stock_point_contact?: string | null;
    remarks?: string | null;
    edit_notes?: string;
  }
): Promise<SalesOrder> {
  const res = await fetchWithTimeout(
    `/api/sales-orders/${encodeURIComponent(orderId)}`,
    {
      method: "PATCH",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const payload = (await res.json().catch(() => null)) as {
    order?: SalesOrder;
    error?: string;
  } | null;
  if (!res.ok || !payload?.order) {
    throw new Error(
      payload?.error || "Failed to update sales order quantities."
    );
  }
  return payload.order;
}

export async function updateNotificationStatus(
  notificationId: string,
  status: "ACKNOWLEDGED" | "DISPATCHED"
): Promise<StockPointNotification> {
  const res = await fetchWithTimeout(
    `/api/sales-orders/notifications/${encodeURIComponent(notificationId)}`,
    {
      method: "PATCH",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    }
  );
  const payload = (await res.json().catch(() => null)) as {
    notification?: StockPointNotification;
    error?: string;
  } | null;
  if (!res.ok || !payload?.notification) {
    throw new Error(payload?.error || "Failed to update notification status.");
  }
  return payload.notification;
}

// ---------- Distributor Management & Employee Assignments ----------

export async function fetchAssignedFieldDistributors(): Promise<{
  distributors: Distributor[];
  tablesAvailable: boolean;
  message?: string;
}> {
  const res = await fetchWithTimeout("/api/field/distributors", {
    method: "GET",
    cache: "no-store",
    credentials: "same-origin",
  });
  const payload = (await res.json().catch(() => null)) as {
    distributors?: Distributor[];
    tablesAvailable?: boolean;
    message?: string;
    error?: string;
  } | null;
  if (!res.ok) {
    throw new Error(payload?.error || "Failed to load assigned distributors.");
  }
  return {
    distributors: payload?.distributors ?? [],
    tablesAvailable: payload?.tablesAvailable ?? true,
    message: payload?.message,
  };
}

export async function fetchAdminDistributors(): Promise<{
  distributors: Distributor[];
  tablesAvailable: boolean;
  message?: string;
}> {
  const res = await fetchWithTimeout("/api/admin/distributors", {
    method: "GET",
    cache: "no-store",
    credentials: "same-origin",
  });
  const payload = (await res.json().catch(() => null)) as {
    distributors?: Distributor[];
    tablesAvailable?: boolean;
    message?: string;
    error?: string;
  } | null;
  if (!res.ok) {
    throw new Error(payload?.error || "Failed to load distributors.");
  }
  return {
    distributors: payload?.distributors ?? [],
    tablesAvailable: payload?.tablesAvailable ?? true,
    message: payload?.message,
  };
}

export interface SaveDistributorInput {
  name: string;
  distributor_code?: string;
  mobile?: string;
  territory_name?: string;
  default_stock_point_name?: string;
  default_stock_point_contact?: string;
  is_active?: boolean;
  assigned_employee_ids?: string[];
}

export async function createAdminDistributor(
  input: SaveDistributorInput
): Promise<Distributor> {
  const res = await fetchWithTimeout("/api/admin/distributors", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const payload = (await res.json().catch(() => null)) as {
    distributor?: Distributor;
    error?: string;
  } | null;
  if (!res.ok || !payload?.distributor) {
    throw new Error(payload?.error || "Failed to create distributor.");
  }
  return payload.distributor;
}

export async function updateAdminDistributor(
  distributorId: string,
  input: Partial<SaveDistributorInput>
): Promise<Distributor> {
  const res = await fetchWithTimeout(
    `/api/admin/distributors/${encodeURIComponent(distributorId)}`,
    {
      method: "PATCH",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    }
  );
  const payload = (await res.json().catch(() => null)) as {
    distributor?: Distributor;
    error?: string;
  } | null;
  if (!res.ok || !payload?.distributor) {
    throw new Error(payload?.error || "Failed to update distributor.");
  }
  return payload.distributor;
}

// ---------- Product Catalog Management ----------

export async function fetchFieldProducts(): Promise<{
  products: Product[];
  tablesAvailable: boolean;
  message?: string;
}> {
  const res = await fetchWithTimeout("/api/field/products", {
    method: "GET",
    cache: "no-store",
    credentials: "same-origin",
  });
  const payload = (await res.json().catch(() => null)) as {
    products?: Product[];
    tablesAvailable?: boolean;
    message?: string;
    error?: string;
  } | null;
  if (!res.ok) {
    throw new Error(payload?.error || "Failed to load products.");
  }
  return {
    products: payload?.products ?? [],
    tablesAvailable: payload?.tablesAvailable ?? true,
    message: payload?.message,
  };
}

export async function fetchAdminProducts(): Promise<{
  products: Product[];
  tablesAvailable: boolean;
  message?: string;
}> {
  const res = await fetchWithTimeout("/api/admin/products", {
    method: "GET",
    cache: "no-store",
    credentials: "same-origin",
  });
  const payload = (await res.json().catch(() => null)) as {
    products?: Product[];
    tablesAvailable?: boolean;
    message?: string;
    error?: string;
  } | null;
  if (!res.ok) {
    throw new Error(payload?.error || "Failed to load products.");
  }
  return {
    products: payload?.products ?? [],
    tablesAvailable: payload?.tablesAvailable ?? true,
    message: payload?.message,
  };
}

export interface SaveProductInput {
  name: string;
  product_code?: string;
  crop_name: string;
  price_per_kg?: number;
  packing_types: string[];
  packing_sizes?: Array<{ label: string; size_kg: number }>;
  is_active?: boolean;
}

export async function createAdminProduct(
  input: SaveProductInput
): Promise<Product> {
  const res = await fetchWithTimeout("/api/admin/products", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const payload = (await res.json().catch(() => null)) as {
    product?: Product;
    error?: string;
  } | null;
  if (!res.ok || !payload?.product) {
    throw new Error(payload?.error || "Failed to create product.");
  }
  return payload.product;
}

export async function updateAdminProduct(
  productId: string,
  input: Partial<SaveProductInput>
): Promise<Product> {
  const res = await fetchWithTimeout(
    `/api/admin/products/${encodeURIComponent(productId)}`,
    {
      method: "PATCH",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    }
  );
  const payload = (await res.json().catch(() => null)) as {
    product?: Product;
    error?: string;
  } | null;
  if (!res.ok || !payload?.product) {
    throw new Error(payload?.error || "Failed to update product.");
  }
  return payload.product;
}
