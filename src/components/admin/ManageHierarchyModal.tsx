"use client";

import { useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowRightLeft,
  CheckCircle2,
  Loader2,
  MapPin,
  Save,
  UserCog,
  UserX,
  X,
} from "lucide-react";
import {
  reassignVillagesToEmployee,
  updateEmployeeHierarchy,
} from "@/lib/adminApi";
import { getValidManagersForEmployee } from "@/lib/adminAnalytics";
import {
  getEmployeePositionLabel,
  getPositionBadgeClasses,
} from "@/lib/hierarchyPermissions";
import { DESIGNATION_OPTIONS } from "@/lib/adminConstants";
import { normalizeAccessStatus } from "@/lib/routing";
import type { CompanyPosition, Employee, VillageBeat } from "@/types/database";

interface ManageHierarchyModalProps {
  employee: Employee;
  allEmployees: Employee[];
  villages: VillageBeat[];
  positions: CompanyPosition[];
  onClose: () => void;
  onSaved: (message: string) => void;
  onRequestTerminate?: (employee: Employee) => void;
}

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

  const [fullName, setFullName] = useState<string>(employee.name ?? "");
  const [managerId, setManagerId] = useState<string>(employee.manager_id ?? "");
  const [positionId, setPositionId] = useState<string>(
    employee.position_id ?? ""
  );
  const [designation, setDesignation] = useState<string>(employee.designation);
  const [territoryName, setTerritoryName] = useState<string>(
    employee.territory_name ?? ""
  );
  const [savingRole, setSavingRole] = useState(false);

  // Village reassignment state
  const assignedVillages = useMemo(
    () =>
      villages
        .filter((v) => v.assigned_emp_id === employee.id)
        .sort((a, b) => a.district.localeCompare(b.district) || a.village_name.localeCompare(b.village_name)),
    [employee.id, villages]
  );
  const [selectedVillageIds, setSelectedVillageIds] = useState<string[]>([]);
  const [transferTargetId, setTransferTargetId] = useState<string>("");
  const [transferring, setTransferring] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const validManagers = useMemo(
    () => getValidManagersForEmployee(employee, allEmployees, positionMap),
    [employee, allEmployees, positionMap]
  );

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

  async function handleSaveHierarchy() {
    setError(null);
    setSuccess(null);
    setSavingRole(true);
    try {
      await updateEmployeeHierarchy(employee.id, {
        name: fullName.trim() || employee.name,
        manager_id: managerId || null,
        designation: designation.trim() || employee.designation,
        position_id: positionId || null,
        territory_name: territoryName.trim() || null,
      });
      const msg = `Updated hierarchy & role for ${employee.name}.`;
      setSuccess(msg);
      onSaved(msg);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save changes.");
    } finally {
      setSavingRole(false);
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
        transferTargets.find((t) => t.id === transferTargetId)?.name ?? "employee";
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

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/45 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Manage ${employee.name}`}
        className="flex h-full w-full max-w-lg flex-col bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drawer Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-gradient-to-r from-emerald-950 to-emerald-800 px-5 py-4 text-white">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-emerald-200">
              <UserCog className="h-3.5 w-3.5" />
              <span>Manage Hierarchy &amp; Reporting</span>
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
        <div className="flex-1 space-y-6 overflow-y-auto p-5">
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

          {/* Section 1 & 2: Reporting Manager, Designation, Territory */}
          <section className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-700">
              1. Personal Name, Reporting Line, Role &amp; Territory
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
                <option value="">— No Manager (Top Level / Unassigned) —</option>
                {validManagers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({getEmployeePositionLabel(m, positionMap)}
                    {m.territory_name ? ` • ${m.territory_name}` : ""})
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[11px] text-slate-500">
                Self and direct/indirect subordinates are hidden to prevent circular loops.
              </p>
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
                    if (matched) {
                      setDesignation(matched.position_name);
                    }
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
                placeholder="e.g. MPSR Head, TBM, FA..."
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

            <div>
              <label
                htmlFor="mh-territory"
                className="mb-1 block text-xs font-semibold text-slate-700"
              >
                Territory Name (<code className="font-mono">territory_name</code>)
              </label>
              <input
                id="mh-territory"
                type="text"
                value={territoryName}
                onChange={(e) => setTerritoryName(e.target.value)}
                placeholder="e.g. Khargone-Barwani Cluster"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
              />
            </div>

            <button
              type="button"
              onClick={() => void handleSaveHierarchy()}
              disabled={savingRole}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-emerald-800 disabled:opacity-60"
            >
              {savingRole ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              <span>{savingRole ? "Saving..." : "Save Role & Reporting Line"}</span>
            </button>
          </section>

          {/* Section 3: Reassign Villages */}
          <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-700">
                <MapPin className="h-3.5 w-3.5 text-emerald-700" />
                <span>2. Reassign Villages ({assignedVillages.length})</span>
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
                          checked ? "bg-emerald-50 font-semibold text-emerald-950" : "hover:bg-white"
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleVillage(v.id)}
                            className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                          />
                          <span className="truncate">
                            <strong>{v.village_name}</strong>{" "}
                            <span className="text-slate-500">({v.district})</span>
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
                      disabled={transferring || selectedVillageIds.length === 0 || !transferTargetId}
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

          {/* Section 3: Terminate & Transfer Villages */}
          {onRequestTerminate &&
            ["active", "blocked"].includes(
              normalizeAccessStatus(employee.access_status)
            ) && (
              <section className="rounded-2xl border border-rose-200 bg-rose-50/70 p-4">
                <h3 className="text-xs font-bold uppercase tracking-wide text-rose-900">
                  3. Offboard Employee
                </h3>
                <p className="mt-1 text-[11px] text-rose-800">
                  Immediately revoke login access and transfer all assigned villages
                  to an active replacement while keeping past activities intact.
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
      </div>
    </div>
  );
}
