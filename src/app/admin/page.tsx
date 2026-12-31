"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  AlertOctagon,
  Award,
  BarChart3,
  Building2,
  CheckCircle2,
  ChevronDown,
  Database,
  FileSpreadsheet,
  Gauge,
  GitBranch,
  Info,
  KeyRound,
  ListChecks,
  LogOut,
  Monitor,
  Package,
  Pencil,
  Power,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  ShoppingCart,
  Smartphone,
  UserCircle2,
  Users,
  X,
} from "lucide-react";
import { AuthGuard } from "@/components/AuthGuard";
import { ConsentOnboardingModal } from "@/components/ConsentOnboardingModal";
import { EditNameModal } from "@/components/EditNameModal";
import { PasswordModal } from "@/components/PasswordModal";
import { RealNamePromptBanner } from "@/components/RealNamePromptBanner";
import { OriginMenu } from "@/components/ui/OriginMenu";
import { PageTransition } from "@/components/ui/PageTransition";
import { SyncProgressBar } from "@/components/ui/Skeleton";
import { useScrollPreservation } from "@/hooks/useScrollPreservation";
import { shouldPromptForRealName } from "@/lib/profileName";
import { AdminFilterBar } from "@/components/admin/AdminFilterBar";
import { AnalyticsOverviewTab } from "@/components/admin/AnalyticsOverviewTab";
import { AuditLogsAdminTab } from "@/components/admin/AuditLogsAdminTab";
import { CreatePositionModal } from "@/components/admin/CreatePositionModal";
import { DirectoryExportTab } from "@/components/admin/DirectoryExportTab";
import { DistributorsAdminTab } from "@/components/admin/DistributorsAdminTab";
import { EmployeeAccessTab } from "@/components/admin/EmployeeAccessTab";
import { EmployeePerformanceTab } from "@/components/admin/EmployeePerformanceTab";
import { ExcelExportModal } from "@/components/admin/ExcelExportModal";
import { FormBuilderTab } from "@/components/admin/FormBuilderTab";
import { ManageHierarchyModal } from "@/components/admin/ManageHierarchyModal";
import { PresaPosaAttendeesTab } from "@/components/admin/PresaPosaAttendeesTab";
import { ProductComplaintsAdminTab } from "@/components/admin/ProductComplaintsAdminTab";
import { ProductsAdminTab } from "@/components/admin/ProductsAdminTab";
import { SalesOrdersAdminTab } from "@/components/admin/SalesOrdersAdminTab";
import { SalesTargetsAdminTab } from "@/components/admin/SalesTargetsAdminTab";
import { TeamHierarchyTab } from "@/components/admin/TeamHierarchyTab";
import { TerminateEmployeeModal } from "@/components/admin/TerminateEmployeeModal";
import { TravelLogsAdminTab } from "@/components/admin/TravelLogsAdminTab";
import { fetchAdminDataset, type AdminDataset } from "@/lib/adminApi";
import {
  computeAdminAnalytics,
  getDownlineEmployeeIds,
} from "@/lib/adminAnalytics";
import { REGIONAL_DISTRICTS, type DateFilter } from "@/lib/adminConstants";
import { canUserEditHierarchy } from "@/lib/hierarchyPermissions";
import { normalizeFarmerRow, normalizeRetailerRow } from "@/lib/rowNormalizers";
import type { Company, Employee } from "@/types/database";

