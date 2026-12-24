"use client";

import { useMemo, useState } from "react";
import {
  Activity as ActivityIcon,
  AlertTriangle,
  Award,
  ChevronDown,
  ChevronRight,
  GitBranch,
  GripVertical,
  Layers,
  MapPin,
  ShieldCheck,
  Table2,
  UserCog,
  Users,
} from "lucide-react";
import { updateEmployeeHierarchy } from "@/lib/adminApi";
import {
  buildOrgTree,
  getDownlineEmployeeIds,
  type OrgTreeNode,
} from "@/lib/adminAnalytics";
import { getTempDaysLeft } from "@/lib/adminConstants";
import {
  getEmployeePositionLabel,
  getPositionBadgeClasses,
} from "@/lib/hierarchyPermissions";
import { getStatusBadgeClasses, normalizeAccessStatus } from "@/lib/routing";
import type {
  Activity,
  CompanyPosition,
  Employee,
  VillageBeat,
} from "@/types/database";

interface TeamHierarchyTabProps {
  scopedEmployees: Employee[];
  allEmployees: Employee[];
  villages: VillageBeat[];
  activities: Activity[];
  positions: CompanyPosition[];
  canEditHierarchy: boolean;
  loading: boolean;
  onSelectManage: (employee: Employee) => void;
  onOpenCreatePosition: () => void;
  onReparented: (message: string) => void;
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
  positionMap,
  canEditHierarchy,
  draggedEmpId,
  dragOverEmpId,
  onDragStartEmp,
  onDragOverEmp,
  onDragEndEmp,
  onDropOnManager,
  onSelectManage,
}: {
  node: OrgTreeNode;
  depth: number;
  positionMap: Map<string, CompanyPosition>;
  canEditHierarchy: boolean;
  draggedEmpId: string | null;
  dragOverEmpId: string | null;
  onDragStartEmp: (empId: string) => void;
  onDragOverEmp: (empId: string | null) => void;
  onDragEndEmp: () => void;
  onDropOnManager: (draggedId: string, newManagerId: string) => void;
  onSelectManage: (employee: Employee) => void;
}) {
  const [expanded, setExpanded] = useState(depth < 2);
  const hasChildren = node.children.length > 0;
  const emp = node.employee;
  const isDropTarget = dragOverEmpId === emp.id && draggedEmpId !== emp.id;
  const posLabel = getEmployeePositionLabel(emp, positionMap);

  return (
    <div className="space-y-2">
      <div
        draggable={canEditHierarchy}
        onDragStart={(e) => {
          if (!canEditHierarchy) return;
          e.stopPropagation();
          e.dataTransfer.setData("text/plain", emp.id);
          e.dataTransfer.effectAllowed = "move";
          onDragStartEmp(emp.id);
        }}
        onDragOver={(e) => {
          if (!canEditHierarchy || !draggedEmpId || draggedEmpId === emp.id) return;
          e.preventDefault();
          e.stopPropagation();
          if (dragOverEmpId !== emp.id) onDragOverEmp(emp.id);
        }}
        onDragLeave={(e) => {
          e.stopPropagation();
          if (dragOverEmpId === emp.id) onDragOverEmp(null);
        }}
        onDrop={(e) => {
          if (!canEditHierarchy) return;
          e.preventDefault();
          e.stopPropagation();
          const sourceId = e.dataTransfer.getData("text/plain") || draggedEmpId;
          onDragOverEmp(null);
          if (sourceId && sourceId !== emp.id) {
            onDropOnManager(sourceId, emp.id);
          }
        }}
        onDragEnd={onDragEndEmp}
        className={`rounded-2xl border bg-white p-3.5 shadow-xs transition ${
          isDropTarget
            ? "border-emerald-600 bg-emerald-50/70 ring-2 ring-emerald-500/40"
            : draggedEmpId === emp.id
              ? "opacity-60 border-emerald-300"
              : "border-slate-200/90 hover:border-emerald-300"
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-start gap-2.5">
            {canEditHierarchy && (
              <span
                title="Drag onto another card to reassign reporting manager"
                className="mt-1 hidden cursor-grab text-slate-300 hover:text-emerald-700 active:cursor-grabbing lg:inline-flex"
              >
                <GripVertical className="h-4 w-4" />
              </span>
            )}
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
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${getPositionBadgeClasses(
                    emp,
                    positionMap
                  )}`}
                >
                  {posLabel}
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
              positionMap={positionMap}
              canEditHierarchy={canEditHierarchy}
              draggedEmpId={draggedEmpId}
              dragOverEmpId={dragOverEmpId}
              onDragStartEmp={onDragStartEmp}
              onDragOverEmp={onDragOverEmp}
              onDragEndEmp={onDragEndEmp}
              onDropOnManager={onDropOnManager}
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
  positions,
  canEditHierarchy,
  loading,
  onSelectManage,
  onOpenCreatePosition,
  onReparented,
}: TeamHierarchyTabProps) {
  const [viewMode, setViewMode] = useState<"tree" | "table">("tree");
  const [draggedEmpId, setDraggedEmpId] = useState<string | null>(null);
  const [dragOverEmpId, setDragOverEmpId] = useState<string | null>(null);
  const [reparentError, setReparentError] = useState<string | null>(null);

  const positionMap = useMemo(
    () => new Map(positions.map((p) => [p.id, p])),
    [positions]
  );

  const { roots, unassigned } = useMemo(
    () => buildOrgTree(scopedEmployees, villages, activities, positionMap),
    [scopedEmployees, villages, activities, positionMap]
  );

  const empMap = useMemo(
    () => new Map(allEmployees.map((e) => [e.id, e])),
    [allEmployees]
  );

  async function handleDropOnManager(sourceId: string, newManagerId: string) {
    setReparentError(null);
    setDraggedEmpId(null);
    setDragOverEmpId(null);
    if (!canEditHierarchy || sourceId === newManagerId) return;

    const sourceEmp = empMap.get(sourceId);
    const targetMgr = empMap.get(newManagerId);
    if (!sourceEmp || !targetMgr) return;

    const blocked = getDownlineEmployeeIds(sourceId, allEmployees);
    if (blocked.has(newManagerId)) {
      setReparentError(
        `Cannot move ${sourceEmp.name} under ${targetMgr.name} — would create a circular reporting loop.`
      );
      return;
    }

    try {
      await updateEmployeeHierarchy(sourceId, {
        manager_id: newManagerId,
        designation: sourceEmp.designation,
        position_id: sourceEmp.position_id ?? null,
        territory_name: sourceEmp.territory_name ?? null,
      });
      onReparented(`Moved ${sourceEmp.name} to report to ${targetMgr.name}.`);
    } catch (err) {
      setReparentError(
        err instanceof Error ? err.message : "Failed to reassign reporting line."
      );
    }
  }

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

      {reparentError && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-800">
          {reparentError}
        </div>
      )}

      {/* Header + Create Position + View Switcher */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/85 bg-white px-4 py-3 shadow-xs">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-bold text-slate-900">
              Organizational Hierarchy &amp; Reporting Lines
            </h3>
            {canEditHierarchy && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                <ShieldCheck className="h-3 w-3" />
                Top-Tier Editor Access
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-500">
            {scopedEmployees.length} employee(s) in recursive downline
            {canEditHierarchy
              ? " • Drag any card onto a manager or click Manage to reassign"
              : " • Read-only downline view"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canEditHierarchy && (
            <button
              type="button"
              onClick={onOpenCreatePosition}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-800"
            >
              <Layers className="h-3.5 w-3.5" />
              <span>Create Position</span>
            </button>
          )}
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
                positionMap={positionMap}
                canEditHierarchy={canEditHierarchy}
                draggedEmpId={draggedEmpId}
                dragOverEmpId={dragOverEmpId}
                onDragStartEmp={setDraggedEmpId}
                onDragOverEmp={setDragOverEmpId}
                onDragEndEmp={() => {
                  setDraggedEmpId(null);
                  setDragOverEmpId(null);
                }}
                onDropOnManager={(src, mgr) => void handleDropOnManager(src, mgr)}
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
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${getPositionBadgeClasses(
                            emp,
                            positionMap
                          )}`}
                        >
                          {getEmployeePositionLabel(emp, positionMap)}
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
