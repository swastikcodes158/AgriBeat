"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  BarChart3,
  CheckCircle2,
  Database,
  FileSpreadsheet,
  GitBranch,
  Info,
  KeyRound,
  ListChecks,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Users,
  X,
} from "lucide-react";
import { AuthGuard } from "@/components/AuthGuard";
import { PasswordModal } from "@/components/PasswordModal";
import { AdminFilterBar } from "@/components/admin/AdminFilterBar";
import { AnalyticsOverviewTab } from "@/components/admin/AnalyticsOverviewTab";
import { DirectoryExportTab } from "@/components/admin/DirectoryExportTab";
import { EmployeeAccessTab } from "@/components/admin/EmployeeAccessTab";
import { ExcelExportModal } from "@/components/admin/ExcelExportModal";
import { FormBuilderTab } from "@/components/admin/FormBuilderTab";
import { ManageHierarchyModal } from "@/components/admin/ManageHierarchyModal";
import { TeamHierarchyTab } from "@/components/admin/TeamHierarchyTab";
import { TerminateEmployeeModal } from "@/components/admin/TerminateEmployeeModal";
import { fetchAdminDataset, type AdminDataset } from "@/lib/adminApi";
import { computeAdminAnalytics, getDownlineIds } from "@/lib/adminAnalytics";
import { MPSR_DISTRICTS, type DateFilter } from "@/lib/adminConstants";
import { isZonalHeadDesignation } from "@/lib/routing";
import type { Company, Employee } from "@/types/database";

type AdminTab = "analytics" | "directory" | "access" | "hierarchy" | "form_builder";

