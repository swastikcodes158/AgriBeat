"use client";

import { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Filter,
  Globe2,
  Loader2,
  X,
} from "lucide-react";
import { StagedModal } from "@/components/ui/StagedModal";
import { TIMEOUT_EXPORT_MS, withTimeout } from "@/lib/fetchWithTimeout";
import type { DateFilter } from "@/lib/adminConstants";
import {
  exportCorporateExcelReport,
  type ExcelExportScope,
  type ExportCorporateExcelResult,
} from "@/lib/excelExport";

interface ExcelExportModalProps {
  companyId: string;
  companyCode: string;
  regionName: string;
  selectedDistrict: string;
  dateFilter: DateFilter;
  scopedEmployeeIds?: Set<string> | null;
  onClose: () => void;
}

export function ExcelExportModal({
  companyId,
  companyCode,
  regionName,
  selectedDistrict,
  dateFilter,
  scopedEmployeeIds = null,
  onClose,
}: ExcelExportModalProps) {
  const [scope, setScope] = useState<ExcelExportScope>("all");
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<ExportCorporateExcelResult | null>(null);

  const filterSummary = `District: ${
    selectedDistrict === "ALL" ? "All Districts" : selectedDistrict
  } • Date: ${
    dateFilter.preset === "custom"
      ? `${dateFilter.from || "Start"} to ${dateFilter.to || "Today"}`
      : dateFilter.preset === "all"
        ? "All Time"
        : dateFilter.preset.toUpperCase()
  }`;

  async function handleExport() {
    setError(null);
    setDone(null);
    setExporting(true);
    try {
      const checkRes = await fetch("/api/audit/export", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          format: "xlsx",
          scope,
          entity_type: "regional_workbook",
        }),
      });
      if (!checkRes.ok) {
        const errData = (await checkRes.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(
          errData?.error || "Bulk Excel export is not permitted for your role."
        );
      }

      const result = await withTimeout(
        exportCorporateExcelReport({
          companyId,
          companyCode,
          regionName,
          scope,
          selectedDistrict,
          dateFilter,
          scopedEmployeeIds,
        }),
        TIMEOUT_EXPORT_MS,
        "Excel export"
      );
      setDone(result);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to generate Excel report."
      );
    } finally {
      setExporting(false);
    }
  }

  return (
    <StagedModal
      open
      onClose={onClose}
      ariaLabel="Export Excel Report"
      maxWidthClass="max-w-md"
    >
        <div className="flex items-start justify-between gap-3 bg-gradient-to-r from-emerald-900 to-emerald-700 px-5 py-4 text-white">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/25">
              <FileSpreadsheet className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold leading-tight">
                Export Excel
              </h2>
              <p className="mt-0.5 text-xs text-emerald-100">
                5-tab workbook with fresh Supabase data
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1 text-white/80 hover:bg-white/15 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {/* Scope Options */}
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => {
                setScope("all");
                setDone(null);
              }}
              className={`flex w-full items-start gap-3 rounded-xl border p-3.5 text-left transition ${
                scope === "all"
                  ? "border-emerald-700 bg-emerald-50 ring-1 ring-emerald-700"
                  : "border-slate-200 bg-white hover:border-slate-300"
              }`}
            >
              <Globe2
                className={`mt-0.5 h-4 w-4 shrink-0 ${
                  scope === "all" ? "text-emerald-700" : "text-slate-400"
                }`}
              />
              <div>
                <p className="text-sm font-bold text-slate-900">
                  All Regional Data Till Date
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Exports all activities, farmers, retailers, and team records across
                  your region regardless of active filters.
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setScope("filtered");
                setDone(null);
              }}
              className={`flex w-full items-start gap-3 rounded-xl border p-3.5 text-left transition ${
                scope === "filtered"
                  ? "border-emerald-700 bg-emerald-50 ring-1 ring-emerald-700"
                  : "border-slate-200 bg-white hover:border-slate-300"
              }`}
            >
              <Filter
                className={`mt-0.5 h-4 w-4 shrink-0 ${
                  scope === "filtered" ? "text-emerald-700" : "text-slate-400"
                }`}
              />
              <div>
                <p className="text-sm font-bold text-slate-900">
                  Filtered View (Current District / Date Range)
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {filterSummary}
                </p>
              </div>
            </button>
          </div>

          {/* Tabs Included Info */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-[11px] text-slate-600">
            <p className="font-bold text-slate-800">5 Worksheets Included:</p>
            <p className="mt-1">
              Executive Summary • Field Activity Log • Farmers Master • Retailers
              Master • Team Performance
            </p>
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <span>{error}</span>
            </div>
          )}

          {done && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-950">
              <p className="inline-flex items-center gap-1.5 font-bold">
                <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                <span>Report downloaded!</span>
              </p>
              <p className="mt-1 font-mono text-[10px] text-emerald-800">
                {done.filename}
              </p>
              <p className="mt-1 text-[11px] text-emerald-900">
                {done.activitiesCount} activities • {done.farmersCount} farmers •{" "}
                {done.retailersCount} retailers • {done.employeesCount} staff
              </p>
            </div>
          )}

          <div className="flex gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={exporting}
              className="flex-1 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 transition hover:bg-slate-50"
            >
              {done ? "Close" : "Cancel"}
            </button>
            <button
              type="button"
              onClick={() => void handleExport()}
              disabled={exporting}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-800 disabled:opacity-65"
            >
              {exporting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Fetching &amp; Building...</span>
                </>
              ) : (
                <>
                  <Download className="h-4 w-4" />
                  <span>Download .xlsx</span>
                </>
              )}
            </button>
          </div>
        </div>
    </StagedModal>
  );
}
