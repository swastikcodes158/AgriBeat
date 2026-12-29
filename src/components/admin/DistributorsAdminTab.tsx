"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  AlertCircle,
  Building2,
  Check,
  CheckCircle2,
  Loader2,
  Pencil,
  Plus,
  Search,
  ToggleLeft,
  ToggleRight,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import {
  createAdminDistributor,
  fetchAdminDistributors,
  updateAdminDistributor,
} from "@/lib/salesOrdersApi";
import { normalizeAccessStatus } from "@/lib/routing";
import { StagedModal } from "@/components/ui/StagedModal";
import { SyncProgressBar, TableSkeleton } from "@/components/ui/Skeleton";
import type { Distributor, Employee } from "@/types/database";

interface DistributorsAdminTabProps {
  employees: Employee[];
}

export function DistributorsAdminTab({ employees }: DistributorsAdminTabProps) {
  const [distributors, setDistributors] = useState<Distributor[]>([]);
  const [tablesAvailable, setTablesAvailable] = useState(true);
  const [tableMsg, setTableMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [retryAction, setRetryAction] = useState<(() => void) | null>(null);
  const [quickBusyId, setQuickBusyId] = useState<string | null>(null);

  // Inline Create New Distributor card state
  const [showCreateCard, setShowCreateCard] = useState(false);
  const [createName, setCreateName] = useState("");
  const [createCode, setCreateCode] = useState("");
  const [createMobile, setCreateMobile] = useState("");
  const [createTerritory, setCreateTerritory] = useState("");
  const [createStockPoint, setCreateStockPoint] = useState("");
  const [createStockContact, setCreateStockContact] = useState("");
  const [createEmpIds, setCreateEmpIds] = useState<string[]>([]);
  const [createEmpSearch, setCreateEmpSearch] = useState("");
  const [creating, setCreating] = useState(false);

  // Edit / Full Map modal state
  const [editing, setEditing] = useState<Distributor | null>(null);
  const [editName, setEditName] = useState("");
  const [editCode, setEditCode] = useState("");
  const [editMobile, setEditMobile] = useState("");
  const [editTerritory, setEditTerritory] = useState("");
  const [editStockPoint, setEditStockPoint] = useState("");
  const [editStockContact, setEditStockContact] = useState("");
  const [editActive, setEditActive] = useState(true);
  const [editEmpIds, setEditEmpIds] = useState<string[]>([]);
  const [editEmpSearch, setEditEmpSearch] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const empMap = useMemo(
    () => new Map(employees.map((e) => [e.id, e])),
    [employees]
  );

  // Strictly active employees for inline assignment selectors
  const activeEmployees = useMemo(
    () =>
      employees
        .filter((e) => normalizeAccessStatus(e.access_status) === "active")
        .sort((a, b) => a.name.localeCompare(b.name)),
    [employees]
  );

  const filteredCreateEmployees = useMemo(() => {
    const q = createEmpSearch.trim().toLowerCase();
    if (!q) return activeEmployees;
    return activeEmployees.filter(
      (e) =>
        e.name.toLowerCase().includes(q) ||
        e.designation.toLowerCase().includes(q) ||
        (e.mobile ?? "").includes(q)
    );
  }, [activeEmployees, createEmpSearch]);

  const filteredEditEmployees = useMemo(() => {
    const q = editEmpSearch.trim().toLowerCase();
    if (!q) return activeEmployees;
    return activeEmployees.filter(
      (e) =>
        e.name.toLowerCase().includes(q) ||
        e.designation.toLowerCase().includes(q) ||
        (e.mobile ?? "").includes(q)
    );
  }, [activeEmployees, editEmpSearch]);

  const loadDistributors = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchAdminDistributors();
      setDistributors(res.distributors);
      setTablesAvailable(res.tablesAvailable);
      setTableMsg(res.message ?? null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load distributors."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadDistributors();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadDistributors]);

  function resetCreateForm() {
    setCreateName("");
    setCreateCode("");
    setCreateMobile("");
    setCreateTerritory("");
    setCreateStockPoint("");
    setCreateStockContact("");
    setCreateEmpIds([]);
    setCreateEmpSearch("");
  }

  function toggleCreateEmp(empId: string) {
    setCreateEmpIds((prev) =>
      prev.includes(empId) ? prev.filter((id) => id !== empId) : [...prev, empId]
    );
  }

  async function handleCreateSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (createName.trim().length < 2) {
      setError("Distributor name is required (at least 2 characters).");
      return;
    }

    setCreating(true);
    try {
      await createAdminDistributor({
        name: createName.trim(),
        distributor_code: createCode.trim() || undefined,
        mobile: createMobile.trim() || undefined,
        territory_name: createTerritory.trim() || undefined,
        default_stock_point_name: createStockPoint.trim() || undefined,
        default_stock_point_contact: createStockContact.trim() || undefined,
        is_active: true,
        assigned_employee_ids: createEmpIds,
      });
      const assignedNote =
        createEmpIds.length > 0
          ? ` and assigned to ${createEmpIds.length} employee(s)`
          : "";
      setNotice(`Created distributor "${createName.trim()}"${assignedNote}.`);
      resetCreateForm();
      setShowCreateCard(false);
      await loadDistributors();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to create distributor."
      );
    } finally {
      setCreating(false);
    }
  }

  function openEdit(d: Distributor) {
    setEditing(d);
    setEditName(d.name);
    setEditCode(d.distributor_code ?? "");
    setEditMobile(d.mobile ?? "");
    setEditTerritory(d.territory_name ?? "");
    setEditStockPoint(d.default_stock_point_name ?? "");
    setEditStockContact(d.default_stock_point_contact ?? "");
    setEditActive(Boolean(d.is_active));
    setEditEmpIds(d.assigned_employee_ids ?? []);
    setEditEmpSearch("");
    setError(null);
  }

  function toggleEditEmp(empId: string) {
    setEditEmpIds((prev) =>
      prev.includes(empId) ? prev.filter((id) => id !== empId) : [...prev, empId]
    );
  }

  async function handleSaveEdit(e: FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setError(null);
    setNotice(null);

    if (editName.trim().length < 2) {
      setError("Distributor name is required.");
      return;
    }

    setSavingEdit(true);
    try {
      await updateAdminDistributor(editing.id, {
        name: editName.trim(),
        distributor_code: editCode.trim() || undefined,
        mobile: editMobile.trim() || undefined,
        territory_name: editTerritory.trim() || undefined,
        default_stock_point_name: editStockPoint.trim() || undefined,
        default_stock_point_contact: editStockContact.trim() || undefined,
        is_active: editActive,
        assigned_employee_ids: editEmpIds,
      });
      setNotice(`Updated distributor "${editName.trim()}" and employee mappings.`);
      setEditing(null);
      await loadDistributors();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to save distributor."
      );
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleQuickAddEmployee(d: Distributor, empId: string) {
    if (!empId) return;
    const current = d.assigned_employee_ids ?? [];
    if (current.includes(empId)) return;
    const next = [...current, empId];
    const prevList = distributors;
    const savedScrollY = typeof window !== "undefined" ? window.scrollY : 0;
    setError(null);
    setNotice(null);
    setRetryAction(null);
    setQuickBusyId(d.id);
    // Optimistic UI update
    setDistributors((prev) =>
      prev.map((row) =>
        row.id === d.id ? { ...row, assigned_employee_ids: next } : row
      )
    );
    try {
      await updateAdminDistributor(d.id, { assigned_employee_ids: next });
      const empName = empMap.get(empId)?.name ?? "Employee";
      setNotice(`Assigned ${empName} to ${d.name}.`);
    } catch (err) {
      setDistributors(prevList);
      window.requestAnimationFrame(() => window.scrollTo({ top: savedScrollY }));
      setError(
        err instanceof Error ? err.message : "Failed to assign employee."
      );
      setRetryAction(() => () => void handleQuickAddEmployee(d, empId));
    } finally {
      setQuickBusyId(null);
    }
  }

  async function handleQuickRemoveEmployee(d: Distributor, empId: string) {
    const current = d.assigned_employee_ids ?? [];
    const next = current.filter((id) => id !== empId);
    const prevList = distributors;
    const savedScrollY = typeof window !== "undefined" ? window.scrollY : 0;
    setError(null);
    setNotice(null);
    setRetryAction(null);
    setQuickBusyId(d.id);
    // Optimistic UI update
    setDistributors((prev) =>
      prev.map((row) =>
        row.id === d.id ? { ...row, assigned_employee_ids: next } : row
      )
    );
    try {
      await updateAdminDistributor(d.id, { assigned_employee_ids: next });
      const empName = empMap.get(empId)?.name ?? "Employee";
      setNotice(`Removed ${empName} from ${d.name}.`);
    } catch (err) {
      setDistributors(prevList);
      window.requestAnimationFrame(() => window.scrollTo({ top: savedScrollY }));
      setError(
        err instanceof Error ? err.message : "Failed to remove employee mapping."
      );
      setRetryAction(() => () => void handleQuickRemoveEmployee(d, empId));
    } finally {
      setQuickBusyId(null);
    }
  }

  async function handleToggleActive(d: Distributor) {
    const prevList = distributors;
    const nextActive = !d.is_active;
    setError(null);
    setDistributors((prev) =>
      prev.map((row) =>
        row.id === d.id ? { ...row, is_active: nextActive } : row
      )
    );
    try {
      await updateAdminDistributor(d.id, { is_active: nextActive });
      setNotice(`${d.name} marked ${nextActive ? "Active" : "Inactive"}.`);
    } catch (err) {
      setDistributors(prevList);
      setError(
        err instanceof Error ? err.message : "Failed to toggle distributor status."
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
              "Run supabase/distributors_and_assignments.sql in Supabase SQL Editor to enable Distributor Management."}
          </span>
        </div>
      )}

      {error && !editing && (
        <div className="flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-800">
          <span className="min-w-0 break-words">{error}</span>
          <button
            type="button"
            onClick={() => {
              if (retryAction) retryAction();
              else void loadDistributors();
            }}
            className="min-h-[36px] shrink-0 rounded-lg border border-red-300 bg-white px-3 py-1 text-[11px] font-bold text-red-800 hover:bg-red-100"
          >
            Retry
          </button>
        </div>
      )}
      {notice && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-900">
          <CheckCircle2 className="h-4 w-4 text-emerald-700" />
          <span>{notice}</span>
        </div>
      )}

      {/* Prominent Header + Create New Distributor CTA */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/85 bg-white px-4 py-3.5 shadow-xs">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 text-emerald-800">
            <Building2 className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-slate-900">
              Distributor Management &amp; Employee Mapping
            </h3>
            <p className="text-[11px] text-slate-500">
              {distributors.length} distributor(s) • Create distributors and
              assign employees instantly.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setError(null);
            setShowCreateCard((prev) => !prev);
          }}
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-extrabold text-white shadow-sm ring-1 ring-emerald-800/20 transition hover:bg-emerald-800"
        >
          {showCreateCard ? (
            <>
              <X className="h-4 w-4" />
              <span>Close Form</span>
            </>
          ) : (
            <>
              <Plus className="h-4 w-4" />
              <span>Create New Distributor</span>
            </>
          )}
        </button>
      </section>

      {/* Inline Create New Distributor Card with Assign to Employee Selector */}
      {showCreateCard && (
        <form
          onSubmit={handleCreateSubmit}
          className="space-y-4 rounded-2xl border-2 border-emerald-200 bg-white p-5 shadow-sm"
        >
          <div className="flex items-center justify-between border-b border-emerald-100 pb-3">
            <div className="flex items-center gap-2 text-emerald-950">
              <UserPlus className="h-4 w-4 text-emerald-700" />
              <h4 className="text-sm font-extrabold">
                Create New Distributor &amp; Assign to Employee
              </h4>
            </div>
            <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800 ring-1 ring-emerald-200">
              {createEmpIds.length} Employee(s) Selected
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Left: Distributor Details */}
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Distributor Name *
                </label>
                <input
                  type="text"
                  required
                  value={createName}
                  onChange={(e) => setCreateName(e.target.value)}
                  placeholder="e.g. Shakti Agro Traders"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-medium text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Distributor Code
                </label>
                <input
                  type="text"
                  value={createCode}
                  onChange={(e) => setCreateCode(e.target.value)}
                  placeholder="e.g. DIST-001"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 outline-none focus:border-emerald-600"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Mobile
                </label>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  value={createMobile}
                  onChange={(e) =>
                    setCreateMobile(e.target.value.replace(/\D/g, "").slice(0, 10))
                  }
                  placeholder="9XXXXXXXXX"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 outline-none focus:border-emerald-600"
                />
              </div>
              <div className="col-span-2">
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Territory Name
                </label>
                <input
                  type="text"
                  value={createTerritory}
                  onChange={(e) => setCreateTerritory(e.target.value)}
                  placeholder="e.g. North Cluster"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 outline-none focus:border-emerald-600"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Default Stock Point Name
                </label>
                <input
                  type="text"
                  value={createStockPoint}
                  onChange={(e) => setCreateStockPoint(e.target.value)}
                  placeholder="e.g. Central Depot"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 outline-none focus:border-emerald-600"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Stock Point Contact
                </label>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  value={createStockContact}
                  onChange={(e) =>
                    setCreateStockContact(
                      e.target.value.replace(/\D/g, "").slice(0, 10)
                    )
                  }
                  placeholder="9XXXXXXXXX"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 outline-none focus:border-emerald-600"
                />
              </div>
            </div>

            {/* Right: Inline Assign to Employee Selector */}
            <div className="flex flex-col space-y-2 rounded-2xl border border-slate-200 bg-slate-50/75 p-3">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-800">
                  Assign to Employee (Active Staff)
                </label>
                {createEmpIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setCreateEmpIds([])}
                    className="text-[10px] font-bold text-rose-700 hover:underline"
                  >
                    Clear ({createEmpIds.length})
                  </button>
                )}
              </div>
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={createEmpSearch}
                  onChange={(e) => setCreateEmpSearch(e.target.value)}
                  placeholder="Search active employee name or role..."
                  className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-2.5 text-xs outline-none focus:border-emerald-600"
                />
              </div>
              <div className="max-h-48 flex-1 space-y-1 overflow-y-auto pr-1">
                {filteredCreateEmployees.length === 0 ? (
                  <p className="py-4 text-center text-[11px] text-slate-500">
                    No active employees match your search.
                  </p>
                ) : (
                  filteredCreateEmployees.map((emp) => {
                    const checked = createEmpIds.includes(emp.id);
                    return (
                      <button
                        key={emp.id}
                        type="button"
                        onClick={() => toggleCreateEmp(emp.id)}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition ${
                          checked
                            ? "border-emerald-600 bg-emerald-50 font-bold text-emerald-950"
                            : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"
                        }`}
                      >
                        <span className="truncate">
                          {emp.name}{" "}
                          <span className="text-[10px] text-slate-500">
                            ({emp.designation})
                          </span>
                        </span>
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
                  })
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-3">
            <button
              type="button"
              disabled={creating}
              onClick={() => {
                resetCreateForm();
                setShowCreateCard(false);
              }}
              className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating || !tablesAvailable}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-5 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-emerald-800 disabled:opacity-60"
            >
              {creating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Plus className="h-3.5 w-3.5" />
              )}
              <span>
                {creating
                  ? "Creating & Assigning..."
                  : createEmpIds.length > 0
                    ? `Create & Assign (${createEmpIds.length})`
                    : "Create Distributor"}
              </span>
            </button>
          </div>
        </form>
      )}

      <SyncProgressBar active={loading} label="Syncing distributors..." />

      {/* Existing Distributors Table with Quick Add/Remove Assignment Controls */}
      <section className="overflow-hidden rounded-2xl border border-slate-200/85 bg-white shadow-sm">
        {loading && distributors.length === 0 ? (
          <TableSkeleton rows={5} cols={6} />
        ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[940px] text-left text-xs">
            <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Distributor</th>
                <th className="px-3 py-3">Territory</th>
                <th className="px-3 py-3">Default Stock Point</th>
                <th className="px-3 py-3">Mapped Employees (Quick Add / Remove)</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    Loading distributors...
                  </td>
                </tr>
              ) : distributors.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    No distributors added yet. Click &ldquo;Create New
                    Distributor&rdquo; above to add one and assign employees.
                  </td>
                </tr>
              ) : (
                distributors.map((d) => {
                  const mapped = d.assigned_employee_ids ?? [];
                  const mappedSet = new Set(mapped);
                  const unmappedActive = activeEmployees.filter(
                    (emp) => !mappedSet.has(emp.id)
                  );
                  const rowBusy = quickBusyId === d.id;

                  return (
                    <tr key={d.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <p className="font-bold text-slate-900">{d.name}</p>
                        <p className="font-mono text-[11px] text-slate-500">
                          {[d.distributor_code, d.mobile]
                            .filter(Boolean)
                            .join(" • ") || "—"}
                        </p>
                      </td>
                      <td className="px-3 py-3 text-slate-700">
                        {d.territory_name || "—"}
                      </td>
                      <td className="px-3 py-3 text-slate-700">
                        <p className="font-semibold">
                          {d.default_stock_point_name || "—"}
                        </p>
                        {d.default_stock_point_contact && (
                          <p className="font-mono text-[10px] text-slate-500">
                            {d.default_stock_point_contact}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {mapped.length === 0 && (
                            <span className="text-[11px] font-medium text-amber-700">
                              Unassigned
                            </span>
                          )}
                          {mapped.map((empId) => (
                            <span
                              key={empId}
                              className="inline-flex items-center gap-1 rounded-full bg-emerald-50 py-0.5 pl-2 pr-1 text-[10px] font-bold text-emerald-800 ring-1 ring-emerald-200"
                            >
                              <Users className="h-2.5 w-2.5 shrink-0" />
                              <span className="max-w-[120px] truncate">
                                {empMap.get(empId)?.name ?? "Employee"}
                              </span>
                              <button
                                type="button"
                                disabled={rowBusy}
                                onClick={() =>
                                  void handleQuickRemoveEmployee(d, empId)
                                }
                                title={`Remove ${empMap.get(empId)?.name ?? "employee"}`}
                                aria-label={`Remove ${empMap.get(empId)?.name ?? "employee"}`}
                                className="rounded-full p-0.5 text-emerald-700 hover:bg-emerald-200 hover:text-emerald-950 disabled:opacity-40"
                              >
                                <X className="h-2.5 w-2.5" />
                              </button>
                            </span>
                          ))}

                          {unmappedActive.length > 0 && (
                            <select
                              aria-label={`Quick assign employee to ${d.name}`}
                              disabled={rowBusy}
                              value=""
                              onChange={(e) =>
                                void handleQuickAddEmployee(d, e.target.value)
                              }
                              className="max-w-[140px] rounded-full border border-dashed border-emerald-400 bg-white px-2 py-0.5 text-[10px] font-bold text-emerald-800 outline-none hover:bg-emerald-50 disabled:opacity-50"
                            >
                              <option value="">+ Assign...</option>
                              {unmappedActive.map((emp) => (
                                <option key={emp.id} value={emp.id}>
                                  {emp.name} ({emp.designation})
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                            d.is_active
                              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                              : "border-slate-200 bg-slate-100 text-slate-600"
                          }`}
                        >
                          {d.is_active ? "Active" : "Inactive"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEdit(d)}
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100"
                          >
                            <Pencil className="h-3 w-3" />
                            <span>Edit &amp; Map</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleToggleActive(d)}
                            title={d.is_active ? "Deactivate" : "Activate"}
                            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50"
                          >
                            {d.is_active ? (
                              <ToggleRight className="h-4 w-4 text-emerald-700" />
                            ) : (
                              <ToggleLeft className="h-4 w-4 text-slate-400" />
                            )}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        )}
      </section>

      {/* Edit Distributor Modal */}
      <StagedModal
        open={Boolean(editing)}
        onClose={() => {
          if (!savingEdit) setEditing(null);
        }}
        ariaLabel="Edit Distributor"
        maxWidthClass="max-w-xl"
      >
        {editing && (
          <>
            <div className="flex items-center justify-between bg-gradient-to-r from-emerald-950 to-emerald-800 px-5 py-3.5 text-white">
              <h3 className="text-sm font-extrabold">
                Edit Distributor — {editing.name}
              </h3>
              <button
                type="button"
                disabled={savingEdit}
                onClick={() => setEditing(null)}
                className="rounded-lg p-1 text-white/80 hover:bg-white/15 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={handleSaveEdit}
              className="flex-1 space-y-4 overflow-y-auto p-5"
            >
              {error && (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-800">
                  {error}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2">
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Distributor Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-medium text-slate-900 outline-none focus:border-emerald-600"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Distributor Code
                  </label>
                  <input
                    type="text"
                    value={editCode}
                    onChange={(e) => setEditCode(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 outline-none focus:border-emerald-600"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Mobile
                  </label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    value={editMobile}
                    onChange={(e) =>
                      setEditMobile(e.target.value.replace(/\D/g, "").slice(0, 10))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 outline-none focus:border-emerald-600"
                  />
                </div>
                <div className="col-span-2">
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Territory Name
                  </label>
                  <input
                    type="text"
                    value={editTerritory}
                    onChange={(e) => setEditTerritory(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 outline-none focus:border-emerald-600"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Default Stock Point Name
                  </label>
                  <input
                    type="text"
                    value={editStockPoint}
                    onChange={(e) => setEditStockPoint(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 outline-none focus:border-emerald-600"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Stock Point Contact
                  </label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    value={editStockContact}
                    onChange={(e) =>
                      setEditStockContact(
                        e.target.value.replace(/\D/g, "").slice(0, 10)
                      )
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 outline-none focus:border-emerald-600"
                  />
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-slate-700">
                <input
                  type="checkbox"
                  checked={editActive}
                  onChange={(e) => setEditActive(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-emerald-700"
                />
                <span>Active Distributor (visible in assigned field dropdowns)</span>
              </label>

              {/* Employee Mapping Checklist */}
              <div className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-3">
                <span className="text-xs font-bold text-slate-800">
                  Mapped Active Employees ({editEmpIds.length} selected)
                </span>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={editEmpSearch}
                    onChange={(e) => setEditEmpSearch(e.target.value)}
                    placeholder="Search active employee name or role..."
                    className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-2.5 text-xs outline-none focus:border-emerald-600"
                  />
                </div>
                <div className="max-h-44 space-y-1 overflow-y-auto pr-1">
                  {filteredEditEmployees.map((emp) => {
                    const checked = editEmpIds.includes(emp.id);
                    return (
                      <button
                        key={emp.id}
                        type="button"
                        onClick={() => toggleEditEmp(emp.id)}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition ${
                          checked
                            ? "border-emerald-600 bg-emerald-50 font-bold text-emerald-950"
                            : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"
                        }`}
                      >
                        <span className="truncate">
                          {emp.name}{" "}
                          <span className="text-[10px] text-slate-500">
                            ({emp.designation})
                          </span>
                        </span>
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
              </div>

              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={savingEdit}
                  onClick={() => setEditing(null)}
                  className="flex-1 rounded-xl border border-slate-300 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-700 py-2.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
                >
                  {savingEdit && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>{savingEdit ? "Saving..." : "Save Distributor"}</span>
                </button>
              </div>
            </form>
          </>
        )}
      </StagedModal>
    </div>
  );
}
