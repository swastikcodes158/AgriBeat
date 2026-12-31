"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  Package,
  Pencil,
  Plus,
  Search,
  ToggleLeft,
  ToggleRight,
  Trash2,
  X,
} from "lucide-react";
import {
  createAdminProduct,
  fetchAdminProducts,
  updateAdminProduct,
} from "@/lib/salesOrdersApi";
import { StagedModal } from "@/components/ui/StagedModal";
import { SyncProgressBar, TableSkeleton } from "@/components/ui/Skeleton";
import {
  blockNegativeKeyDown,
  clampNonNegativeNumber,
  clampNonNegativeString,
} from "@/lib/numberInput";
import {
  formatDefaultPackingLabel,
  normalizePackingSizes,
} from "@/lib/weightUtils";
import type { PackingSizeOption, Product } from "@/types/database";

interface PackingDraftRow {
  size_kg: string;
  label: string;
}

function emptyPackingRow(defaultKg = ""): PackingDraftRow {
  return { size_kg: defaultKg, label: "" };
}

function formatPricePerKg(val: number | null | undefined): string {
  const num = Number(val ?? 0) || 0;
  return `₹${num.toLocaleString("en-IN", { maximumFractionDigits: 2 })}/kg`;
}

function escapeCsvCell(value: unknown): string {
  const s = String(value ?? "");
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

const CROP_PRESETS = [
  "Corn",
  "Wheat",
  "Soybean",
  "Cotton",
  "Paddy",
  "Mustard",
  "Bajra",
  "Sorghum",
];

const MAX_PACKING_TYPES = 6;

export function ProductsAdminTab() {
  const [products, setProducts] = useState<Product[]>([]);
  const [tablesAvailable, setTablesAvailable] = useState(true);
  const [tableMsg, setTableMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [cropFilter, setCropFilter] = useState("ALL");

  // Create / Edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [name, setName] = useState("");
  const [productCode, setProductCode] = useState("");
  const [cropName, setCropName] = useState("Corn");
  const [pricePerKg, setPricePerKg] = useState("0");
  const [packingRows, setPackingRows] = useState<PackingDraftRow[]>([
    emptyPackingRow("4"),
    emptyPackingRow("2"),
  ]);
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);

  // Inline table price editing state
  const [inlinePriceId, setInlinePriceId] = useState<string | null>(null);
  const [inlinePriceVal, setInlinePriceVal] = useState("0");
  const [savingInlinePriceId, setSavingInlinePriceId] = useState<string | null>(null);
  const [exportingExcel, setExportingExcel] = useState(false);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchAdminProducts();
      setProducts(res.products);
      setTablesAvailable(res.tablesAvailable);
      setTableMsg(res.message ?? null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load products."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadProducts();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadProducts]);

  const cropOptions = useMemo(() => {
    const set = new Set<string>();
    for (const p of products) {
      if (p.crop_name?.trim()) set.add(p.crop_name.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (cropFilter !== "ALL" && p.crop_name !== cropFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.product_code ?? "").toLowerCase().includes(q) ||
        p.crop_name.toLowerCase().includes(q) ||
        p.packing_types.some((pt) => pt.toLowerCase().includes(q))
      );
    });
  }, [cropFilter, products, searchQuery]);

  function openCreate() {
    setEditing(null);
    setName("");
    setProductCode("");
    setCropName("Corn");
    setPricePerKg("0");
    setPackingRows([emptyPackingRow("4"), emptyPackingRow("2")]);
    setIsActive(true);
    setError(null);
    setModalOpen(true);
  }

  function openEdit(p: Product) {
    setEditing(p);
    setName(p.name);
    setProductCode(p.product_code ?? "");
    setCropName(p.crop_name);
    setPricePerKg(String(Number(p.price_per_kg ?? 0) || 0));
    const normalized = normalizePackingSizes(p.packing_sizes, p.packing_types);
    setPackingRows(
      normalized.length > 0
        ? normalized.map((ps) => ({
            size_kg: String(ps.size_kg),
            label:
              ps.label === formatDefaultPackingLabel(ps.size_kg) ? "" : ps.label,
          }))
        : [emptyPackingRow("1")]
    );
    setIsActive(Boolean(p.is_active));
    setError(null);
    setModalOpen(true);
  }

  function startInlinePriceEdit(p: Product) {
    setInlinePriceId(p.id);
    setInlinePriceVal(String(Number(p.price_per_kg ?? 0) || 0));
    setError(null);
  }

  async function saveInlinePrice(p: Product) {
    const num = Math.max(0, Math.round((Number(inlinePriceVal) || 0) * 100) / 100);
    setSavingInlinePriceId(p.id);
    setError(null);
    setNotice(null);
    try {
      const updated = await updateAdminProduct(p.id, { price_per_kg: num });
      setProducts((prev) =>
        prev.map((row) => (row.id === p.id ? updated : row))
      );
      setInlinePriceId(null);
      setNotice(`Updated price for "${p.name}" to ${formatPricePerKg(updated.price_per_kg)}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update price.");
    } finally {
      setSavingInlinePriceId(null);
    }
  }

  function handleExportCsv() {
    const headers = [
      "Product Name",
      "Product Code",
      "Crop Name",
      "Price per KG (INR)",
      "Packing Types",
      "Status",
    ];
    const lines = [
      headers.map(escapeCsvCell).join(","),
      ...filteredProducts.map((p) =>
        [
          p.name,
          p.product_code ?? "",
          p.crop_name,
          Number(p.price_per_kg ?? 0) || 0,
          p.packing_types.join(" | "),
          p.is_active ? "Active" : "Inactive",
        ]
          .map(escapeCsvCell)
          .join(",")
      ),
    ];
    const blob = new Blob([`\uFEFF${lines.join("\n")}`], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const today = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `AgriBeat_Products_${today}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleExportExcel() {
    setExportingExcel(true);
    setError(null);
    try {
      const XLSX = await import("xlsx");
      const rows = filteredProducts.map((p) => ({
        "Product Name": p.name,
        "Product Code": p.product_code ?? "",
        "Crop Name": p.crop_name,
        "Price per KG (₹)": Number(p.price_per_kg ?? 0) || 0,
        "Packing Types": p.packing_types.join(", "),
        Status: p.is_active ? "Active" : "Inactive",
      }));
      const ws = XLSX.utils.json_to_sheet(rows);
      ws["!cols"] = [
        { wch: 24 },
        { wch: 16 },
        { wch: 16 },
        { wch: 18 },
        { wch: 30 },
        { wch: 12 },
      ];
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Products");
      const today = new Date().toISOString().slice(0, 10);
      XLSX.writeFile(wb, `AgriBeat_Products_${today}.xlsx`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to export Excel.");
    } finally {
      setExportingExcel(false);
    }
  }

  function handlePackingCountChange(rawValue: string) {
    const parsed = clampNonNegativeNumber(rawValue, true);
    const count = Math.max(1, Math.min(MAX_PACKING_TYPES, parsed));
    setPackingRows((prev) => {
      if (prev.length === count) return prev;
      if (prev.length > count) return prev.slice(0, count);
      return [
        ...prev,
        ...Array.from({ length: count - prev.length }, () => emptyPackingRow()),
      ];
    });
  }

  function updatePackingRowAt(
    index: number,
    patch: Partial<PackingDraftRow>
  ) {
    setPackingRows((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, ...patch } : item))
    );
  }

  function addPackingRow() {
    setPackingRows((prev) =>
      prev.length >= MAX_PACKING_TYPES ? prev : [...prev, emptyPackingRow()]
    );
  }

  function removePackingRow(index: number) {
    setPackingRows((prev) =>
      prev.length <= 1 ? prev : prev.filter((_, idx) => idx !== index)
    );
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const cleanName = name.trim();
    const cleanCrop = cropName.trim();
    const cleanPackingSizes: PackingSizeOption[] = [];
    const seen = new Set<string>();

    for (const row of packingRows) {
      const sizeNum = Number(row.size_kg);
      if (!Number.isFinite(sizeNum) || sizeNum <= 0) {
        setError("Every packing row needs a valid Packet Size > 0 kg (e.g., 4, 2, 0.5).");
        return;
      }
      const cleanSize = Math.round(sizeNum * 1000) / 1000;
      const label = row.label.trim() || formatDefaultPackingLabel(cleanSize);
      const key = `${label.toLowerCase()}::${cleanSize}`;
      if (seen.has(key)) continue;
      seen.add(key);
      cleanPackingSizes.push({ label, size_kg: cleanSize });
    }

    if (cleanName.length < 2) {
      setError("Product Name is required (at least 2 characters).");
      return;
    }
    if (cleanCrop.length < 2) {
      setError("Crop Name is required (e.g., Corn, Wheat, Soybean).");
      return;
    }
    if (cleanPackingSizes.length === 0) {
      setError("Enter at least one packing size (> 0 kg).");
      return;
    }

    setSaving(true);
    try {
      const cleanPrice = Math.max(
        0,
        Math.round((Number(pricePerKg) || 0) * 100) / 100
      );
      const payload = {
        name: cleanName,
        product_code: productCode.trim() || undefined,
        crop_name: cleanCrop,
        price_per_kg: cleanPrice,
        packing_sizes: cleanPackingSizes,
        packing_types: cleanPackingSizes.map((ps) => ps.label),
        is_active: isActive,
      };
      if (editing) {
        await updateAdminProduct(editing.id, payload);
        setNotice(`Updated product "${cleanName}" (${cleanCrop}).`);
      } else {
        await createAdminProduct(payload);
        setNotice(`Added product "${cleanName}" (${cleanCrop}).`);
      }
      setModalOpen(false);
      await loadProducts();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to save product."
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(p: Product) {
    const prevList = products;
    const nextActive = !p.is_active;
    setError(null);
    setNotice(null);
    // Optimistic UI update
    setProducts((prev) =>
      prev.map((row) =>
        row.id === p.id ? { ...row, is_active: nextActive } : row
      )
    );
    try {
      await updateAdminProduct(p.id, { is_active: nextActive });
      setNotice(`${p.name} marked ${nextActive ? "Active" : "Inactive"}.`);
    } catch (err) {
      setProducts(prevList);
      setError(
        err instanceof Error ? err.message : "Failed to update product status."
      );
    }
  }

  return (
    <div className="space-y-4">
      {!tablesAvailable && (
        <div className="flex items-start gap-2 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <span>
            {tableMsg ||
              "Run supabase/products_catalog.sql in Supabase SQL Editor to enable the Product Catalog."}
          </span>
        </div>
      )}

      {error && !modalOpen && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-800">
          {error}
        </div>
      )}
      {notice && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-900">
          <CheckCircle2 className="h-4 w-4 text-emerald-700" />
          <span>{notice}</span>
        </div>
      )}

      {/* Header Bar */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/85 bg-white px-4 py-3 shadow-xs">
        <div className="flex items-center gap-2">
          <Package className="h-5 w-5 text-emerald-700" />
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Product &amp; Crop Catalog
            </h3>
            <p className="text-[11px] text-slate-500">
              {products.length} product(s) • Define crop &amp; packing types for
              field Sales Order dropdowns.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={filteredProducts.length === 0}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            disabled={filteredProducts.length === 0 || exportingExcel}
            onClick={() => void handleExportExcel()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-900 hover:bg-emerald-100 disabled:opacity-50"
          >
            {exportingExcel ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
            )}
            <span>Excel</span>
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-emerald-800"
          >
            <Plus className="h-4 w-4" />
            <span>Add Product</span>
          </button>
        </div>
      </section>

      {/* Filters */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/85 bg-white px-4 py-2.5 shadow-xs">
        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search product, code, crop, packing..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-900 outline-none focus:border-emerald-600 focus:bg-white"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setCropFilter("ALL")}
            className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${
              cropFilter === "ALL"
                ? "bg-emerald-700 text-white"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            All Crops ({products.length})
          </button>
          {cropOptions.map((crop) => (
            <button
              key={crop}
              type="button"
              onClick={() => setCropFilter(crop)}
              className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${
                cropFilter === crop
                  ? "bg-emerald-700 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {crop}
            </button>
          ))}
        </div>
      </section>

      <SyncProgressBar active={loading} label="Syncing product catalog..." />

      {/* Products Table */}
      <section className="overflow-hidden rounded-2xl border border-slate-200/85 bg-white shadow-sm">
        {loading && products.length === 0 ? (
          <TableSkeleton rows={5} cols={6} />
        ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[880px] text-left text-xs">
            <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Product</th>
                <th className="px-3 py-3">Crop</th>
                <th className="px-3 py-3">Price / KG</th>
                <th className="px-3 py-3">Packing Types</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-8 text-center text-slate-500"
                  >
                    Loading products...
                  </td>
                </tr>
              ) : filteredProducts.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-8 text-center text-slate-500"
                  >
                    {products.length === 0
                      ? 'No products configured yet. Click "Add Product" to create your first product.'
                      : "No products match your search or crop filter."}
                  </td>
                </tr>
              ) : (
                filteredProducts.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <p className="font-bold text-slate-900">{p.name}</p>
                      {p.product_code && (
                        <p className="font-mono text-[10px] text-slate-500">
                          Code: {p.product_code}
                        </p>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <span className="inline-flex rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-900 ring-1 ring-amber-200">
                        {p.crop_name}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      {inlinePriceId === p.id ? (
                        <div className="inline-flex items-center gap-1">
                          <span className="text-[11px] font-bold text-slate-500">₹</span>
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            autoFocus
                            value={inlinePriceVal}
                            onKeyDown={(e) => {
                              blockNegativeKeyDown(e);
                              if (e.key === "Enter") {
                                e.preventDefault();
                                void saveInlinePrice(p);
                              } else if (e.key === "Escape") {
                                setInlinePriceId(null);
                              }
                            }}
                            onChange={(e) =>
                              setInlinePriceVal(clampNonNegativeString(e.target.value))
                            }
                            className="w-20 rounded-lg border border-emerald-500 bg-white px-2 py-1 text-xs font-bold tabular-nums text-slate-900 outline-none"
                          />
                          <button
                            type="button"
                            disabled={savingInlinePriceId === p.id}
                            onClick={() => void saveInlinePrice(p)}
                            aria-label="Save price"
                            className="rounded-lg bg-emerald-700 p-1 text-white hover:bg-emerald-800 disabled:opacity-50"
                          >
                            {savingInlinePriceId === p.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Check className="h-3.5 w-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => setInlinePriceId(null)}
                            aria-label="Cancel price edit"
                            className="rounded-lg border border-slate-200 bg-white p-1 text-slate-500 hover:bg-slate-100"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => startInlinePriceEdit(p)}
                          title="Click to edit price per KG"
                          className="group inline-flex items-center gap-1 rounded-lg bg-slate-50 px-2.5 py-1 text-[11px] font-bold tabular-nums text-slate-900 ring-1 ring-slate-200 hover:bg-emerald-50 hover:text-emerald-900 hover:ring-emerald-300"
                        >
                          <span>{formatPricePerKg(p.price_per_kg)}</span>
                          <Pencil className="h-3 w-3 text-slate-400 group-hover:text-emerald-700" />
                        </button>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap gap-1.5">
                        {normalizePackingSizes(p.packing_sizes, p.packing_types).map(
                          (ps) => {
                            const defaultLabel = formatDefaultPackingLabel(ps.size_kg);
                            return (
                              <span
                                key={`${ps.label}-${ps.size_kg}`}
                                title={`${ps.size_kg} kg per packet`}
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-900 ring-1 ring-emerald-200"
                              >
                                <span>{ps.label}</span>
                                {ps.label !== defaultLabel && (
                                  <span className="text-[10px] font-bold text-emerald-700">
                                    ({ps.size_kg} kg)
                                  </span>
                                )}
                              </span>
                            );
                          }
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <span
                        className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                          p.is_active
                            ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                            : "border-slate-200 bg-slate-100 text-slate-600"
                        }`}
                      >
                        {p.is_active ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEdit(p)}
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100"
                        >
                          <Pencil className="h-3 w-3" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleToggleActive(p)}
                          title={p.is_active ? "Deactivate" : "Activate"}
                          className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50"
                        >
                          {p.is_active ? (
                            <ToggleRight className="h-4 w-4 text-emerald-700" />
                          ) : (
                            <ToggleLeft className="h-4 w-4 text-slate-400" />
                          )}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        )}
      </section>

      {/* Create / Edit Product Modal */}
      <StagedModal
        open={modalOpen}
        onClose={() => {
          if (!saving) setModalOpen(false);
        }}
        ariaLabel={editing ? "Edit Product" : "Add Product"}
        maxWidthClass="max-w-lg"
      >
            <div className="flex items-center justify-between bg-gradient-to-r from-emerald-950 to-emerald-800 px-5 py-3.5 text-white">
              <h3 className="text-sm font-extrabold">
                {editing ? `Edit Product — ${editing.name}` : "Add New Product"}
              </h3>
              <button
                type="button"
                disabled={saving}
                onClick={() => setModalOpen(false)}
                aria-label="Close"
                className="rounded-lg p-1 text-white/80 hover:bg-white/15 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={handleSave}
              className="flex-1 space-y-4 overflow-y-auto p-5"
            >
              {error && (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-800">
                  {error}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2 sm:col-span-1">
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Product Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. AB-101"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-emerald-600"
                  />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Product Code (Optional)
                  </label>
                  <input
                    type="text"
                    value={productCode}
                    onChange={(e) => setProductCode(e.target.value)}
                    placeholder="e.g. PRD-101"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 outline-none focus:border-emerald-600"
                  />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Crop Name *
                  </label>
                  <input
                    list="product-crop-presets"
                    type="text"
                    required
                    value={cropName}
                    onChange={(e) => setCropName(e.target.value)}
                    placeholder="e.g. Corn, Wheat, Soybean"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-medium text-slate-900 outline-none focus:border-emerald-600"
                  />
                  <datalist id="product-crop-presets">
                    {CROP_PRESETS.map((c) => (
                      <option key={c} value={c} />
                    ))}
                  </datalist>
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Price per KG (₹)
                  </label>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-500">
                      ₹
                    </span>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={pricePerKg}
                      onKeyDown={blockNegativeKeyDown}
                      onChange={(e) =>
                        setPricePerKg(clampNonNegativeString(e.target.value))
                      }
                      placeholder="0.00"
                      className="w-full rounded-xl border border-slate-300 py-2 pl-7 pr-10 text-xs font-bold tabular-nums text-slate-900 outline-none focus:border-emerald-600"
                    />
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-bold text-slate-400">
                      /kg
                    </span>
                  </div>
                </div>
              </div>

              {/* Packing Types Builder */}
              <div className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50/55 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <label
                      htmlFor="packing-count-input"
                      className="block text-xs font-extrabold text-emerald-950"
                    >
                      How many types of packing? *
                    </label>
                    <p className="text-[10px] text-emerald-800">
                      Enter 1–{MAX_PACKING_TYPES} or add rows manually below.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      id="packing-count-input"
                      type="number"
                      min={1}
                      max={MAX_PACKING_TYPES}
                      step={1}
                      value={packingRows.length}
                      onKeyDown={blockNegativeKeyDown}
                      onChange={(e) => handlePackingCountChange(e.target.value)}
                      onBlur={(e) => handlePackingCountChange(e.target.value)}
                      className="w-16 rounded-lg border border-emerald-300 bg-white px-2.5 py-1.5 text-center text-xs font-extrabold tabular-nums text-emerald-950 outline-none focus:border-emerald-600"
                    />
                    <button
                      type="button"
                      disabled={packingRows.length >= MAX_PACKING_TYPES}
                      onClick={addPackingRow}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-800 disabled:opacity-45"
                    >
                      <Plus className="h-3 w-3" />
                      <span>Add</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  {packingRows.map((row, idx) => {
                    const sizeNum = Number(row.size_kg);
                    const autoLabel =
                      Number.isFinite(sizeNum) && sizeNum > 0
                        ? formatDefaultPackingLabel(sizeNum)
                        : "e.g. 4 kg";
                    return (
                      <div key={idx} className="flex items-center gap-2">
                        <span className="w-5 shrink-0 text-center text-[11px] font-bold text-emerald-800">
                          {idx + 1}.
                        </span>
                        <div className="relative w-32 shrink-0">
                          <input
                            type="number"
                            required
                            min="0.001"
                            step="0.001"
                            aria-label={`Packet Size (kg) ${idx + 1}`}
                            value={row.size_kg}
                            onKeyDown={blockNegativeKeyDown}
                            onChange={(e) =>
                              updatePackingRowAt(idx, {
                                size_kg: clampNonNegativeString(e.target.value),
                              })
                            }
                            placeholder="4, 2, 0.5"
                            className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-2.5 pr-8 text-xs font-bold tabular-nums text-slate-900 outline-none focus:border-emerald-600"
                          />
                          <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-bold text-slate-400">
                            kg
                          </span>
                        </div>
                        <input
                          type="text"
                          aria-label={`Display label ${idx + 1}`}
                          value={row.label}
                          onChange={(e) =>
                            updatePackingRowAt(idx, { label: e.target.value })
                          }
                          placeholder={`Label (default: ${autoLabel})`}
                          className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 outline-none focus:border-emerald-600"
                        />
                        {packingRows.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removePackingRow(idx)}
                            aria-label={`Remove packing ${idx + 1}`}
                            className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-slate-700">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-emerald-700"
                />
                <span>Active Product (visible in field Sales Order dropdowns)</span>
              </label>

              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setModalOpen(false)}
                  className="flex-1 rounded-xl border border-slate-300 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-700 py-2.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
                >
                  {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>
                    {saving
                      ? "Saving..."
                      : editing
                        ? "Save Product"
                        : "Create Product"}
                  </span>
                </button>
              </div>
            </form>
      </StagedModal>
    </div>
  );
}
