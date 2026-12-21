"use client";

import { useMemo, useState } from "react";
import {
  CheckCircle2,
  KeyRound,
  MapPin,
  ShieldBan,
  UserX,
  Users,
} from "lucide-react";
import { updateEmployeeAccessStatus } from "@/lib/adminApi";
import {
  getDesignationBadgeClasses,
  getTempDaysLeft,
} from "@/lib/adminConstants";
import {
  formatDate,
  formatEmploymentType,
  formatMobile,
  getStatusBadgeClasses,
  normalizeAccessStatus,
} from "@/lib/routing";
import type { Employee, VillageBeat } from "@/types/database";

type AccessFilter =
  | "all"
  | "active"
  | "pending"
  | "blocked"
  | "expired"
  | "terminated";

const ACCESS_FILTERS: Array<{ value: AccessFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "active", label: "Active" },
  { value: "pending", label: "Pending" },
  { value: "blocked", label: "Blocked" },
  { value: "expired", label: "Expired" },
  { value: "terminated", label: "Terminated" },
];

interface EmployeeAccessTabProps {
  employees: Employee[];
  villages: VillageBeat[];
  canEdit: boolean;
  currentEmpId: string;
  loading: boolean;
  onStatusChanged: (message: string) => void;
  onRequestTerminate: (employee: Employee) => void;
  onRequestResetPassword: (employee: Employee) => void;
}

export function EmployeeAccessTab({
  employees,
  villages,
  canEdit,
  currentEmpId,
  loading,
  onStatusChanged,
  onRequestTerminate,
  onRequestResetPassword,
}: EmployeeAccessTabProps) {
  const [filter, setFilter] = useState<AccessFilter>("all");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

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
        <div className="mb-3 flex items-center gap-2">
          <Users className="h-4 w-4 text-emerald-700" />
          <h3 className="text-sm font-bold text-slate-900">
            Employee Access Control
          </h3>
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
          <table className="w-full min-w-[820px] text-left text-xs">
            <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Employee</th>
                <th className="px-3 py-3">Role</th>
                <th className="px-3 py-3">Type / Expiry</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3 text-right">Villages</th>
                {canEdit && <th className="px-4 py-3 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={canEdit ? 6 : 5}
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
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${getDesignationBadgeClasses(
                            emp.designation
                          )}`}
                        >
                          {emp.designation}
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
                            {(status === "pending" || status === "blocked") && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleQuickStatus(emp, "active")}
                                className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
                              >
                                <CheckCircle2 className="h-3 w-3" />
                                Approve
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
    </div>
  );
}
