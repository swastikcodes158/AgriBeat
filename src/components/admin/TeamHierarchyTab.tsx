"use client";

import { useMemo, useState } from "react";
import {
  Activity as ActivityIcon,
  AlertTriangle,
  Award,
  ChevronDown,
  ChevronRight,
  GitBranch,
  MapPin,
  Table2,
  UserCog,
  Users,
} from "lucide-react";
import { buildOrgTree, type OrgTreeNode } from "@/lib/adminAnalytics";
import {
  getDesignationBadgeClasses,
  getTempDaysLeft,
} from "@/lib/adminConstants";
import { getStatusBadgeClasses, normalizeAccessStatus } from "@/lib/routing";
import type { Activity, Employee, VillageBeat } from "@/types/database";

interface TeamHierarchyTabProps {
  scopedEmployees: Employee[];
  allEmployees: Employee[];
  villages: VillageBeat[];
  activities: Activity[];
  canEditHierarchy: boolean;
  loading: boolean;
  onSelectManage: (employee: Employee) => void;
}

function AccessBadge({ employee }: { employee: Employee }) {
  const status = normalizeAccessStatus(employee.access_status);
  const isTemp = String(employee.employment_type ?? "")
    .toLowerCase()
    .includes("temp");
  const daysLeft = isTemp ? getTempDaysLeft(employee.access_expires_at) : null;

  let label = employee.access_status || "unknown";
  if (status === "active" && isTemp && daysLeft !== null) {
    label = daysLeft >= 0 ? `Temp • ${daysLeft}d left` : "Temp • Expired";
  }

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${getStatusBadgeClasses(
        employee.access_status
      )}`}
    >
      {label}
    </span>
  );
}

function TreeNodeCard({
  node,
  depth,
  canEditHierarchy,
  onSelectManage,
}: {
  node: OrgTreeNode;
  depth: number;
  canEditHierarchy: boolean;
  onSelectManage: (employee: Employee) => void;
}) {
  const [expanded, setExpanded] = useState(depth < 2);
  const hasChildren = node.children.length > 0;
  const emp = node.employee;

  return (
    <div className="space-y-2">
      <div className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-xs transition hover:border-emerald-300">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-start gap-2.5">
            {hasChildren ? (
              <button
                type="button"
                onClick={() => setExpanded((prev) => !prev)}
                aria-label={expanded ? "Collapse branch" : "Expand branch"}
                className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600 transition hover:bg-emerald-100 hover:text-emerald-800"
              >
                {expanded ? (
                  <ChevronDown className="h-4 w-4" />
                ) : (
                  <ChevronRight className="h-4 w-4" />
                )}
              </button>
            ) : (
              <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-slate-50 text-slate-300">
                •
              </span>
            )}

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <h4 className="truncate text-sm font-bold text-slate-900">
                  {emp.name}
                </h4>
                <span className="font-mono text-[11px] font-medium text-slate-500">
                  {emp.emp_code || "No Code"}
                </span>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${getDesignationBadgeClasses(
                    emp.designation
                  )}`}
                >
                  {emp.designation}
                </span>
                <AccessBadge employee={emp} />
              </div>

              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600">
                <span>
                  Territory:{" "}
                  <strong className="text-slate-800">
                    {emp.territory_name || emp.region_name || "—"}
                  </strong>
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 font-semibold text-indigo-800">
                  <ActivityIcon className="h-3 w-3" />
                  <strong>{node.downlineActivitiesCount}</strong>{" "}
                  {hasChildren ? "downline activities" : "activities"}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2 py-0.5 font-semibold text-sky-800">
                  <MapPin className="h-3 w-3" />
                  <strong>{node.downlineVillagesCount}</strong>{" "}
                  {hasChildren ? "downline villages" : "villages"}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-800">
                  <Users className="h-3 w-3" />
                  <strong>{node.downlineStaffCount}</strong>{" "}
                  downline staff
                </span>
              </div>
            </div>
          </div>

          {/* Points + Manage Action */}
          <div className="flex shrink-0 items-center gap-2">
            <div className="rounded-xl border border-slate-100 bg-slate-50 px-2.5 py-1.5 text-right">
              <div className="inline-flex items-center gap-1 text-xs font-extrabold tabular-nums text-emerald-800">
                <Award className="h-3.5 w-3.5 text-amber-500" />
                <span>{node.individualPoints}</span>
                <span className="text-[10px] font-semibold text-slate-500">pts</span>
              </div>
              {hasChildren && (
                <p className="text-[10px] font-semibold text-slate-500">
                  Team: <strong className="text-slate-800">{node.rolledUpTeamPoints}</strong>
                </p>
              )}
            </div>

            {canEditHierarchy && (
              <button
                type="button"
                onClick={() => onSelectManage(emp)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 transition hover:bg-emerald-100"
              >
                <UserCog className="h-3.5 w-3.5" />
                <span>Manage</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {hasChildren && expanded && (
        <div className="ml-4 space-y-2 border-l-2 border-emerald-200/80 pl-4 sm:ml-6 sm:pl-5">
          {node.children.map((child) => (
            <TreeNodeCard
              key={child.employee.id}
              node={child}
              depth={depth + 1}
              canEditHierarchy={canEditHierarchy}
              onSelectManage={onSelectManage}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function TeamHierarchyTab({
  scopedEmployees,
  allEmployees,
  villages,
  activities,
  canEditHierarchy,
  loading,
  onSelectManage,
}: TeamHierarchyTabProps) {
  const [viewMode, setViewMode] = useState<"tree" | "table">("tree");

  const { roots, unassigned } = useMemo(
    () => buildOrgTree(scopedEmployees, villages, activities),
    [scopedEmployees, villages, activities]
  );

  const empMap = useMemo(
    () => new Map(allEmployees.map((e) => [e.id, e])),
    [allEmployees]
  );

  const villageCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const v of villages) {
      if (!v.assigned_emp_id) continue;
      map.set(v.assigned_emp_id, (map.get(v.assigned_emp_id) ?? 0) + 1);
    }
    return map;
  }, [villages]);

  const directReportCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of scopedEmployees) {
      if (!e.manager_id) continue;
      map.set(e.manager_id, (map.get(e.manager_id) ?? 0) + 1);
    }
    return map;
  }, [scopedEmployees]);

  if (loading) {
    return (
      <div className="space-y-3">
        <div className="h-24 animate-pulse rounded-2xl bg-white" />
        <div className="h-24 animate-pulse rounded-2xl bg-white" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Unassigned Staff Alert Banner */}
      {unassigned.length > 0 && (
        <section className="rounded-2xl border border-amber-300 bg-amber-50 p-4 shadow-xs">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-amber-950">
                {unassigned.length} Unassigned Staff Member(s) — Missing{" "}
                <code className="font-mono">manager_id</code>
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {unassigned.map((emp) => (
                  <button
                    key={emp.id}
                    type="button"
                    disabled={!canEditHierarchy}
                    onClick={() => onSelectManage(emp)}
                    className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-950 transition hover:bg-amber-100 disabled:cursor-default"
                  >
                    <span>{emp.name}</span>
                    <span className="text-amber-700">({emp.designation})</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Header + View Switcher */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/85 bg-white px-4 py-3 shadow-xs">
        <div>
          <h3 className="text-sm font-bold text-slate-900">
            MPSR Organizational Structure
          </h3>
          <p className="text-[11px] text-slate-500">
            {scopedEmployees.length} employee(s) in view
            {canEditHierarchy
              ? " • Click Manage on any card to update reporting line, role, or villages"
              : " • Read-only downline view"}
          </p>
        </div>

        <div className="inline-flex rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setViewMode("tree")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
              viewMode === "tree"
                ? "bg-emerald-700 text-white shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <GitBranch className="h-3.5 w-3.5" />
            <span>Tree View</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode("table")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
              viewMode === "table"
                ? "bg-emerald-700 text-white shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Table2 className="h-3.5 w-3.5" />
            <span>Table View</span>
          </button>
        </div>
      </section>

      {/* Tree View */}
      {viewMode === "tree" ? (
        <div className="space-y-3">
          {roots.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-slate-500">
              No employees found in your reporting scope.
            </div>
          ) : (
            roots.map((rootNode) => (
              <TreeNodeCard
                key={rootNode.employee.id}
                node={rootNode}
                depth={0}
                canEditHierarchy={canEditHierarchy}
                onSelectManage={onSelectManage}
              />
            ))
          )}
        </div>
      ) : (
        /* Flat Reporting Table View */
        <section className="overflow-hidden rounded-2xl border border-slate-200/85 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Employee</th>
                  <th className="px-3 py-3">Designation</th>
                  <th className="px-3 py-3">Territory</th>
                  <th className="px-3 py-3">Reports To</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-3 py-3 text-right">Reports</th>
                  <th className="px-3 py-3 text-right">Villages</th>
                  <th className="px-3 py-3 text-right">Points</th>
                  {canEditHierarchy && (
                    <th className="px-4 py-3 text-right">Action</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {scopedEmployees.map((emp) => {
                  const mgr = emp.manager_id ? empMap.get(emp.manager_id) : null;
                  return (
                    <tr key={emp.id} className="hover:bg-emerald-50/35">
                      <td className="px-4 py-3">
                        <p className="font-bold text-slate-900">{emp.name}</p>
                        <p className="font-mono text-[11px] text-slate-500">
                          {emp.emp_code || "No Code"} • {emp.mobile}
                        </p>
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
                        {emp.territory_name || emp.region_name || "—"}
                      </td>
                      <td className="px-3 py-3 text-slate-700">
                        {mgr ? (
                          <span>
                            {mgr.name}{" "}
                            <span className="text-slate-400">({mgr.designation})</span>
                          </span>
                        ) : (
                          <span className="text-amber-700 font-semibold">—</span>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <AccessBadge employee={emp} />
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums text-slate-700">
                        {directReportCounts.get(emp.id) ?? 0}
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums text-slate-700">
                        {villageCounts.get(emp.id) ?? 0}
                      </td>
                      <td className="px-3 py-3 text-right font-bold tabular-nums text-emerald-800">
                        {Number(emp.total_points ?? 0)}
                      </td>
                      {canEditHierarchy && (
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => onSelectManage(emp)}
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100"
                          >
                            <UserCog className="h-3 w-3" />
                            <span>Manage</span>
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
