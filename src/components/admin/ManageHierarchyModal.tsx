"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  ArrowRightLeft,
  Building2,
  Check,
  CheckCircle2,
  Loader2,
  MapPin,
  Save,
  Search,
  UserCog,
  UserX,
  X,
} from "lucide-react";
import {
  fetchEmployeeDistributors,
  reassignVillagesToEmployee,
  setEmployeeDistributors,
  updateEmployeeAccessStatus,
  updateEmployeeHierarchy,
} from "@/lib/adminApi";
import { getValidManagersForEmployee } from "@/lib/adminAnalytics";
import { DESIGNATION_OPTIONS } from "@/lib/adminConstants";
import {
  getEmployeePositionLabel,
  getPositionBadgeClasses,
} from "@/lib/hierarchyPermissions";
import { normalizeAccessStatus } from "@/lib/routing";
import {
  formatDistrictVillageLabel,
  sortVillagesByDistrictAndName,
} from "@/lib/villageSort";
import { StagedModal } from "@/components/ui/StagedModal";
import type {
  CompanyPosition,
  Distributor,
  Employee,
  VillageBeat,
} from "@/types/database";

type ModalStep = 1 | 2 | 3;

interface ManageHierarchyModalProps {
  employee: Employee;
  allEmployees: Employee[];
  villages: VillageBeat[];
  positions: CompanyPosition[];
  onClose: () => void;
  onSaved: (message: string) => void;
  onRequestTerminate?: (employee: Employee) => void;
}

const ACCESS_STATUS_OPTIONS = [
  { value: "active", label: "Active" },
  { value: "pending", label: "Pending" },
  { value: "blocked", label: "Blocked" },
  { value: "rejected", label: "Rejected" },
  { value: "expired", label: "Expired" },
] as const;

type EditableStatus = (typeof ACCESS_STATUS_OPTIONS)[number]["value"];

