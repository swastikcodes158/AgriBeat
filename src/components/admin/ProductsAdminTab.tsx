"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  AlertCircle,
  CheckCircle2,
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
} from "@/lib/numberInput";
import type { Product } from "@/types/database";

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

const PACKING_PLACEHOLDERS = [
  "e.g. 4 kg Bag",
  "e.g. 2 kg Bag",
  "e.g. 1 kg Pouch",
  "e.g. 5 kg Bag",
  "e.g. 500 g Pouch",
  "e.g. 10 kg Bag",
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
  const [packingTypes, setPackingTypes] = useState<string[]>(["4 kg Bag"]);
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);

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
    setPackingTypes(["4 kg Bag", "2 kg Bag"]);
    setIsActive(true);
    setError(null);
    setModalOpen(true);
  }

  function openEdit(p: Product) {
    setEditing(p);
    setName(p.name);
    setProductCode(p.product_code ?? "");
    setCropName(p.crop_name);
    setPackingTypes(p.packing_types.length > 0 ? [...p.packing_types] : [""]);
    setIsActive(Boolean(p.is_active));
    setError(null);
    setModalOpen(true);
  }

  function handlePackingCountChange(rawValue: string) {
    const parsed = clampNonNegativeNumber(rawValue, true);
    const count = Math.max(1, parsed);
    setPackingTypes((prev) => {
      if (prev.length === count) return prev;
      if (prev.length > count) return prev.slice(0, count);
      return [...prev, ...Array(count - prev.length).fill("")];
    });
  }

  function updatePackingAt(index: number, value: string) {
    setPackingTypes((prev) =>
      prev.map((item, idx) => (idx === index ? value : item))
    );
  }

  function addPackingRow() {
    setPackingTypes((prev) =>
      prev.length >= MAX_PACKING_TYPES ? prev : [...prev, ""]
    );
  }

  function removePackingRow(index: number) {
    setPackingTypes((prev) =>
      prev.length <= 1 ? prev : prev.filter((_, idx) => idx !== index)
    );
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const cleanName = name.trim();
    const cleanCrop = cropName.trim();
    const cleanPackings = Array.from(
      new Set(packingTypes.map((pt) => pt.trim()).filter(Boolean))
    );

    if (cleanName.length < 2) {
      setError("Product Name is required (at least 2 characters).");
      return;
    }
    if (cleanCrop.length < 2) {
      setError("Crop Name is required (e.g., Corn, Wheat, Soybean).");
      return;
    }
    if (cleanPackings.length === 0) {
      setError("Enter at least one packing size (e.g., 4 kg Bag).");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: cleanName,
        product_code: productCode.trim() || undefined,
        crop_name: cleanCrop,
        packing_types: cleanPackings,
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
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-emerald-800"
        >
          <Plus className="h-4 w-4" />
          <span>Add Product</span>
        </button>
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
          <TableSkeleton rows={5} cols={5} />
        ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] text-left text-xs">
            <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Product</th>
                <th className="px-3 py-3">Crop</th>
                <th className="px-3 py-3">Packing Types</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-4 py-8 text-center text-slate-500"
                  >
                    Loading products...
                  </td>
                </tr>
              ) : filteredProducts.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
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
                      <div className="flex flex-wrap gap-1.5">
                        {p.packing_types.map((pt) => (
                          <span
                            key={pt}
                            className="inline-flex rounded-lg bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-900 ring-1 ring-emerald-200"
                          >
                            {pt}
                          </span>
                        ))}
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
                <div className="col-span-2">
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
                      min={0}
                      step={1}
                      value={packingTypes.length}
                      onKeyDown={blockNegativeKeyDown}
                      onChange={(e) => handlePackingCountChange(e.target.value)}
                      onBlur={(e) => handlePackingCountChange(e.target.value)}
                      className="w-16 rounded-lg border border-emerald-300 bg-white px-2.5 py-1.5 text-center text-xs font-extrabold tabular-nums text-emerald-950 outline-none focus:border-emerald-600"
                    />
                    <button
                      type="button"
                      disabled={packingTypes.length >= MAX_PACKING_TYPES}
                      onClick={addPackingRow}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-800 disabled:opacity-45"
                    >
                      <Plus className="h-3 w-3" />
                      <span>Add</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  {packingTypes.map((pt, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <span className="w-6 shrink-0 text-center text-[11px] font-bold text-emerald-800">
                        {idx + 1}.
                      </span>
                      <input
                        type="text"
                        required
                        value={pt}
                        onChange={(e) => updatePackingAt(idx, e.target.value)}
                        placeholder={
                          PACKING_PLACEHOLDERS[
                            idx % PACKING_PLACEHOLDERS.length
                          ]
                        }
                        className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 outline-none focus:border-emerald-600"
                      />
                      {packingTypes.length > 1 && (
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
                  ))}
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