function AdminDashboardContent({
  employee,
  company,
  rpcWarning,
  onLogout,
  onRecheck,
}: {
  employee: Employee;
  company: Company;
  rpcWarning?: string;
  onLogout: () => void;
  onRecheck: () => void;
}) {
  const isZonalHead = isZonalHeadDesignation(employee.designation);

  const [activeTab, setActiveTab] = useState<AdminTab>("analytics");
  const [dateFilter, setDateFilter] = useState<DateFilter>({
    preset: "all",
    from: "",
    to: "",
  });
  const [selectedDistrict, setSelectedDistrict] = useState<string>("ALL");

  const [dataset, setDataset] = useState<AdminDataset | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [managingEmployee, setManagingEmployee] = useState<Employee | null>(null);
  const [terminatingEmployee, setTerminatingEmployee] =
    useState<Employee | null>(null);
  const [resetPasswordEmployee, setResetPasswordEmployee] =
    useState<Employee | null>(null);
  const [showSelfPasswordModal, setShowSelfPasswordModal] = useState(false);
  const [showExcelModal, setShowExcelModal] = useState(false);
  const [bannerNotice, setBannerNotice] = useState<string | null>(null);

  // Sliding pill measurement for /admin top nav tabs
  const tabsRowRef = useRef<HTMLDivElement | null>(null);
  const tabBtnRefs = useRef<Partial<Record<AdminTab, HTMLButtonElement | null>>>({});
  const [pillRect, setPillRect] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);

  useEffect(() => {
    const updatePill = () => {
      const btn = tabBtnRefs.current[activeTab];
      const container = tabsRowRef.current;
      if (!btn || !container) return;
      setPillRect({
        left: btn.offsetLeft,
        top: btn.offsetTop,
        width: btn.offsetWidth,
        height: btn.offsetHeight,
      });
    };
    const timer = window.setTimeout(updatePill, 0);
    window.addEventListener("resize", updatePill);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("resize", updatePill);
    };
  }, [activeTab, isZonalHead]);

  const loadData = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setLoadError(null);
      try {
        const result = await fetchAdminDataset(company.id);
        setDataset(result);
        // Keep open modal synced with fresh employee data
        setManagingEmployee((prev) =>
          prev
            ? (result.employees.find((e) => e.id === prev.id) ?? null)
            : null
        );
      } catch (err) {
        setLoadError(
          err instanceof Error
            ? err.message
            : "Failed to load MPSR dashboard data."
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [company.id]
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadData(false);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadData]);

  // Downline scoping: ZONAL_HEAD sees all MPSR; TBM / SO_SA sees self + downline
  const scopedEmployees = useMemo(() => {
    const all = dataset?.employees ?? [];
    if (isZonalHead) return all;
    const downlineIds = getDownlineIds(employee.id, all);
    return all.filter((e) => downlineIds.has(e.id));
  }, [dataset?.employees, employee.id, isZonalHead]);

  // District options: canonical 11 MPSR districts + any extras present in DB
  const districtOptions = useMemo(() => {
    const seen = new Set<string>(MPSR_DISTRICTS);
    for (const v of dataset?.villages ?? []) {
      const dist = v.district?.trim();
      if (dist) seen.add(dist);
    }
    return Array.from(seen).sort((a, b) => a.localeCompare(b));
  }, [dataset?.villages]);

  const analytics = useMemo(
    () =>
      computeAdminAnalytics({
        scopedEmployees,
        villages: dataset?.villages ?? [],
        farmers: dataset?.farmers ?? [],
        retailers: dataset?.retailers ?? [],
        activities: dataset?.activities ?? [],
        selectedDistrict,
        dateFilter,
      }),
    [
      dataset?.activities,
      dataset?.farmers,
      dataset?.retailers,
      dataset?.villages,
      dateFilter,
      scopedEmployees,
      selectedDistrict,
    ]
  );

  function handleHierarchySaved(message: string) {
    setBannerNotice(message);
    void loadData(true);
  }

  return (
    <div className="min-h-screen bg-[#f4f7f5] pb-12">
      {/* Executive Header */}
      <header className="sticky top-0 z-30 border-b border-emerald-950/15 bg-gradient-to-r from-emerald-950 via-emerald-900 to-emerald-800 text-white shadow-sm">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/20">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-base font-bold leading-tight sm:text-lg">
                  AgriBeat Executive Console
                </h1>
                <span className="rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-extrabold uppercase text-emerald-950">
                  {isZonalHead ? "MPSR Full Admin" : "Downline Scope"}
                </span>
              </div>
              <p className="text-[11px] text-emerald-100">
                {employee.name} ({employee.designation}) • {company.code} ({employee.region_name})
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowExcelModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-2 text-xs font-extrabold text-emerald-950 shadow-sm ring-1 ring-emerald-300 transition hover:bg-emerald-400"
            >
              <FileSpreadsheet className="h-4 w-4" />
              <span>Export Corporate Excel (.xlsx)</span>
            </button>
            {!isZonalHead && (
              <Link
                href="/field"
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white ring-1 ring-white/20 transition hover:bg-emerald-500"
              >
                <Smartphone className="h-3.5 w-3.5" />
                <span>Field App</span>
              </Link>
            )}
            <button
              type="button"
              onClick={() => setShowSelfPasswordModal(true)}
              title="Change Password"
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-2 text-xs font-semibold text-white ring-1 ring-white/15 transition hover:bg-white/20"
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Password</span>
            </button>
            <button
              type="button"
              onClick={onRecheck}
              title="Re-run expire_temporary_employees() RPC"
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-2 text-xs font-semibold text-white ring-1 ring-white/15 transition hover:bg-white/20"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Expiry Check</span>
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-3 py-2 text-xs font-semibold text-white ring-1 ring-white/20 transition hover:bg-white/25"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Logout</span>
            </button>
          </div>
        </div>

        {/* Navigation Tabs with Tap Pill Glide (no right-edge clipping, single floating pill) */}
        <div
          ref={tabsRowRef}
          className="no-scrollbar relative mx-auto flex max-w-7xl items-center gap-1.5 overflow-x-auto px-4 py-2.5 sm:px-6 md:flex-wrap"
        >
          {pillRect && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute left-0 top-0 rounded-xl bg-white/15 ring-1 ring-white/25 transition-all duration-[250ms] ease-out will-change-transform"
              style={{
                width: `${pillRect.width}px`,
                height: `${pillRect.height}px`,
                transform: `translate3d(${pillRect.left}px, ${pillRect.top}px, 0)`,
              }}
            />
          )}
          {[
            {
              id: "analytics" as AdminTab,
              label: "Executive Analytics",
              icon: BarChart3,
            },
            {
              id: "directory" as AdminTab,
              label: "Directory & Export",
              icon: Database,
            },
            {
              id: "access" as AdminTab,
              label: "Employee Access",
              icon: Users,
            },
            {
              id: "hierarchy" as AdminTab,
              label: "Team Hierarchy",
              icon: GitBranch,
            },
            ...(isZonalHead
              ? [
                  {
                    id: "form_builder" as AdminTab,
                    label: "Form Builder",
                    icon: ListChecks,
                  },
                ]
              : []),
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  tabBtnRefs.current[tab.id] = el;
                }}
                type="button"
                onClick={(e) => {
                  setActiveTab(tab.id);
                  e.currentTarget.scrollIntoView({
                    behavior: "smooth",
                    inline: "nearest",
                    block: "nearest",
                  });
                }}
                className={`relative z-10 inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-bold transition-colors duration-200 sm:text-sm ${
                  active
                    ? "text-white"
                    : "text-emerald-100/80 hover:text-white"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-4 px-4 pt-5 sm:px-6">
        {rpcWarning && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <span>{rpcWarning}</span>
          </div>
        )}

        {bannerNotice && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900">
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-700" />
              {bannerNotice}
            </span>
            <button
              type="button"
              onClick={() => setBannerNotice(null)}
              aria-label="Dismiss message"
              className="rounded-lg p-1 text-emerald-700 hover:bg-emerald-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {loadError && (
          <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs font-medium text-red-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <span>{loadError}</span>
          </div>
        )}

        {activeTab === "analytics" ? (
          <>
            <AdminFilterBar
              dateFilter={dateFilter}
              selectedDistrict={selectedDistrict}
              districts={districtOptions}
              refreshing={refreshing}
              onChangeDate={setDateFilter}
              onChangeDistrict={setSelectedDistrict}
              onRefresh={() => void loadData(true)}
            />
            <AnalyticsOverviewTab
              analytics={analytics}
              hasCreatedAtAudit={dataset?.hasCreatedAtAudit ?? true}
              loading={loading}
            />
          </>
        ) : activeTab === "directory" ? (
          <DirectoryExportTab
            farmers={dataset?.farmers ?? []}
            retailers={dataset?.retailers ?? []}
            villages={dataset?.villages ?? []}
            loading={loading}
            onOpenExcelExport={() => setShowExcelModal(true)}
          />
        ) : activeTab === "access" ? (
          <EmployeeAccessTab
            employees={scopedEmployees}
            villages={dataset?.villages ?? []}
            canEdit={isZonalHead}
            currentEmpId={employee.id}
            loading={loading}
            onStatusChanged={handleHierarchySaved}
            onRequestTerminate={(emp) => {
              setBannerNotice(null);
              setTerminatingEmployee(emp);
            }}
            onRequestResetPassword={(emp) => {
              setBannerNotice(null);
              setResetPasswordEmployee(emp);
            }}
          />
        ) : activeTab === "hierarchy" ? (
          <TeamHierarchyTab
            scopedEmployees={scopedEmployees}
            allEmployees={dataset?.employees ?? []}
            villages={dataset?.villages ?? []}
            canEditHierarchy={isZonalHead}
            loading={loading}
            onSelectManage={(emp) => {
              setBannerNotice(null);
              setManagingEmployee(emp);
            }}
          />
        ) : (
          <FormBuilderTab companyId={company.id} />
        )}
      </main>

      {managingEmployee && dataset && (
        <ManageHierarchyModal
          employee={managingEmployee}
          allEmployees={dataset.employees}
          villages={dataset.villages}
          onClose={() => setManagingEmployee(null)}
          onSaved={handleHierarchySaved}
          onRequestTerminate={(emp) => {
            setManagingEmployee(null);
            setTerminatingEmployee(emp);
          }}
        />
      )}

      {terminatingEmployee && dataset && (
        <TerminateEmployeeModal
          employee={terminatingEmployee}
          allEmployees={dataset.employees}
          villages={dataset.villages}
          onClose={() => setTerminatingEmployee(null)}
          onTerminated={(message) => {
            setTerminatingEmployee(null);
            handleHierarchySaved(message);
          }}
        />
      )}

      {resetPasswordEmployee && (
        <PasswordModal
          mode="admin_reset"
          employee={resetPasswordEmployee}
          actorId={employee.id}
          onClose={() => setResetPasswordEmployee(null)}
          onSuccess={(message) => setBannerNotice(message)}
        />
      )}

      {showSelfPasswordModal && (
        <PasswordModal
          mode="self_change"
          employee={employee}
          actorId={employee.id}
          onClose={() => setShowSelfPasswordModal(false)}
          onSuccess={(message) => setBannerNotice(message)}
        />
      )}

      {showExcelModal && (
        <ExcelExportModal
          companyId={company.id}
          companyCode={company.code}
          regionName={employee.region_name}
          selectedDistrict={selectedDistrict}
          dateFilter={dateFilter}
          scopedEmployeeIds={
            isZonalHead ? null : new Set(scopedEmployees.map((e) => e.id))
          }
          onClose={() => setShowExcelModal(false)}
        />
      )}
    </div>
  );
}

export default function AdminPage() {
  return (
    <AuthGuard requireAdmin>
      {(ctx) => <AdminDashboardContent {...ctx} />}
    </AuthGuard>
  );
}
