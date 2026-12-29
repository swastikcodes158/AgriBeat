"use client";

import { useMemo, useState } from "react";
import {
  CheckCircle2,
  KeyRound,
  Layers,
  Loader2,
  Lock,
  MapPin,
  ShieldBan,
  Smartphone,
  Unlock,
  UserCog,
  UserX,
  Users,
  X,
  XCircle,
} from "lucide-react";
import {
  resetEmployeeDeviceLock,
  updateEmployeeAccessStatus,
} from "@/lib/adminApi";
import { getTempDaysLeft } from "@/lib/adminConstants";
import { isSingleDeviceLockEnabled } from "@/lib/deviceLock";
import {
  getEmployeePositionLabel,
  getPositionBadgeClasses,
} from "@/lib/hierarchyPermissions";
import {
  formatDate,
  formatEmploymentType,
  formatMobile,
  getStatusBadgeClasses,
  normalizeAccessStatus,
} from "@/lib/routing";
import { StagedModal } from "@/components/ui/StagedModal";
import type { CompanyPosition, Employee, VillageBeat } from "@/types/database";

type AccessFilter =
  | "all"
  | "active"
  | "pending"
  | "rejected"
  | "blocked"
  | "expired"
  | "terminated";

const ACCESS_FILTERS: Array<{ value: AccessFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "active", label: "Active" },
  { value: "pending", label: "Pending" },
  { value: "rejected", label: "Rejected" },
  { value: "blocked", label: "Blocked" },
  { value: "expired", label: "Expired" },
  { value: "terminated", label: "Terminated" },
];

interface EmployeeAccessTabProps {
  employees: Employee[];
  villages: VillageBeat[];
  positions: CompanyPosition[];
  canEdit: boolean;
  currentEmpId: string;
  loading: boolean;
  onStatusChanged: (message: string) => void;
  onSelectManage: (employee: Employee) => void;
  onOpenCreatePosition: () => void;
  onRequestTerminate: (employee: Employee) => void;
  onRequestResetPassword: (employee: Employee) => void;
}

