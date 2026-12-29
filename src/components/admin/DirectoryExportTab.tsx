"use client";

import { useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Download,
  FileSpreadsheet,
  MapPin,
  Pencil,
  Search,
  Sprout,
  Store,
} from "lucide-react";
import { getVillageTehsil } from "@/lib/fieldApi";
import { formatDate, formatMobile } from "@/lib/routing";
import { getVillagePotentialSummary } from "@/lib/villagePotentials";
import {
  formatDistrictVillageLabel,
  sortVillagesByDistrictAndName,
} from "@/lib/villageSort";
import { EditVillageModal } from "@/components/EditVillageModal";
import { EmptyState } from "@/components/ui/EmptyState";
import { TableSkeleton } from "@/components/ui/Skeleton";
import type { Farmer, Retailer, VillageBeat } from "@/types/database";

type DirectoryMode = "farmers" | "retailers" | "villages";
type SortDir = "desc" | "asc";

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? "");
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function downloadCsvFile(filename: string, headers: string[], rows: unknown[][]) {
  const lines = [
    headers.map(escapeCsvCell).join(","),
    ...rows.map((row) => row.map(escapeCsvCell).join(",")),
  ];
  const blob = new Blob(["\uFEFF" + lines.join("\r\n")], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

interface DirectoryExportTabProps {
  farmers: Farmer[];
  retailers: Retailer[];
  villages: VillageBeat[];
  loading: boolean;
  showFarmers?: boolean;
  onOpenExcelExport?: () => void;
  onVillageUpdated?: (updated: VillageBeat) => void;
}

export function DirectoryExportTab({
  farmers,
  retailers,
  villages,
  loading,
  showFarmers = true,
  onOpenExcelExport,
  onVillageUpdated,
}: DirectoryExportTabProps) {
  const [mode, setMode] = useState<DirectoryMode>(
    showFarmers ? "farmers" : "retailers"
  );
  const safeMode: DirectoryMode =
    !showFarmers && mode === "farmers" ? "retailers" : mode;
  const [searchQuery, setSearchQuery] = useState("");
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const [exportError, setExportError] = useState<string | null>(null);
  const [editingVillage, setEditingVillage] = useState<VillageBeat | null>(
    null
  );

  const villageById = useMemo(
    () => new Map(villages.map((v) => [v.id, v])),
    [villages]
  );

  const filteredFarmers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = farmers.filter((f) => {
      if (!q) return true;
      const v = f.village_id ? villageById.get(f.village_id) : undefined;
      return (
        f.name.toLowerCase().includes(q) ||
        f.mobile.includes(q) ||
        (v?.village_name ?? "").toLowerCase().includes(q) ||
        (v?.district ?? "").toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      const ca = Number(a.survey_count ?? 0);
      const cb = Number(b.survey_count ?? 0);
      if (ca !== cb) return sortDir === "desc" ? cb - ca : ca - cb;
      return a.name.localeCompare(b.name);
    });
  }, [farmers, searchQuery, sortDir, villageById]);

  const filteredRetailers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = retailers.filter((r) => {
      if (!q) return true;
      const v = r.village_id ? villageById.get(r.village_id) : undefined;
      return (
        r.firm_name.toLowerCase().includes(q) ||
        r.mobile.includes(q) ||
        (r.place ?? "").toLowerCase().includes(q) ||
        (v?.village_name ?? "").toLowerCase().includes(q) ||
        (v?.district ?? "").toLowerCase().includes(q) ||
        getVillageTehsil(v).toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      const ca = Number(a.survey_count ?? 0);
      const cb = Number(b.survey_count ?? 0);
      if (ca !== cb) return sortDir === "desc" ? cb - ca : ca - cb;
      return a.firm_name.localeCompare(b.firm_name);
    });
  }, [retailers, searchQuery, sortDir, villageById]);

  const filteredVillages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = villages.filter((v) => {
      if (!q) return true;
      return (
        formatDistrictVillageLabel(v).toLowerCase().includes(q) ||
        getVillageTehsil(v).toLowerCase().includes(q)
      );
    });
    return sortVillagesByDistrictAndName(list);
  }, [searchQuery, villages]);

  function toggleSort() {
    setSortDir((prev) => (prev === "desc" ? "asc" : "desc"));
  }

  async function handleExportCsv() {
    setExportError(null);
    const rowCount =
      safeMode === "farmers"
        ? filteredFarmers.length
        : safeMode === "retailers"
          ? filteredRetailers.length
          : filteredVillages.length;
    try {
      const checkRes = await fetch("/api/audit/export", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          format: "csv",
          scope: searchQuery.trim() ? "filtered" : "all",
          entity_type: safeMode,
          row_count: rowCount,
        }),
      });
      if (!checkRes.ok) {
        const errData = (await checkRes.json().catch(() => null)) as {
          error?: string;
        } | null;
        setExportError(
          errData?.error || "Bulk CSV export is not permitted for your role."
        );
        return;
      }
    } catch {
      setExportError("Could not verify export permissions. Please retry.");
      return;
    }

    const dateStamp = new Date().toISOString().slice(0, 10);
    if (safeMode === "farmers") {
      downloadCsvFile(
        `agribeat_farmers_campaign_${dateStamp}.csv`,
        [
          "Farmer Name",
          "Mobile",
          "Village",
          "Tehsil",
          "District",
          "Total Agri Land (Acres)",
          "User Status",
          "KH26 Pkts",
          "Total Activities",
          "Last Visited At",
        ],
        filteredFarmers.map((f) => {
          const v = f.village_id ? villageById.get(f.village_id) : undefined;
          return [
            f.name,
            f.mobile,
            v?.village_name ?? "",
            getVillageTehsil(v),
            v?.district ?? "",
            f.total_acres ?? 0,
            f.user_status ?? "",
            f.kh26_pkts ?? 0,
            Number(f.survey_count ?? 0),
            f.last_visited_at ? formatDate(f.last_visited_at) : "",
          ];
        })
      );
    } else if (safeMode === "retailers") {
      downloadCsvFile(
        `agribeat_retailers_campaign_${dateStamp}.csv`,
        [
          "Firm Name",
          "Mobile",
          "Place",
          "Village",
          "Tehsil",
          "District",
          "Sales Plan",
          "Total Activities",
          "Last Visited At",
        ],
        filteredRetailers.map((r) => {
          const v = r.village_id ? villageById.get(r.village_id) : undefined;
          return [
            r.firm_name,
            r.mobile,
            r.place ?? "",
            v?.village_name ?? "",
            getVillageTehsil(v),
            v?.district ?? "",
            r.kh27_sales_plan ?? "",
            Number(r.survey_count ?? 0),
            r.last_visited_at ? formatDate(r.last_visited_at) : "",
          ];
        })
      );
    } else {
      downloadCsvFile(
        `agribeat_villages_corn_potential_${dateStamp}.csv`,
        [
          "Village Name",
          "District",
          "Tehsil",
          "Rabi Crop Potential (KG)",
          "Kharif Crop Potential (KG)",
          "Total Crop Potential (KG)",
        ],
        filteredVillages.map((v) => {
          const rabi = Number(v.rabi_corn_potential_kg ?? 0);
          const kharif = Number(v.kharif_corn_potential_kg ?? 0);
          return [
            v.village_name,
            v.district,
            getVillageTehsil(v),
            rabi,
            kharif,
            rabi + kharif,
          ];
        })
      );
    }
  }

  const SortIcon =
    sortDir === "desc" ? ArrowDown : sortDir === "asc" ? ArrowUp : ArrowUpDown;

  if (loading) {
    return (
      <div className="space-y-3">
        <div className="min-h-[68px] rounded-2xl border border-slate-200/85 bg-white p-4">
          <div className="ab-shimmer h-8 w-full max-w-md rounded-xl" />
        </div>
        <div className="overflow-hidden rounded-2xl border border-slate-200/85 bg-white">
          <TableSkeleton rows={6} cols={6} />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Controls & Export Bar */}
      <section className="rounded-2xl border border-slate-200/85 bg-white p-4 shadow-sm">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl bg-slate-100 p-1">
              {showFarmers && (
                <button
                  type="button"
                  onClick={() => setMode("farmers")}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                    safeMode === "farmers"
                      ? "bg-emerald-700 text-white shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <Sprout className="h-3.5 w-3.5" />
                  <span>Farmers ({farmers.length})</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setMode("retailers")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  safeMode === "retailers"
                    ? "bg-emerald-700 text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Store className="h-3.5 w-3.5" />
                <span>Retailers ({retailers.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setMode("villages")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  safeMode === "villages"
                    ? "bg-emerald-700 text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <MapPin className="h-3.5 w-3.5" />
                <span>Villages ({villages.length})</span>
              </button>
            </div>

            <div className="relative min-w-[220px] flex-1 sm:flex-initial">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={`Search ${safeMode}, mobile, village...`}
                className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2 pl-8 pr-3 text-xs font-medium text-slate-900 placeholder:text-slate-400 outline-none focus:border-emerald-600 focus:bg-white"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onOpenExcelExport && (
              <button
                type="button"
                onClick={onOpenExcelExport}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-800"
              >
                <FileSpreadsheet className="h-4 w-4" />
                <span>Export Excel</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleExportCsv()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2.5 text-xs font-bold text-emerald-900 shadow-xs transition hover:bg-emerald-100"
            >
              <Download className="h-4 w-4" />
              <span>Export Campaign CSV</span>
            </button>
          </div>
        </div>
        {exportError && (
          <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800">
            {exportError}
          </div>
        )}
      </section>

      {/* Directory Table */}
      <section className="overflow-hidden rounded-2xl border border-slate-200/85 bg-white shadow-sm">
        <div className="overflow-x-auto">
          {safeMode === "farmers" ? (
            <table className="w-full min-w-[820px] text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Farmer</th>
                  <th className="px-3 py-3">Village / Tehsil / District</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-3 py-3 text-right">Total Agri Land</th>
                  <th className="px-3 py-3 text-right">KH26 Pkts</th>
                  <th className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={toggleSort}
                      className="inline-flex items-center gap-1 uppercase hover:text-emerald-800"
                    >
                      <span>Total Activities</span>
                      <SortIcon className="h-3.5 w-3.5 text-emerald-700" />
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredFarmers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-4">
                      <EmptyState
                        compact
                        icon={<Sprout className="h-5 w-5" />}
                        title="No farmers found"
                        description="Try clearing your search filter to view all mapped farmers."
                        action={
                          searchQuery.trim() ? (
                            <button
                              type="button"
                              onClick={() => setSearchQuery("")}
                              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                            >
                              Clear Search
                            </button>
                          ) : undefined
                        }
                      />
                    </td>
                  </tr>
                ) : (
                  filteredFarmers.map((f) => {
                    const v = f.village_id
                      ? villageById.get(f.village_id)
                      : undefined;
                    const count = Number(f.survey_count ?? 0);
                    const isLg =
                      String(f.user_status ?? "")
                        .toLowerCase()
                        .includes("user farmer") ||
                      Number(f.kh26_pkts ?? 0) > 0;
                    return (
                      <tr key={f.id} className="hover:bg-emerald-50/35">
                        <td className="px-4 py-3">
                          <p className="font-bold text-slate-900">{f.name}</p>
                          <p className="font-mono text-[11px] text-slate-500">
                            {formatMobile(f.mobile)}
                          </p>
                        </td>
                        <td className="px-3 py-3 text-slate-700">
                          <p className="font-medium">
                            {v ? formatDistrictVillageLabel(v) : "—"}
                          </p>
                          {getVillageTehsil(v) && (
                            <p className="text-[11px] text-slate-500">
                              {getVillageTehsil(v)}
                            </p>
                          )}
                        </td>
                        <td className="px-3 py-3">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              isLg
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-sky-100 text-sky-900"
                            }`}
                          >
                            {f.user_status || (isLg ? "User Farmer" : "New Farmer")}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums text-slate-700">
                          {f.total_acres ?? 0} ac
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums text-slate-700">
                          {f.kh26_pkts ?? 0}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <span className="inline-flex items-center rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-extrabold tabular-nums text-indigo-900 ring-1 ring-indigo-200/70">
                            {count}
                          </span>
                          {f.last_visited_at && (
                            <p className="mt-0.5 text-[10px] text-slate-400">
                              {formatDate(f.last_visited_at)}
                            </p>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          ) : safeMode === "retailers" ? (
            <table className="w-full min-w-[740px] text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Retailer Firm</th>
                  <th className="px-3 py-3">Place</th>
                  <th className="px-3 py-3">Village / Tehsil / District</th>
                  <th className="px-3 py-3">Sales Plan</th>
                  <th className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={toggleSort}
                      className="inline-flex items-center gap-1 uppercase hover:text-emerald-800"
                    >
                      <span>Total Activities</span>
                      <SortIcon className="h-3.5 w-3.5 text-emerald-700" />
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRetailers.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-4">
                      <EmptyState
                        compact
                        icon={<Store className="h-5 w-5" />}
                        title="No retailers found"
                        description="Try clearing your search filter to view all mapped retailers."
                        action={
                          searchQuery.trim() ? (
                            <button
                              type="button"
                              onClick={() => setSearchQuery("")}
                              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                            >
                              Clear Search
                            </button>
                          ) : undefined
                        }
                      />
                    </td>
                  </tr>
                ) : (
                  filteredRetailers.map((r) => {
                    const v = r.village_id
                      ? villageById.get(r.village_id)
                      : undefined;
                    const count = Number(r.survey_count ?? 0);
                    return (
                      <tr key={r.id} className="hover:bg-emerald-50/35">
                        <td className="px-4 py-3">
                          <p className="font-bold text-slate-900">
                            {r.firm_name}
                          </p>
                          <p className="font-mono text-[11px] text-slate-500">
                            {formatMobile(r.mobile)}
                          </p>
                        </td>
                        <td className="px-3 py-3 text-slate-700">
                          {r.place || "—"}
                        </td>
                        <td className="px-3 py-3 text-slate-700">
                          <p className="font-medium">
                            {v ? formatDistrictVillageLabel(v) : "—"}
                          </p>
                          {getVillageTehsil(v) && (
                            <p className="text-[11px] text-slate-500">
                              {getVillageTehsil(v)}
                            </p>
                          )}
                        </td>
                        <td className="px-3 py-3">
                          {r.kh27_sales_plan ? (
                            <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800 ring-1 ring-emerald-200">
                              {r.kh27_sales_plan}
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <span className="inline-flex items-center rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-extrabold tabular-nums text-indigo-900 ring-1 ring-indigo-200/70">
                            {count}
                          </span>
                          {r.last_visited_at && (
                            <p className="mt-0.5 text-[10px] text-slate-400">
                              {formatDate(r.last_visited_at)}
                            </p>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full min-w-[880px] text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">District - Village</th>
                  <th className="px-3 py-3">Tehsil</th>
                  <th className="px-3 py-3 text-right">Corn (kg)</th>
                  <th className="px-3 py-3 text-right">Bajra (kg)</th>
                  <th className="px-3 py-3 text-right">Others (kg)</th>
                  <th className="px-3 py-3 text-right">Total (kg)</th>
                  <th className="px-3 py-3">GPS</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredVillages.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="p-4">
                      <EmptyState
                        compact
                        icon={<MapPin className="h-5 w-5" />}
                        title="No villages found"
                        description="Try clearing your search filter to view all villages."
                        action={
                          searchQuery.trim() ? (
                            <button
                              type="button"
                              onClick={() => setSearchQuery("")}
                              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                            >
                              Clear Search
                            </button>
                          ) : undefined
                        }
                      />
                    </td>
                  </tr>
                ) : (
                  filteredVillages.map((v) => {
                    const summary = getVillagePotentialSummary(v);
                    const hasGps =
                      typeof v.lat === "number" && typeof v.lng === "number";
                    return (
                      <tr key={v.id} className="hover:bg-emerald-50/35">
                        <td className="px-4 py-3 font-bold text-slate-900">
                          {formatDistrictVillageLabel(v)}
                          {summary.isLegacyOnly && (
                            <p className="text-[10px] font-medium text-amber-700">
                              Legacy Rabi: {summary.legacyRabiKg} kg • Kharif:{" "}
                              {summary.legacyKharifKg} kg
                            </p>
                          )}
                          {summary.custom.length > 0 && (
                            <p className="text-[10px] font-medium text-emerald-700">
                              {summary.custom
                                .map((c) => `${c.label}: ${c.kg} kg`)
                                .join(" • ")}
                            </p>
                          )}
                        </td>
                        <td className="px-3 py-3 text-slate-700">
                          {getVillageTehsil(v) || "—"}
                        </td>
                        <td className="px-3 py-3 text-right font-semibold tabular-nums text-emerald-800">
                          {summary.cornKg.toLocaleString("en-IN")}
                        </td>
                        <td className="px-3 py-3 text-right font-semibold tabular-nums text-amber-800">
                          {summary.bajraKg.toLocaleString("en-IN")}
                        </td>
                        <td className="px-3 py-3 text-right font-semibold tabular-nums text-slate-700">
                          {summary.othersKg.toLocaleString("en-IN")}
                        </td>
                        <td className="px-3 py-3 text-right font-extrabold tabular-nums text-slate-900">
                          {summary.totalKg.toLocaleString("en-IN")} kg
                        </td>
                        <td className="px-3 py-3 font-mono text-[10px] text-slate-600">
                          {hasGps
                            ? `${Number(v.lat).toFixed(4)}, ${Number(v.lng).toFixed(4)}`
                            : "—"}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => setEditingVillage(v)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-emerald-50 hover:text-emerald-800"
                          >
                            <Pencil className="h-3 w-3" />
                            <span>Edit</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {editingVillage && (
        <EditVillageModal
          village={editingVillage}
          onClose={() => setEditingVillage(null)}
          onSaved={(updated) => {
            setEditingVillage(null);
            onVillageUpdated?.(updated);
          }}
        />
      )}
    </div>
  );
}