export function ManageHierarchyModal({
  employee,
  allEmployees,
  villages,
  positions,
  onClose,
  onSaved,
  onRequestTerminate,
}: ManageHierarchyModalProps) {
  const positionMap = useMemo(
    () => new Map(positions.map((p) => [p.id, p])),
    [positions]
  );
  const sortedPositions = useMemo(
    () =>
      [...positions].sort(
        (a, b) =>
          a.rank_level - b.rank_level ||
          a.position_name.localeCompare(b.position_name)
      ),
    [positions]
  );

  // 3-step stepper state
  const [step, setStep] = useState<ModalStep>(1);

  // Step 1: Role / Position & Access Status
  const initialStatus = normalizeAccessStatus(employee.access_status);
  const [fullName, setFullName] = useState<string>(employee.name ?? "");
  const [positionId, setPositionId] = useState<string>(
    employee.position_id ?? ""
  );
  const [designation, setDesignation] = useState<string>(employee.designation);
  const [territoryName, setTerritoryName] = useState<string>(
    employee.territory_name ?? ""
  );
  const [accessStatus, setAccessStatus] = useState<EditableStatus>(
    ACCESS_STATUS_OPTIONS.some((o) => o.value === initialStatus)
      ? (initialStatus as EditableStatus)
      : "active"
  );

  // Step 2: Reporting Manager
  const [managerId, setManagerId] = useState<string>(employee.manager_id ?? "");

  // Step 3: Assign / Reassign Distributor
  const [distributors, setDistributors] = useState<Distributor[]>([]);
  const [selectedDistributorIds, setSelectedDistributorIds] = useState<string[]>([]);
  const [distSearch, setDistSearch] = useState("");
  const [distLoading, setDistLoading] = useState(true);
  const [distTablesAvailable, setDistTablesAvailable] = useState(true);
  const [distTableMsg, setDistTableMsg] = useState<string | null>(null);
  const [distLoadError, setDistLoadError] = useState<string | null>(null);

  const [savingAll, setSavingAll] = useState(false);

  // Village reassignment state (sorted alphabetically by District - Village)
  const assignedVillages = useMemo(
    () =>
      sortVillagesByDistrictAndName(
        villages.filter((v) => v.assigned_emp_id === employee.id)
      ),
    [employee.id, villages]
  );
  const [selectedVillageIds, setSelectedVillageIds] = useState<string[]>([]);
  const [transferTargetId, setTransferTargetId] = useState<string>("");
  const [transferring, setTransferring] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Fetch active distributors and currently mapped distributor IDs for Step 3
  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      if (!active) return;
      setDistLoading(true);
      setDistLoadError(null);
      fetchEmployeeDistributors(employee.id)
        .then((res) => {
          if (!active) return;
          setDistributors(res.distributors);
          setSelectedDistributorIds(res.assignedDistributorIds);
          setDistTablesAvailable(res.tablesAvailable);
          setDistTableMsg(res.message ?? null);
        })
        .catch((err) => {
          if (!active) return;
          setDistLoadError(
            err instanceof Error
              ? err.message
              : "Failed to load active distributors."
          );
        })
        .finally(() => {
          if (active) setDistLoading(false);
        });
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [employee.id]);

  const validManagers = useMemo(
    () => getValidManagersForEmployee(employee, allEmployees, positionMap),
    [employee, allEmployees, positionMap]
  );

  const filteredDistributors = useMemo(() => {
    const q = distSearch.trim().toLowerCase();
    if (!q) return distributors;
    return distributors.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        (d.distributor_code ?? "").toLowerCase().includes(q) ||
        (d.territory_name ?? "").toLowerCase().includes(q)
    );
  }, [distSearch, distributors]);

  const transferTargets = useMemo(
    () =>
      allEmployees
        .filter(
          (emp) =>
            emp.id !== employee.id &&
            normalizeAccessStatus(emp.access_status) === "active"
        )
        .sort((a, b) => a.name.localeCompare(b.name)),
    [allEmployees, employee.id]
  );

  const allSelected =
    assignedVillages.length > 0 &&
    selectedVillageIds.length === assignedVillages.length;

  function toggleDistributor(distId: string) {
    setSelectedDistributorIds((prev) =>
      prev.includes(distId)
        ? prev.filter((id) => id !== distId)
        : [...prev, distId]
    );
  }

  function toggleVillage(id: string) {
    setSelectedVillageIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  function toggleSelectAll() {
    if (allSelected) {
      setSelectedVillageIds([]);
    } else {
      setSelectedVillageIds(assignedVillages.map((v) => v.id));
    }
  }

  async function handleSaveAll() {
    setError(null);
    setSuccess(null);
    setSavingAll(true);
    try {
      // Persist Steps 1 & 2 on public.employees
      await updateEmployeeHierarchy(employee.id, {
        name: fullName.trim() || employee.name,
        manager_id: managerId || null,
        designation: designation.trim() || employee.designation,
        position_id: positionId || null,
        territory_name: territoryName.trim() || null,
      });

      // Persist access_status change only if modified (skip terminated lock-outs)
      const currentStatus = normalizeAccessStatus(employee.access_status);
      if (currentStatus !== "terminated" && accessStatus !== currentStatus) {
        await updateEmployeeAccessStatus(employee.id, accessStatus);
      }

      // Sync Step 3 in public.distributor_employee_assignments (RPC or fallback)
      let distSummary = "";
      if (distTablesAvailable && !distLoadError) {
        await setEmployeeDistributors(employee.id, selectedDistributorIds);
        distSummary = ` • ${selectedDistributorIds.length} distributor(s) mapped`;
      }

      const msg = `Updated role, manager${distSummary} for ${fullName.trim() || employee.name}.`;
      setSuccess(msg);
      onSaved(msg);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save changes.");
    } finally {
      setSavingAll(false);
    }
  }

  async function handleTransferVillages(transferAll = false) {
    setError(null);
    setSuccess(null);

    if (!transferTargetId) {
      setError("Please select an active team member to receive these villages.");
      return;
    }

    const ids = transferAll
      ? assignedVillages.map((v) => v.id)
      : selectedVillageIds;

    if (ids.length === 0) {
      setError("Select at least one village to transfer.");
      return;
    }

    setTransferring(true);
    try {
      const moved = await reassignVillagesToEmployee(ids, transferTargetId);
      const targetName =
        transferTargets.find((t) => t.id === transferTargetId)?.name ??
        "employee";
      setSelectedVillageIds([]);
      const msg = `Transferred ${moved} village(s) to ${targetName}.`;
      setSuccess(msg);
      onSaved(msg);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to transfer villages."
      );
    } finally {
      setTransferring(false);
    }
  }

  const steps: Array<{ id: ModalStep; label: string }> = [
    { id: 1, label: "Role & Status" },
    { id: 2, label: "Manager" },
    { id: 3, label: "Distributor" },
  ];

  return (
    <StagedModal
      open
      onClose={onClose}
      ariaLabel={`Manage ${employee.name}`}
      variant="drawer-right"
      maxWidthClass="max-w-lg"
    >
        {/* Drawer Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-gradient-to-r from-emerald-950 to-emerald-800 px-5 py-4 text-white">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-emerald-200">
              <UserCog className="h-3.5 w-3.5" />
              <span>Manage Role, Manager &amp; Distributor</span>
            </p>
            <h2 className="mt-1 truncate text-lg font-bold">{employee.name}</h2>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
              <span
                className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${getPositionBadgeClasses(
                  employee,
                  positionMap
                )}`}
              >
                {getEmployeePositionLabel(employee, positionMap)}
              </span>
              <span className="text-emerald-100">
                {employee.emp_code || "No Emp Code"} • {employee.mobile}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="rounded-lg p-1.5 text-white/80 transition hover:bg-white/15 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Drawer Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-900">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <span>{success}</span>
            </div>
          )}

          {/* 3-Step Stepper Card */}
          <section className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50/75 p-4">
            {/* Step Indicator Tabs */}
            <nav aria-label="Employee edit steps" className="grid grid-cols-3 gap-1.5">
              {steps.map((s) => {
                const active = step === s.id;
                const completed = step > s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setStep(s.id)}
                    className={`flex items-center justify-center gap-1.5 rounded-xl border px-2 py-2 text-[11px] font-bold transition ${
                      active
                        ? "border-emerald-700 bg-emerald-700 text-white shadow-xs"
                        : completed
                          ? "border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100"
                          : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                    }`}
                  >
                    <span
                      className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-extrabold ${
                        active
                          ? "bg-white/25 text-white"
                          : completed
                            ? "bg-emerald-700 text-white"
                            : "bg-slate-200 text-slate-600"
                      }`}
                    >
                      {completed ? <Check className="h-2.5 w-2.5" strokeWidth={3} /> : s.id}
                    </span>
                    <span className="truncate">{s.label}</span>
                  </button>
                );
              })}
            </nav>

            {/* Step 1: Role / Position & Access Status */}
            {step === 1 && (
              <div className="space-y-3.5 pt-1">
                <h3 className="text-xs font-extrabold uppercase tracking-wide text-slate-700">
                  Step 1 • Role / Position &amp; Access Status
                </h3>

                <div>
                  <label
                    htmlFor="mh-real-name"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Full Name (Real Personal Name)
                  </label>
                  <input
                    id="mh-real-name"
                    type="text"
                    maxLength={80}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Rajesh Sharma"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
                  />
                </div>

                {sortedPositions.length > 0 && (
                  <div>
                    <label
                      htmlFor="mh-position"
                      className="mb-1 block text-xs font-semibold text-slate-700"
                    >
                      Custom Position (<code className="font-mono">position_id</code>)
                    </label>
                    <select
                      id="mh-position"
                      value={positionId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setPositionId(nextId);
                        const matched = positionMap.get(nextId);
                        if (matched) setDesignation(matched.position_name);
                      }}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
                    >
                      <option value="">— Default / Legacy Designation —</option>
                      {sortedPositions.map((pos) => (
                        <option key={pos.id} value={pos.id}>
                          Rank {pos.rank_level} — {pos.position_name}
                          {pos.can_edit_hierarchy ? " (Hierarchy Editor)" : ""}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="mh-designation"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Designation / Role Label
                  </label>
                  <input
                    id="mh-designation"
                    list="mh-designation-presets"
                    type="text"
                    value={designation}
                    onChange={(e) => setDesignation(e.target.value)}
                    placeholder="e.g. Zonal Head, TBM, FA..."
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
                  />
                  <datalist id="mh-designation-presets">
                    {DESIGNATION_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                    {sortedPositions.map((pos) => (
                      <option key={pos.id} value={pos.position_name} />
                    ))}
                  </datalist>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="mh-territory"
                      className="mb-1 block text-xs font-semibold text-slate-700"
                    >
                      Territory Name
                    </label>
                    <input
                      id="mh-territory"
                      type="text"
                      value={territoryName}
                      onChange={(e) => setTerritoryName(e.target.value)}
                      placeholder="e.g. North Cluster"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs text-slate-900 outline-none focus:border-emerald-600"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="mh-access-status"
                      className="mb-1 block text-xs font-semibold text-slate-700"
                    >
                      Access Status
                    </label>
                    <select
                      id="mh-access-status"
                      disabled={normalizeAccessStatus(employee.access_status) === "terminated"}
                      value={accessStatus}
                      onChange={(e) =>
                        setAccessStatus(e.target.value as EditableStatus)
                      }
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold text-slate-900 outline-none focus:border-emerald-600 disabled:bg-slate-100 disabled:text-slate-500"
                    >
                      {ACCESS_STATUS_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            )}

            {/* Step 2: Reporting Manager */}
            {step === 2 && (
              <div className="space-y-3.5 pt-1">
                <h3 className="text-xs font-extrabold uppercase tracking-wide text-slate-700">
                  Step 2 • Reporting Manager
                </h3>

                <div>
                  <label
                    htmlFor="mh-manager"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Reporting Manager (<code className="font-mono">manager_id</code>)
                  </label>
                  <select
                    id="mh-manager"
                    value={managerId}
                    onChange={(e) => setManagerId(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
                  >
                    <option value="">
                      — No Manager (Top Level / Unassigned) —
                    </option>
                    {validManagers.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({getEmployeePositionLabel(m, positionMap)}
                        {m.territory_name ? ` • ${m.territory_name}` : ""})
                      </option>
                    ))}
                  </select>
                  <p className="mt-1.5 text-[11px] text-slate-500">
                    Self and direct/indirect subordinates are hidden to prevent
                    circular reporting loops.
                  </p>
                </div>
              </div>
            )}

            {/* Step 3: Assign / Reassign Distributor */}
            {step === 3 && (
              <div className="space-y-3 pt-1">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-slate-700">
                    <Building2 className="h-3.5 w-3.5 text-emerald-700" />
                    <span>Step 3 • Assign / Reassign Distributor</span>
                  </h3>
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-900">
                    {selectedDistributorIds.length} Selected
                  </span>
                </div>

                {!distTablesAvailable ? (
                  <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                    {distTableMsg ||
                      "Run supabase/distributors_and_assignments.sql in Supabase SQL Editor to enable distributor assignment."}
                  </p>
                ) : distLoadError ? (
                  <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                    {distLoadError}
                  </p>
                ) : distLoading ? (
                  <div className="space-y-2 py-2">
                    <div className="h-10 animate-pulse rounded-xl bg-slate-200/70" />
                    <div className="h-10 animate-pulse rounded-xl bg-slate-200/70" />
                  </div>
                ) : distributors.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-slate-300 bg-white p-4 text-center text-xs text-slate-500">
                    No active distributors configured yet. Create one in the{" "}
                    <strong>Distributors</strong> tab first.
                  </p>
                ) : (
                  <>
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                      <input
                        type="search"
                        value={distSearch}
                        onChange={(e) => setDistSearch(e.target.value)}
                        placeholder="Search distributor name, code, or territory..."
                        className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-8 pr-3 text-xs outline-none focus:border-emerald-600"
                      />
                    </div>
                    <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                      {filteredDistributors.map((d) => {
                        const checked = selectedDistributorIds.includes(d.id);
                        return (
                          <button
                            key={d.id}
                            type="button"
                            onClick={() => toggleDistributor(d.id)}
                            className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left text-xs transition ${
                              checked
                                ? "border-emerald-600 bg-emerald-50 text-emerald-950"
                                : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"
                            }`}
                          >
                            <div className="min-w-0">
                              <p className="truncate font-bold">{d.name}</p>
                              <p className="truncate text-[10px] text-slate-500">
                                {[d.distributor_code, d.territory_name]
                                  .filter(Boolean)
                                  .join(" • ") || "Active Distributor"}
                              </p>
                            </div>
                            <span
                              className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                                checked
                                  ? "border-emerald-700 bg-emerald-700 text-white"
                                  : "border-slate-300 bg-white text-transparent"
                              }`}
                            >
                              <Check className="h-3 w-3" strokeWidth={3} />
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Step Navigation + Save All */}
            <div className="flex items-center justify-between gap-2 border-t border-slate-200/80 pt-3">
              <div className="flex items-center gap-1.5">
                {step > 1 && (
                  <button
                    type="button"
                    onClick={() => setStep((step - 1) as ModalStep)}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    <span>Back</span>
                  </button>
                )}
                {step < 3 && (
                  <button
                    type="button"
                    onClick={() => setStep((step + 1) as ModalStep)}
                    className="inline-flex items-center gap-1 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-900 hover:bg-emerald-100"
                  >
                    <span>Next</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => void handleSaveAll()}
                disabled={savingAll}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-extrabold text-white shadow-xs transition hover:bg-emerald-800 disabled:opacity-60"
              >
                {savingAll ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                <span>{savingAll ? "Saving..." : "Save All Changes"}</span>
              </button>
            </div>
          </section>

          {/* Reassign Villages (sorted alphabetically by District - Village) */}
          <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-700">
                <MapPin className="h-3.5 w-3.5 text-emerald-700" />
                <span>Reassign Villages ({assignedVillages.length})</span>
              </h3>
              {assignedVillages.length > 0 && (
                <button
                  type="button"
                  onClick={toggleSelectAll}
                  className="text-[11px] font-bold text-emerald-700 hover:underline"
                >
                  {allSelected ? "Deselect All" : "Select All"}
                </button>
              )}
            </div>

            {assignedVillages.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-3 py-4 text-center text-xs text-slate-500">
                No villages currently assigned to {employee.name}.
              </p>
            ) : (
              <>
                <div className="max-h-52 space-y-1 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/50 p-2">
                  {assignedVillages.map((v) => {
                    const checked = selectedVillageIds.includes(v.id);
                    return (
                      <label
                        key={v.id}
                        className={`flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-xs transition ${
                          checked
                            ? "bg-emerald-50 font-semibold text-emerald-950"
                            : "hover:bg-white"
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleVillage(v.id)}
                            className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                          />
                          <span className="truncate font-semibold">
                            {formatDistrictVillageLabel(v)}
                          </span>
                        </div>
                      </label>
                    );
                  })}
                </div>

                <div className="space-y-2.5 pt-1">
                  <select
                    aria-label="Select target employee for village transfer"
                    value={transferTargetId}
                    onChange={(e) => setTransferTargetId(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
                  >
                    <option value="">Transfer to active team member...</option>
                    {transferTargets.map((target) => (
                      <option key={target.id} value={target.id}>
                        {target.name} ({target.designation})
                      </option>
                    ))}
                  </select>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => void handleTransferVillages(false)}
                      disabled={
                        transferring ||
                        selectedVillageIds.length === 0 ||
                        !transferTargetId
                      }
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-sky-700 px-3 py-2.5 text-xs font-bold text-white transition hover:bg-sky-800 disabled:opacity-50"
                    >
                      {transferring ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <ArrowRightLeft className="h-3.5 w-3.5" />
                      )}
                      <span>Move Selected ({selectedVillageIds.length})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleTransferVillages(true)}
                      disabled={transferring || !transferTargetId}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-sky-300 bg-sky-50 px-3 py-2.5 text-xs font-bold text-sky-900 transition hover:bg-sky-100 disabled:opacity-50"
                    >
                      <span>Move All ({assignedVillages.length})</span>
                    </button>
                  </div>
                </div>
              </>
            )}
          </section>

          {/* Offboard Employee */}
          {onRequestTerminate &&
            ["active", "blocked"].includes(
              normalizeAccessStatus(employee.access_status)
            ) && (
              <section className="rounded-2xl border border-rose-200 bg-rose-50/70 p-4">
                <h3 className="text-xs font-bold uppercase tracking-wide text-rose-900">
                  Offboard Employee
                </h3>
                <p className="mt-1 text-[11px] text-rose-800">
                  Immediately revoke login access and transfer all assigned
                  villages to an active replacement while keeping past activities
                  intact.
                </p>
                <button
                  type="button"
                  onClick={() => onRequestTerminate(employee)}
                  className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-rose-900 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-rose-950"
                >
                  <UserX className="h-4 w-4" />
                  <span>Terminate &amp; Transfer Villages</span>
                </button>
              </section>
            )}
        </div>
    </StagedModal>
  );
}