export function EmployeeAccessTab({
  employees,
  villages,
  positions,
  canEdit,
  currentEmpId,
  loading,
  onStatusChanged,
  onSelectManage,
  onOpenCreatePosition,
  onRequestTerminate,
  onRequestResetPassword,
}: EmployeeAccessTabProps) {
  const deviceLockEnabled = isSingleDeviceLockEnabled();
  const positionMap = useMemo(
    () => new Map(positions.map((p) => [p.id, p])),
    [positions]
  );
  const [filter, setFilter] = useState<AccessFilter>("all");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rejectingEmployee, setRejectingEmployee] = useState<Employee | null>(
    null
  );
  const [rejectionReason, setRejectionReason] = useState("");
  const [rejectSaving, setRejectSaving] = useState(false);

  const villageCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const v of villages) {
      if (!v.assigned_emp_id) continue;
      map.set(v.assigned_emp_id, (map.get(v.assigned_emp_id) ?? 0) + 1);
    }
    return map;
  }, [villages]);

  const counts = useMemo(() => {
    const c: Record<AccessFilter, number> = {
      all: employees.length,
      active: 0,
      pending: 0,
      rejected: 0,
      blocked: 0,
      expired: 0,
      terminated: 0,
    };
    for (const emp of employees) {
      const s = normalizeAccessStatus(emp.access_status) as AccessFilter;
      if (s in c) c[s] += 1;
    }
    return c;
  }, [employees]);

  const filtered = useMemo(() => {
    if (filter === "all") return employees;
    return employees.filter(
      (e) => normalizeAccessStatus(e.access_status) === filter
    );
  }, [employees, filter]);

  async function handleQuickStatus(
    emp: Employee,
    nextStatus: "active" | "blocked"
  ) {
    setError(null);
    setBusyId(emp.id);
    try {
      await updateEmployeeAccessStatus(emp.id, nextStatus);
      onStatusChanged(
        `${emp.name} status updated to ${nextStatus.toUpperCase()}.`
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to update employee status."
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirmReject() {
    if (!rejectingEmployee) return;
    setError(null);
    setRejectSaving(true);
    try {
      await updateEmployeeAccessStatus(rejectingEmployee.id, "rejected", {
        rejectionReason: rejectionReason.trim() || undefined,
      });
      const rejectedName = rejectingEmployee.name;
      setRejectingEmployee(null);
      setRejectionReason("");
      onStatusChanged(`${rejectedName}'s access request has been rejected.`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to reject request."
      );
    } finally {
      setRejectSaving(false);
    }
  }

  async function handleResetDevice(emp: Employee) {
    const label = emp.active_device_info || "active device";
    const ok = window.confirm(
      `Reset device lock for ${emp.name}?\n\nCurrently locked on: ${label}\nThey will be logged out on that phone and allowed to sign in on a new device.`
    );
    if (!ok) return;

    setError(null);
    setBusyId(emp.id);
    try {
      await resetEmployeeDeviceLock(emp.id);
      onStatusChanged(`Device lock cleared for ${emp.name}.`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to reset device lock."
      );
    } finally {
      setBusyId(null);
    }
  }

  if (loading) {
    return (
      <div className="space-y-3">
        <div className="h-20 animate-pulse rounded-2xl bg-white" />
        <div className="h-48 animate-pulse rounded-2xl bg-white" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Filter Pills */}
      <section className="rounded-2xl border border-slate-200/85 bg-white p-4 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-emerald-700" />
            <h3 className="text-sm font-bold text-slate-900">
              Employee Access Control
            </h3>
          </div>
          {canEdit && (
            <button
              type="button"
              onClick={onOpenCreatePosition}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-800"
            >
              <Layers className="h-3.5 w-3.5" />
              <span>Create Position</span>
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {ACCESS_FILTERS.map((f) => {
            const active = filter === f.value;
            return (
              <button
                key={f.value}
                type="button"
                onClick={() => setFilter(f.value)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold transition ${
                  active
                    ? f.value === "terminated"
                      ? "border-rose-950 bg-rose-900 text-white"
                      : "border-emerald-700 bg-emerald-700 text-white"
                    : "border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300"
                }`}
              >
                <span>{f.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0 text-[10px] ${
                    active ? "bg-white/20 text-white" : "bg-white text-slate-600"
                  }`}
                >
                  {counts[f.value]}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-800">
          {error}
        </div>
      )}

      {/* Employee Access Table */}
      <section className="overflow-hidden rounded-2xl border border-slate-200/85 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[960px] text-left text-xs">
            <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Employee</th>
                <th className="px-3 py-3">Role</th>
                <th className="px-3 py-3">Type / Expiry</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3">Device Status</th>
                <th className="px-3 py-3 text-right">Villages</th>
                {canEdit && <th className="px-4 py-3 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={canEdit ? 7 : 6}
                    className="px-4 py-8 text-center text-xs text-slate-500"
                  >
                    No employees found with status &ldquo;{filter}&rdquo;.
                  </td>
                </tr>
              ) : (
                filtered.map((emp) => {
                  const status = normalizeAccessStatus(emp.access_status);
                  const isTemp = String(emp.employment_type ?? "")
                    .toLowerCase()
                    .includes("temp");
                  const daysLeft = isTemp
                    ? getTempDaysLeft(emp.access_expires_at)
                    : null;
                  const canTerminate =
                    canEdit &&
                    emp.id !== currentEmpId &&
                    (status === "active" || status === "blocked");
                  const busy = busyId === emp.id;

                  return (
                    <tr key={emp.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <p className="font-bold text-slate-900">{emp.name}</p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-[11px] text-slate-500">
                            {formatMobile(emp.mobile)}
                            {emp.emp_code ? ` • ${emp.emp_code}` : ""}
                          </span>
                          {emp.is_claimed === true ? (
                            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-1.5 py-0 text-[9px] font-bold text-emerald-800">
                              Verified Mobile
                            </span>
                          ) : emp.is_claimed === false ? (
                            <span className="rounded-full border border-amber-200 bg-amber-50 px-1.5 py-0 text-[9px] font-bold text-amber-800">
                              Unclaimed Mock
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${getPositionBadgeClasses(
                            emp,
                            positionMap
                          )}`}
                        >
                          {getEmployeePositionLabel(emp, positionMap)}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-slate-700">
                        <p className="font-medium">
                          {formatEmploymentType(emp.employment_type)}
                        </p>
                        {emp.access_expires_at && (
                          <p className="text-[10px] text-slate-500">
                            {formatDate(emp.access_expires_at)}
                            {status === "active" && daysLeft !== null
                              ? ` (${daysLeft}d left)`
                              : ""}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${getStatusBadgeClasses(
                            emp.access_status
                          )}`}
                        >
                          {emp.access_status}
                        </span>
                        {status === "rejected" && emp.rejection_reason && (
                          <p
                            title={emp.rejection_reason}
                            className="mt-1 max-w-[160px] truncate text-[10px] text-rose-700"
                          >
                            {emp.rejection_reason}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        {!deviceLockEnabled ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                            <Unlock className="h-2.5 w-2.5 shrink-0" />
                            <span>Device Lock Off (Pre-Rollout)</span>
                          </span>
                        ) : emp.active_device_id ? (
                          <span
                            title={
                              emp.device_locked_at
                                ? `Locked at ${formatDate(emp.device_locked_at)}`
                                : "Active device lock"
                            }
                            className="inline-flex max-w-[180px] items-center gap-1 truncate rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-900"
                          >
                            <Lock className="h-2.5 w-2.5 shrink-0 text-amber-700" />
                            <span className="truncate">
                              Locked: {emp.active_device_info || "Active Phone"}
                            </span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                            <Unlock className="h-2.5 w-2.5 shrink-0" />
                            <span>Unlocked</span>
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right">
                        <span className="inline-flex items-center gap-1 font-bold tabular-nums text-slate-800">
                          <MapPin className="h-3 w-3 text-sky-600" />
                          {villageCounts.get(emp.id) ?? 0}
                        </span>
                      </td>
                      {canEdit && (
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => onSelectManage(emp)}
                              className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
                            >
                              <UserCog className="h-3 w-3" />
                              Role / Mgr
                            </button>
                            {(status === "pending" ||
                              status === "rejected" ||
                              status === "blocked") && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleQuickStatus(emp, "active")}
                                className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
                              >
                                <CheckCircle2 className="h-3 w-3" />
                                {status === "rejected" ? "Re-Approve" : "Approve"}
                              </button>
                            )}
                            {status === "pending" && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => {
                                  setRejectingEmployee(emp);
                                  setRejectionReason("");
                                  setError(null);
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-bold text-rose-800 hover:bg-rose-100 disabled:opacity-50"
                              >
                                <XCircle className="h-3 w-3" />
                                Reject
                              </button>
                            )}
                            {status === "active" && emp.id !== currentEmpId && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleQuickStatus(emp, "blocked")}
                                className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-bold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                              >
                                <ShieldBan className="h-3 w-3" />
                                Block
                              </button>
                            )}
                            {emp.active_device_id && (
                              <button
                                type="button"
                                disabled={busy || !deviceLockEnabled}
                                title={
                                  deviceLockEnabled
                                    ? "Reset device lock for this employee"
                                    : "Device Lock Off (Pre-Rollout)"
                                }
                                onClick={() => void handleResetDevice(emp)}
                                className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-bold text-amber-950 hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                <Smartphone className="h-3 w-3" />
                                {deviceLockEnabled
                                  ? "Reset Device"
                                  : "Device Lock Off (Pre-Rollout)"}
                              </button>
                            )}
                            {status !== "terminated" && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => onRequestResetPassword(emp)}
                                className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-[11px] font-bold text-sky-900 hover:bg-sky-100 disabled:opacity-50"
                              >
                                <KeyRound className="h-3 w-3" />
                                Reset Password
                              </button>
                            )}
                            {canTerminate && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => onRequestTerminate(emp)}
                                className="inline-flex items-center gap-1 rounded-lg bg-rose-900 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-rose-950 disabled:opacity-50"
                              >
                                <UserX className="h-3 w-3" />
                                Terminate &amp; Transfer Villages
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Reject Access Request Confirmation Modal */}
      <StagedModal
        open={Boolean(rejectingEmployee)}
        onClose={() => {
          if (!rejectSaving) setRejectingEmployee(null);
        }}
        ariaLabel="Reject Access Request"
        maxWidthClass="max-w-md"
      >
        {rejectingEmployee && (
          <>
            <div className="flex items-center justify-between gap-2 border-b border-rose-100 bg-rose-50 px-5 py-3.5">
              <div className="flex items-center gap-2 text-rose-900">
                <XCircle className="h-5 w-5 text-rose-700" />
                <h3 className="text-sm font-extrabold">
                  Reject Access Request
                </h3>
              </div>
              <button
                type="button"
                disabled={rejectSaving}
                onClick={() => setRejectingEmployee(null)}
                aria-label="Close"
                className="rounded-lg p-1 text-rose-700 hover:bg-rose-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 p-5">
              <p className="text-xs leading-relaxed text-slate-600">
                Reject pending access for{" "}
                <strong className="text-slate-900">
                  {rejectingEmployee.name}
                </strong>{" "}
                ({formatMobile(rejectingEmployee.mobile)})? This will set{" "}
                <code className="font-mono font-semibold">
                  access_status = &apos;rejected&apos;
                </code>{" "}
                and clear any active device lock. You can re-approve this user later.
              </p>

              <div>
                <label
                  htmlFor="reject-reason"
                  className="mb-1 block text-xs font-bold text-slate-700"
                >
                  Rejection Reason (Optional)
                </label>
                <textarea
                  id="reject-reason"
                  rows={3}
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                  placeholder="e.g. Incorrect mobile number, duplicate registration, or not part of MPSR team..."
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20"
                />
              </div>

              <div className="flex gap-2.5">
                <button
                  type="button"
                  disabled={rejectSaving}
                  onClick={() => setRejectingEmployee(null)}
                  className="flex-1 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={rejectSaving}
                  onClick={() => void handleConfirmReject()}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-rose-700 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-rose-800 disabled:opacity-60"
                >
                  {rejectSaving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <XCircle className="h-3.5 w-3.5" />
                  )}
                  <span>{rejectSaving ? "Rejecting..." : "Confirm Reject"}</span>
                </button>
              </div>
            </div>
          </>
        )}
      </StagedModal>
    </div>
  );
}