type AdminTab =
  | "analytics"
  | "sales_orders"
  | "distributors"
  | "products"
  | "complaints"
  | "travel_logs"
  | "presa_posa_attendees"
  | "employee_performance"
  | "directory"
  | "access"
  | "hierarchy"
  | "form_builder"
  | "sales_targets"
  | "audit_logs";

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
  const router = useRouter();
  const [localEmployee, setLocalEmployee] = useState<Employee>(employee);
  const [showEditNameModal, setShowEditNameModal] = useState(false);
  const [namePromptDismissed, setNamePromptDismissed] = useState(false);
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
  const [showCreatePositionModal, setShowCreatePositionModal] = useState(false);
  const [showExcelModal, setShowExcelModal] = useState(false);
  const [bannerNotice, setBannerNotice] = useState<string | null>(null);
  const [salesTargetsEnabled, setSalesTargetsEnabled] = useState(false);

  useEffect(() => {
    fetch("/api/admin/feature-flags", {
      method: "GET",
      cache: "no-store",
      credentials: "same-origin",
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { enable_sales_targets?: boolean } | null) => {
        setSalesTargetsEnabled(d?.enable_sales_targets === true);
      })
      .catch(() => {});
  }, []);

  // Authoritative permissions from server dataset (with safe client fallback before load).
  // Grants full tab & editor access to Business Head, Regional Business Head,
  // Zonal Head, and any custom position with can_edit_hierarchy === true.
  const currentPositionObj =
    dataset?.permissions?.currentPositionId && dataset?.positions
      ? dataset.positions.find(
          (p) => p.id === dataset.permissions.currentPositionId
        ) ?? null
      : null;
  const canEditHierarchy =
    Boolean(dataset?.permissions?.canEditHierarchy) ||
    canUserEditHierarchy(employee.designation, currentPositionObj);
  const isCompanyRootAdmin = dataset?.permissions
    ? dataset.permissions.isCompanyRootAdmin
    : false;
  const currentPositionLabel =
    dataset?.permissions?.currentPositionName || employee.designation;

  // Guard: Team Hierarchy, Distributors, Products & Audit Logs are strictly Admin-only (canEditHierarchy);
  // Form Builder is available to every user with Admin Dashboard access.
  const safeActiveTab: AdminTab =
    (!canEditHierarchy &&
      (activeTab === "hierarchy" ||
        activeTab === "distributors" ||
        activeTab === "products" ||
        activeTab === "sales_targets" ||
        activeTab === "audit_logs")) ||
    (!salesTargetsEnabled && activeTab === "sales_targets")
      ? "analytics"
      : activeTab;

  const { saveNow: saveAdminScroll } = useScrollPreservation(
    `admin:${safeActiveTab}`,
    !loading
  );

  // Sliding pill measurement for /admin primary single-row nav tabs + "More" trigger
  const tabsRowRef = useRef<HTMLDivElement | null>(null);
  const tabBtnRefs = useRef<
    Partial<Record<AdminTab | "more", HTMLButtonElement | null>>
  >({});
  const moreTabIds = useMemo<AdminTab[]>(
    () => [
      "employee_performance",
      "presa_posa_attendees",
      "complaints",
      "travel_logs",
      "directory",
      "access",
      ...(canEditHierarchy ? (["hierarchy"] as AdminTab[]) : []),
      "form_builder",
      ...(canEditHierarchy && salesTargetsEnabled
        ? (["sales_targets"] as AdminTab[])
        : []),
      ...(canEditHierarchy ? (["audit_logs"] as AdminTab[]) : []),
    ],
    [canEditHierarchy, salesTargetsEnabled]
  );
  const isMoreActive = moreTabIds.includes(safeActiveTab);
  const pillTargetKey: AdminTab | "more" = isMoreActive ? "more" : safeActiveTab;

  const [pillRect, setPillRect] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);

  useEffect(() => {
    const updatePill = () => {
      const btn = tabBtnRefs.current[pillTargetKey];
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
  }, [pillTargetKey, canEditHierarchy]);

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
            : "Failed to load regional dashboard data."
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

  // Strict recursive downline scoping matching get_downline_employee_ids(company_id, currentUser.id).
  // Full company-wide view ONLY for root/super-admin accounts not bound to a subtree.
  const downlineEmpIds = useMemo(() => {
    const all = dataset?.employees ?? [];
    return getDownlineEmployeeIds(employee.id, all);
  }, [dataset?.employees, employee.id]);

  const scopedEmployees = useMemo(() => {
    const all = dataset?.employees ?? [];
    if (isCompanyRootAdmin) return all;
    return all.filter((e) => downlineEmpIds.has(e.id));
  }, [dataset?.employees, downlineEmpIds, isCompanyRootAdmin]);

  const scopedVillages = useMemo(() => {
    const all = dataset?.villages ?? [];
    if (isCompanyRootAdmin) return all;
    return all.filter(
      (v) => v.assigned_emp_id && downlineEmpIds.has(v.assigned_emp_id)
    );
  }, [dataset?.villages, downlineEmpIds, isCompanyRootAdmin]);

  const scopedActivities = useMemo(() => {
    const all = dataset?.activities ?? [];
    if (isCompanyRootAdmin) return all;
    return all.filter((act) => downlineEmpIds.has(act.emp_id));
  }, [dataset?.activities, downlineEmpIds, isCompanyRootAdmin]);

  // Normalize rows immediately so alternate column names never hide imported records
  const scopedFarmers = useMemo(
    () => (dataset?.farmers ?? []).map(normalizeFarmerRow),
    [dataset?.farmers]
  );
  const scopedRetailers = useMemo(
    () => (dataset?.retailers ?? []).map(normalizeRetailerRow),
    [dataset?.retailers]
  );

  // District options derived strictly from scoped downline villages
  const districtOptions = useMemo(() => {
    const seen = new Set<string>(REGIONAL_DISTRICTS);
    for (const v of scopedVillages) {
      const dist = v.district?.trim();
      if (dist) seen.add(dist);
    }
    return Array.from(seen).sort((a, b) => a.localeCompare(b));
  }, [scopedVillages]);

  const analytics = useMemo(
    () =>
      computeAdminAnalytics({
        scopedEmployees,
        villages: scopedVillages,
        farmers: scopedFarmers,
        retailers: scopedRetailers,
        activities: scopedActivities,
        selectedDistrict,
        dateFilter,
      }),
    [
      dateFilter,
      scopedActivities,
      scopedEmployees,
      scopedFarmers,
      scopedRetailers,
      scopedVillages,
      selectedDistrict,
    ]
  );

  function handleHierarchySaved(message: string) {
    setBannerNotice(message);
    void loadData(true);
  }

  return (
    <>
      {/* Mobile / Narrow Viewport Lock Screen (< 1024px) */}
      <div className="agri-grid-bg flex min-h-screen flex-col items-center justify-center p-6 lg:hidden">
        <div className="w-full max-w-sm rounded-3xl border border-emerald-200/80 bg-white p-7 text-center shadow-xl shadow-emerald-950/10">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-800">
            <Monitor className="h-7 w-7" />
          </div>
          <h1 className="text-lg font-extrabold text-slate-900">
            Desktop / Laptop Only
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-slate-600">
            The <strong>AgriBeat Executive Console</strong> is restricted to
            desktop and laptop screens (<span className="font-semibold">min-width: 1024px</span>).
            Please sign in from a laptop or desktop browser to access analytics and management tools.
          </p>
          <div className="mt-6 space-y-2.5">
            <Link
              href="/field"
              className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-800"
            >
              <Smartphone className="h-4 w-4" />
              <span>Open Field App (/field)</span>
            </Link>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-bold text-red-700 transition hover:bg-red-100"
            >
              <LogOut className="h-4 w-4" />
              <span>Logout</span>
            </button>
          </div>
        </div>
      </div>

      {/* Desktop / Laptop Executive Console (>= 1024px) */}
      <div data-app-shell className="hidden min-h-screen bg-[#f4f7f5] pb-12 lg:block">
      {/* Single-Row Executive Header with Origin-Aware Menus */}
      <header className="sticky top-0 z-40 border-b border-emerald-950/15 bg-gradient-to-r from-emerald-950 via-emerald-900 to-emerald-800 text-white shadow-sm">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-4 py-2.5 sm:px-6">
          {/* Left: Compact Brand */}
          <div className="flex shrink-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/20">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div className="leading-tight">
              <h1 className="whitespace-nowrap text-sm font-extrabold">
                AgriBeat Executive
              </h1>
              <p className="max-w-[160px] truncate text-[10px] font-medium text-emerald-100/90">
                {typeof company.name === "string" && company.name.trim()
                  ? company.name.trim()
                  : "AgriBeat"}{" "}
                • {localEmployee.region_name}
              </p>
            </div>
          </div>

          {/* Center: Top 4 Primary Tabs + Origin-Aware "More" Menu */}
          <nav
            ref={tabsRowRef}
            aria-label="Executive console navigation"
            className="no-scrollbar relative flex min-w-0 shrink items-center gap-1 overflow-x-auto"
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
                id: "sales_orders" as AdminTab,
                label: "Sales Orders",
                icon: ShoppingCart,
              },
              ...(canEditHierarchy
                ? [
                    {
                      id: "distributors" as AdminTab,
                      label: "Distributors",
                      icon: Building2,
                    },
                    {
                      id: "products" as AdminTab,
                      label: "Products",
                      icon: Package,
                    },
                  ]
                : []),
            ].map((tab) => {
              const Icon = tab.icon;
              const active = safeActiveTab === tab.id;
              return (
                <button
                  key={tab.id}
                  ref={(el) => {
                    tabBtnRefs.current[tab.id] = el;
                  }}
                  type="button"
                  onClick={() => {
                    saveAdminScroll();
                    setActiveTab(tab.id);
                  }}
                  className={`relative z-10 inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-bold transition-colors duration-200 ${
                    active
                      ? "text-white"
                      : "text-emerald-100/80 hover:text-white"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{tab.label}</span>
                </button>
              );
            })}

            {/* Origin-Aware "More" Menu */}
            <OriginMenu
              align="left"
              menuWidthClass="w-60"
              ariaLabel="More admin views"
              onTriggerNode={(el) => {
                tabBtnRefs.current.more = el;
              }}
              triggerClassName={`relative z-10 inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-bold transition-colors duration-200 ${
                isMoreActive
                  ? "text-white"
                  : "text-emerald-100/80 hover:text-white"
              }`}
              triggerContent={
                <>
                  <span>
                    {safeActiveTab === "employee_performance"
                      ? "Employee Performance"
                      : safeActiveTab === "presa_posa_attendees"
                        ? "PRESA / POSA Attendees"
                        : safeActiveTab === "complaints"
                        ? "Product Complaints"
                        : safeActiveTab === "travel_logs"
                          ? "Team Travel Logs"
                          : safeActiveTab === "directory"
                            ? "Directory & Export"
                            : safeActiveTab === "access"
                              ? "Employee Access"
                              : safeActiveTab === "hierarchy"
                                ? "Team Hierarchy"
                                : safeActiveTab === "form_builder"
                                  ? "Form Builder"
                                  : safeActiveTab === "sales_targets"
                                    ? "Sales & Targets"
                                    : safeActiveTab === "audit_logs"
                                      ? "Audit Logs"
                                      : "More"}
                  </span>
                  <ChevronDown className="h-3.5 w-3.5" />
                </>
              }
              items={[
                {
                  id: "employee_performance",
                  label: "Employee Performance",
                  icon: <Award className="h-4 w-4 text-emerald-700" />,
                  active: safeActiveTab === "employee_performance",
                  onSelect: () => {
                    saveAdminScroll();
                    setActiveTab("employee_performance");
                  },
                },
                {
                  id: "presa_posa_attendees",
                  label: "PRESA / POSA Attendees",
                  icon: <Users className="h-4 w-4 text-amber-700" />,
                  active: safeActiveTab === "presa_posa_attendees",
                  onSelect: () => {
                    saveAdminScroll();
                    setActiveTab("presa_posa_attendees");
                  },
                },
                {
                  id: "complaints",
                  label: "Product Complaints",
                  icon: <AlertOctagon className="h-4 w-4 text-rose-700" />,
                  active: safeActiveTab === "complaints",
                  onSelect: () => {
                    saveAdminScroll();
                    setActiveTab("complaints");
                  },
                },
                {
                  id: "travel_logs",
                  label: "Team Travel Logs",
                  icon: <Gauge className="h-4 w-4 text-emerald-700" />,
                  active: safeActiveTab === "travel_logs",
                  onSelect: () => {
                    saveAdminScroll();
                    setActiveTab("travel_logs");
                  },
                },
                {
                  id: "directory",
                  label: "Directory & Export",
                  icon: <Database className="h-4 w-4 text-emerald-700" />,
                  active: safeActiveTab === "directory",
                  onSelect: () => {
                    saveAdminScroll();
                    setActiveTab("directory");
                  },
                },
                {
                  id: "access",
                  label: "Employee Access",
                  icon: <Users className="h-4 w-4 text-emerald-700" />,
                  active: safeActiveTab === "access",
                  onSelect: () => {
                    saveAdminScroll();
                    setActiveTab("access");
                  },
                },
                ...(canEditHierarchy
                  ? [
                      {
                        id: "hierarchy",
                        label: "Team Hierarchy",
                        icon: <GitBranch className="h-4 w-4 text-emerald-700" />,
                        active: safeActiveTab === "hierarchy",
                        onSelect: () => {
                          saveAdminScroll();
                          setActiveTab("hierarchy");
                        },
                      },
                    ]
                  : []),
                {
                  id: "form_builder",
                  label: "Form Builder",
                  icon: <ListChecks className="h-4 w-4 text-emerald-700" />,
                  active: safeActiveTab === "form_builder",
                  onSelect: () => {
                    saveAdminScroll();
                    setActiveTab("form_builder");
                  },
                },
                ...(canEditHierarchy && salesTargetsEnabled
                  ? [
                      {
                        id: "sales_targets",
                        label: "Sales & Targets",
                        icon: <Award className="h-4 w-4 text-emerald-700" />,
                        active: safeActiveTab === "sales_targets",
                        onSelect: () => {
                          saveAdminScroll();
                          setActiveTab("sales_targets");
                        },
                      },
                    ]
                  : []),
                ...(canEditHierarchy
                  ? [
                      {
                        id: "audit_logs",
                        label: "Audit Logs",
                        icon: <ShieldAlert className="h-4 w-4 text-slate-700" />,
                        active: safeActiveTab === "audit_logs",
                        onSelect: () => {
                          saveAdminScroll();
                          setActiveTab("audit_logs");
                        },
                      },
                    ]
                  : []),
              ]}
            />
          </nav>

          {/* Right: Primary Excel CTA + Origin-Aware "Account" Popover */}
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setShowExcelModal(true)}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-emerald-400 px-3.5 py-2 text-xs font-extrabold text-emerald-950 shadow-sm ring-1 ring-emerald-200 transition hover:bg-emerald-300"
            >
              <FileSpreadsheet className="h-4 w-4 shrink-0" />
              <span>Export Excel</span>
            </button>

            <OriginMenu
              align="right"
              menuWidthClass="w-64"
              ariaLabel="Account actions"
              onNavigate={(href) => {
                saveAdminScroll();
                router.push(href);
              }}
              triggerClassName="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-white/15 px-3 py-2 text-xs font-bold text-white ring-1 ring-white/20 transition hover:bg-white/25"
              triggerContent={
                <>
                  <UserCircle2 className="h-4 w-4 shrink-0" />
                  <span className="max-w-[110px] truncate">{localEmployee.name}</span>
                  <ChevronDown className="h-3.5 w-3.5" />
                </>
              }
              header={
                <div className="border-b border-slate-100 px-3 py-2.5">
                  <p className="truncate text-xs font-extrabold text-slate-900">
                    {localEmployee.name}
                  </p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-1 text-[10px] text-slate-500">
                    <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-bold text-emerald-800">
                      {currentPositionLabel}
                    </span>
                    <span>
                      {isCompanyRootAdmin ? "Company-Wide" : "Downline Scope"}
                    </span>
                  </p>
                </div>
              }
              items={[
                ...(!isCompanyRootAdmin
                  ? [
                      {
                        id: "field-app",
                        label: "Open Field App",
                        icon: <Smartphone className="h-4 w-4 text-emerald-700" />,
                        href: "/field",
                      },
                    ]
                  : []),
                {
                  id: "edit-name",
                  label: "Edit My Name",
                  icon: <Pencil className="h-4 w-4 text-slate-500" />,
                  onSelect: () => setShowEditNameModal(true),
                },
                {
                  id: "password",
                  label: "Change Password",
                  icon: <KeyRound className="h-4 w-4 text-slate-500" />,
                  onSelect: () => setShowSelfPasswordModal(true),
                },
                ...(canEditHierarchy && !salesTargetsEnabled
                  ? [
                      {
                        id: "enable-sales-targets",
                        label: "Enable Sales & Targets",
                        icon: <Power className="h-4 w-4 text-emerald-700" />,
                        onSelect: () => {
                          void fetch("/api/admin/feature-flags", {
                            method: "POST",
                            credentials: "same-origin",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ enable_sales_targets: true }),
                          })
                            .then((r) => {
                              if (r.ok) {
                                setSalesTargetsEnabled(true);
                                setActiveTab("sales_targets");
                                setBannerNotice("Sales & Targets module enabled.");
                              }
                            })
                            .catch(() => {});
                        },
                      },
                    ]
                  : []),
                {
                  id: "expiry-check",
                  label: "Expiry Check",
                  icon: <RefreshCw className="h-4 w-4 text-slate-500" />,
                  onSelect: onRecheck,
                },
                {
                  id: "logout",
                  label: "Logout",
                  icon: <LogOut className="h-4 w-4" />,
                  danger: true,
                  dividerBefore: true,
                  onSelect: onLogout,
                },
              ]}
            />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-4 px-4 pt-5 sm:px-6">
        <SyncProgressBar
          active={loading || refreshing}
          label="Syncing dashboard..."
        />
        {!namePromptDismissed &&
          shouldPromptForRealName(localEmployee, currentPositionLabel) && (
            <RealNamePromptBanner
              currentName={localEmployee.name}
              positionLabel={currentPositionLabel}
              onEditName={() => setShowEditNameModal(true)}
              onDismiss={() => setNamePromptDismissed(true)}
            />
          )}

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

        <PageTransition transitionKey={safeActiveTab} className="space-y-4">
        {safeActiveTab === "analytics" ? (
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
        ) : safeActiveTab === "sales_orders" ? (
          <SalesOrdersAdminTab
            companyName={
              typeof company.name === "string" && company.name.trim()
                ? company.name.trim()
                : "AgriBeat"
            }
          />
        ) : safeActiveTab === "distributors" && canEditHierarchy ? (
          <DistributorsAdminTab employees={scopedEmployees} />
        ) : safeActiveTab === "products" && canEditHierarchy ? (
          <ProductsAdminTab />
        ) : safeActiveTab === "employee_performance" ? (
          <EmployeePerformanceTab
            employees={scopedEmployees}
            allEmployees={dataset?.employees ?? []}
            villages={scopedVillages}
            activities={scopedActivities}
            loading={loading}
          />
        ) : safeActiveTab === "presa_posa_attendees" ? (
          <PresaPosaAttendeesTab
            activities={scopedActivities}
            villages={scopedVillages}
            loading={loading}
          />
        ) : safeActiveTab === "complaints" ? (
          <ProductComplaintsAdminTab
            canReview={canEditHierarchy || isCompanyRootAdmin}
          />
        ) : safeActiveTab === "travel_logs" ? (
          <TravelLogsAdminTab />
        ) : safeActiveTab === "directory" ? (
          <DirectoryExportTab
            farmers={scopedFarmers}
            retailers={scopedRetailers}
            villages={scopedVillages}
            loading={loading}
            showFarmers={canEditHierarchy || isCompanyRootAdmin}
            onOpenExcelExport={() => setShowExcelModal(true)}
            onVillageUpdated={(updated) => {
              setBannerNotice(`Updated village "${updated.village_name}".`);
              void loadData(true);
            }}
          />
        ) : safeActiveTab === "access" ? (
          <EmployeeAccessTab
            employees={scopedEmployees}
            villages={scopedVillages}
            positions={dataset?.positions ?? []}
            canEdit={canEditHierarchy}
            currentEmpId={employee.id}
            loading={loading}
            onStatusChanged={handleHierarchySaved}
            onSelectManage={(emp) => {
              setBannerNotice(null);
              setManagingEmployee(emp);
            }}
            onOpenCreatePosition={() => {
              setBannerNotice(null);
              setShowCreatePositionModal(true);
            }}
            onRequestTerminate={(emp) => {
              setBannerNotice(null);
              setTerminatingEmployee(emp);
            }}
            onRequestResetPassword={(emp) => {
              setBannerNotice(null);
              setResetPasswordEmployee(emp);
            }}
          />
        ) : safeActiveTab === "hierarchy" && canEditHierarchy ? (
          <TeamHierarchyTab
            scopedEmployees={scopedEmployees}
            allEmployees={dataset?.employees ?? []}
            villages={scopedVillages}
            activities={scopedActivities}
            positions={dataset?.positions ?? []}
            canEditHierarchy={canEditHierarchy}
            loading={loading}
            onSelectManage={(emp) => {
              setBannerNotice(null);
              setManagingEmployee(emp);
            }}
            onOpenCreatePosition={() => {
              setBannerNotice(null);
              setShowCreatePositionModal(true);
            }}
            onReparented={handleHierarchySaved}
          />
        ) : safeActiveTab === "form_builder" ? (
          <FormBuilderTab
            companyId={company.id}
            initialFields={dataset?.formFields}
            initialHasSegmentColumn={dataset?.hasFormSegmentColumn ?? true}
          />
        ) : safeActiveTab === "sales_targets" &&
          canEditHierarchy &&
          salesTargetsEnabled ? (
          <SalesTargetsAdminTab
            onModuleDisabled={() => {
              setSalesTargetsEnabled(false);
              setActiveTab("analytics");
              setBannerNotice("Sales & Targets module disabled.");
            }}
          />
        ) : safeActiveTab === "audit_logs" && canEditHierarchy ? (
          <AuditLogsAdminTab />
        ) : null}
        </PageTransition>
      </main>

      {managingEmployee && dataset && canEditHierarchy && (
        <ManageHierarchyModal
          employee={managingEmployee}
          allEmployees={dataset.employees}
          villages={dataset.villages}
          positions={dataset.positions ?? []}
          onClose={() => setManagingEmployee(null)}
          onSaved={handleHierarchySaved}
          onRequestTerminate={(emp) => {
            setManagingEmployee(null);
            setTerminatingEmployee(emp);
          }}
        />
      )}

      {showCreatePositionModal && dataset && canEditHierarchy && (
        <CreatePositionModal
          positions={dataset.positions ?? []}
          tableAvailable={dataset.positionsTableAvailable ?? false}
          onClose={() => setShowCreatePositionModal(false)}
          onChanged={handleHierarchySaved}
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

      {showEditNameModal && (
        <EditNameModal
          employee={localEmployee}
          company={company}
          positionLabel={currentPositionLabel}
          onClose={() => setShowEditNameModal(false)}
          onSaved={(updated) => {
            setLocalEmployee(updated);
            setShowEditNameModal(false);
            setNamePromptDismissed(true);
            setBannerNotice(`Profile name updated to "${updated.name}".`);
            void loadData(true);
          }}
        />
      )}

      {showSelfPasswordModal && (
        <PasswordModal
          mode="self_change"
          employee={localEmployee}
          actorId={localEmployee.id}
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
          scopedEmployeeIds={isCompanyRootAdmin ? null : downlineEmpIds}
          onClose={() => setShowExcelModal(false)}
        />
      )}

      <ConsentOnboardingModal
        open={localEmployee.consent_accepted_at === null}
        onAccepted={(acceptedAt, version) => {
          setLocalEmployee((prev) => ({
            ...prev,
            consent_accepted_at: acceptedAt,
            consent_version: version,
          }));
        }}
      />
      </div>
    </>
  );
}

export default function AdminPage() {
  return (
    <AuthGuard requireAdmin>
      {(ctx) => <AdminDashboardContent {...ctx} />}
    </AuthGuard>
  );
}
