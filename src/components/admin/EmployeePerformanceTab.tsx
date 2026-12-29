"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertOctagon,
  Award,
  ChevronRight,
  Gauge,
  MapPin,
  MapPinOff,
  Search,
  ShoppingCart,
  X,
} from "lucide-react";
import { fetchWithTimeout } from "@/lib/fetchWithTimeout";
import { formatDate } from "@/lib/routing";
import { formatDistrictVillageLabel } from "@/lib/villageSort";
import { EmptyState } from "@/components/ui/EmptyState";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { StagedModal } from "@/components/ui/StagedModal";
import type {
  Activity as ActivityRow,
  Employee,
  ProductComplaint,
  SalesOrder,
  TravelLog,
  VillageBeat,
} from "@/types/database";

interface EmployeePerformanceTabProps {
  employees: Employee[];
  allEmployees: Employee[];
  villages: VillageBeat[];
  activities: ActivityRow[];
  loading: boolean;
}

interface EmployeePerfRow {
  employee: Employee;
  managerName: string;
  totalActivities: number;
  coveredVillageIds: string[];
  coveredVillages: Array<{ id: string; label: string; count: number }>;
  salesOrdersCount: number;
  complaintsCount: number;
  travelKm: number;
  recentActivities: ActivityRow[];
}

export function EmployeePerformanceTab({
  employees,
  allEmployees,
  villages,
  activities,
  loading,
}: EmployeePerformanceTabProps) {
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<"activities" | "villages" | "km">(
    "activities"
  );
  const [selectedRow, setSelectedRow] = useState<EmployeePerfRow | null>(null);

  const [ordersByEmp, setOrdersByEmp] = useState<Map<string, number>>(
    () => new Map()
  );
  const [complaintsByEmp, setComplaintsByEmp] = useState<Map<string, number>>(
    () => new Map()
  );
  const [kmByEmp, setKmByEmp] = useState<Map<string, number>>(() => new Map());

  useEffect(() => {
    let active = true;
    void Promise.allSettled([
      fetchWithTimeout("/api/sales-orders", {
        method: "GET",
        cache: "no-store",
        credentials: "same-origin",
      }).then((r) => (r.ok ? r.json() : null)),
      fetchWithTimeout("/api/complaints", {
        method: "GET",
        cache: "no-store",
        credentials: "same-origin",
      }).then((r) => (r.ok ? r.json() : null)),
      fetchWithTimeout("/api/travel-logs?scope=team", {
        method: "GET",
        cache: "no-store",
        credentials: "same-origin",
      }).then((r) => (r.ok ? r.json() : null)),
    ]).then(([ordersRes, complaintsRes, travelRes]) => {
      if (!active) return;

      if (ordersRes.status === "fulfilled" && ordersRes.value) {
        const list = (ordersRes.value as { orders?: SalesOrder[] }).orders ?? [];
        const map = new Map<string, number>();
        for (const o of list) {
          if (!o.created_by) continue;
          map.set(o.created_by, (map.get(o.created_by) ?? 0) + 1);
        }
        setOrdersByEmp(map);
      }

      if (complaintsRes.status === "fulfilled" && complaintsRes.value) {
        const list =
          (complaintsRes.value as { complaints?: ProductComplaint[] })
            .complaints ?? [];
        const map = new Map<string, number>();
        for (const c of list) {
          if (!c.emp_id) continue;
          map.set(c.emp_id, (map.get(c.emp_id) ?? 0) + 1);
        }
        setComplaintsByEmp(map);
      }

      if (travelRes.status === "fulfilled" && travelRes.value) {
        const list = (travelRes.value as { logs?: TravelLog[] }).logs ?? [];
        const map = new Map<string, number>();
        for (const l of list) {
          if (!l.emp_id) continue;
          const km = Number(l.distance_km ?? 0);
          if (Number.isFinite(km) && km > 0) {
            map.set(l.emp_id, (map.get(l.emp_id) ?? 0) + km);
          }
        }
        setKmByEmp(map);
      }
    });

    return () => {
      active = false;
    };
  }, []);

  const empById = useMemo(
    () => new Map(allEmployees.map((e) => [e.id, e])),
    [allEmployees]
  );

  const villageById = useMemo(
    () => new Map(villages.map((v) => [v.id, v])),
    [villages]
  );

  const rows = useMemo<EmployeePerfRow[]>(() => {
    const actsByEmp = new Map<string, ActivityRow[]>();
    for (const act of activities) {
      if (!act.emp_id) continue;
      const arr = actsByEmp.get(act.emp_id) ?? [];
      arr.push(act);
      actsByEmp.set(act.emp_id, arr);
    }

    return employees
      .map((employee) => {
        const empActs = (actsByEmp.get(employee.id) ?? []).sort((a, b) =>
          String(b.activity_date ?? "").localeCompare(
            String(a.activity_date ?? "")
          )
        );
        const villageCounts = new Map<string, number>();
        for (const act of empActs) {
          if (!act.village_id) continue;
          villageCounts.set(
            act.village_id,
            (villageCounts.get(act.village_id) ?? 0) + 1
          );
        }

        const coveredVillages = Array.from(villageCounts.entries())
          .map(([id, count]) => {
            const v = villageById.get(id);
            return {
              id,
              label: v ? formatDistrictVillageLabel(v) : id.slice(0, 8),
              count,
            };
          })
          .sort((a, b) => a.label.localeCompare(b.label));

        const mgr = employee.manager_id
          ? empById.get(employee.manager_id)
          : undefined;
        const logKm = kmByEmp.get(employee.id) ?? 0;
        const rollupKm = Number(employee.total_logged_km ?? 0);
        const travelKm = Math.round(Math.max(logKm, rollupKm) * 10) / 10;

        return {
          employee,
          managerName: mgr?.name ?? "—",
          totalActivities: empActs.length,
          coveredVillageIds: Array.from(villageCounts.keys()),
          coveredVillages,
          salesOrdersCount: ordersByEmp.get(employee.id) ?? 0,
          complaintsCount: complaintsByEmp.get(employee.id) ?? 0,
          travelKm,
          recentActivities: empActs.slice(0, 25),
        };
      })
      .sort((a, b) => {
        if (sortBy === "villages") {
          return b.coveredVillages.length - a.coveredVillages.length;
        }
        if (sortBy === "km") {
          return b.travelKm - a.travelKm;
        }
        return b.totalActivities - a.totalActivities;
      });
  }, [
    activities,
    complaintsByEmp,
    empById,
    employees,
    kmByEmp,
    ordersByEmp,
    sortBy,
    villageById,
  ]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.employee.name.toLowerCase().includes(q) ||
        r.employee.designation.toLowerCase().includes(q) ||
        r.managerName.toLowerCase().includes(q) ||
        (r.employee.territory_name ?? "").toLowerCase().includes(q)
    );
  }, [rows, search]);

  const totals = useMemo(() => {
    let totalActivities = 0;
    let totalKm = 0;
    let totalOrders = 0;
    let totalComplaints = 0;
    for (const r of filteredRows) {
      totalActivities += r.totalActivities;
      totalKm += r.travelKm;
      totalOrders += r.salesOrdersCount;
      totalComplaints += r.complaintsCount;
    }
    return {
      totalActivities,
      totalKm: Math.round(totalKm * 10) / 10,
      totalOrders,
      totalComplaints,
    };
  }, [filteredRows]);

  return (
    <div className="space-y-4">
      {/* Header & Controls */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/85 bg-white p-4 shadow-sm">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
            <Award className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-extrabold text-slate-900">
                Employee Performance
              </h2>
              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold tabular-nums text-emerald-900">
                {filteredRows.length}
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              Click any employee row to inspect villages covered and recent field activities
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search employee, role, manager..."
              className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2 pl-8 pr-3 text-xs font-medium text-slate-900 outline-none focus:border-emerald-600 focus:bg-white"
            />
          </div>

          <select
            aria-label="Sort employees by"
            value={sortBy}
            onChange={(e) =>
              setSortBy(e.target.value as "activities" | "villages" | "km")
            }
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 outline-none focus:border-emerald-600"
          >
            <option value="activities">Sort: Activities</option>
            <option value="villages">Sort: Villages Covered</option>
            <option value="km">Sort: Travel KM</option>
          </select>
        </div>
      </section>

      {/* Summary KPI Strip */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <article className="rounded-2xl border border-slate-200/85 bg-white p-4 shadow-sm">
          <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
            Team Activities
          </p>
          <p className="mt-1 text-2xl font-extrabold tabular-nums text-emerald-900">
            {totals.totalActivities.toLocaleString("en-IN")}
          </p>
        </article>
        <article className="rounded-2xl border border-slate-200/85 bg-white p-4 shadow-sm">
          <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
            Sales Orders
          </p>
          <p className="mt-1 text-2xl font-extrabold tabular-nums text-sky-900">
            {totals.totalOrders.toLocaleString("en-IN")}
          </p>
        </article>
        <article className="rounded-2xl border border-slate-200/85 bg-white p-4 shadow-sm">
          <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
            Complaints Logged
          </p>
          <p className="mt-1 text-2xl font-extrabold tabular-nums text-rose-800">
            {totals.totalComplaints.toLocaleString("en-IN")}
          </p>
        </article>
        <article className="rounded-2xl border border-slate-200/85 bg-white p-4 shadow-sm">
          <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
            Total Travel KM
          </p>
          <p className="mt-1 text-2xl font-extrabold tabular-nums text-slate-900">
            {totals.totalKm.toLocaleString("en-IN")} km
          </p>
        </article>
      </section>

      {/* Per-Employee Table */}
      <section className="overflow-hidden rounded-2xl border border-slate-200/85 bg-white shadow-sm">
        {loading ? (
          <TableSkeleton rows={6} cols={6} />
        ) : filteredRows.length === 0 ? (
          <EmptyState
            compact
            icon={<Award className="h-5 w-5" />}
            title="No employees found"
            description="No team members match your current search filter."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[840px] text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Employee &amp; Role</th>
                  <th className="px-3 py-3">Reporting Manager</th>
                  <th className="px-3 py-3 text-right">Activities Taken</th>
                  <th className="px-3 py-3">Villages Covered</th>
                  <th className="px-3 py-3 text-center">Orders / Complaints</th>
                  <th className="px-3 py-3 text-right">Travel KM</th>
                  <th className="px-4 py-3 text-right">Drill-Down</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRows.map((row) => (
                  <tr
                    key={row.employee.id}
                    onClick={() => setSelectedRow(row)}
                    className="cursor-pointer transition hover:bg-emerald-50/40"
                  >
                    <td className="px-4 py-3">
                      <p className="font-bold text-slate-900">
                        {row.employee.name}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {row.employee.designation}
                        {row.employee.territory_name
                          ? ` • ${row.employee.territory_name}`
                          : ""}
                      </p>
                    </td>
                    <td className="px-3 py-3 font-medium text-slate-700">
                      {row.managerName}
                    </td>
                    <td className="px-3 py-3 text-right">
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-extrabold tabular-nums text-emerald-900">
                        <Activity className="h-3 w-3 text-emerald-700" />
                        {row.totalActivities}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold tabular-nums text-slate-800">
                          <MapPin className="h-3 w-3 text-emerald-700" />
                          {row.coveredVillages.length}
                        </span>
                        {row.coveredVillages.slice(0, 2).map((v) => (
                          <span
                            key={v.id}
                            className="max-w-[140px] truncate rounded-md bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 ring-1 ring-slate-200/70"
                          >
                            {v.label}
                          </span>
                        ))}
                        {row.coveredVillages.length > 2 && (
                          <span className="text-[10px] font-semibold text-emerald-700">
                            +{row.coveredVillages.length - 2} more
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-center">
                      <div className="inline-flex items-center gap-1.5 text-[11px] font-bold">
                        <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2 py-0.5 text-sky-900">
                          <ShoppingCart className="h-3 w-3" />
                          {row.salesOrdersCount}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-rose-800">
                          <AlertOctagon className="h-3 w-3" />
                          {row.complaintsCount}
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-xs font-bold tabular-nums text-slate-800">
                      <span className="inline-flex items-center gap-1">
                        <Gauge className="h-3.5 w-3.5 text-emerald-700" />
                        {row.travelKm.toLocaleString("en-IN")} km
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-emerald-700">
                        View
                        <ChevronRight className="h-3.5 w-3.5" />
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Employee Drill-Down Modal */}
      <StagedModal
        open={Boolean(selectedRow)}
        onClose={() => setSelectedRow(null)}
        ariaLabel="Employee performance drill-down"
        maxWidthClass="max-w-2xl"
      >
        {selectedRow && (
          <div className="flex max-h-[85vh] flex-col">
            <div className="flex items-start justify-between gap-3 bg-gradient-to-r from-emerald-900 to-emerald-700 px-5 py-4 text-white">
              <div>
                <h3 className="text-base font-extrabold">
                  {selectedRow.employee.name}
                </h3>
                <p className="mt-0.5 text-xs text-emerald-100">
                  {selectedRow.employee.designation} • Manager:{" "}
                  {selectedRow.managerName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRow(null)}
                aria-label="Close"
                className="rounded-lg p-1 text-white/80 hover:bg-white/15"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              {/* Quick metrics */}
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-center">
                  <p className="text-[10px] font-bold uppercase text-slate-500">
                    Activities
                  </p>
                  <p className="text-lg font-extrabold tabular-nums text-emerald-900">
                    {selectedRow.totalActivities}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-center">
                  <p className="text-[10px] font-bold uppercase text-slate-500">
                    Villages
                  </p>
                  <p className="text-lg font-extrabold tabular-nums text-slate-900">
                    {selectedRow.coveredVillages.length}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-center">
                  <p className="text-[10px] font-bold uppercase text-slate-500">
                    Orders / Comp.
                  </p>
                  <p className="text-lg font-extrabold tabular-nums text-slate-900">
                    {selectedRow.salesOrdersCount} /{" "}
                    {selectedRow.complaintsCount}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-center">
                  <p className="text-[10px] font-bold uppercase text-slate-500">
                    Travel KM
                  </p>
                  <p className="text-lg font-extrabold tabular-nums text-slate-900">
                    {selectedRow.travelKm}
                  </p>
                </div>
              </div>

              {/* Villages Covered List */}
              <section className="overflow-hidden rounded-xl border border-slate-200">
                <div className="border-b border-slate-100 bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-700">
                  Villages Covered ({selectedRow.coveredVillages.length})
                </div>
                {selectedRow.coveredVillages.length === 0 ? (
                  <p className="p-4 text-center text-xs text-slate-500">
                    No villages covered yet.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5 p-3">
                    {selectedRow.coveredVillages.map((v) => (
                      <span
                        key={v.id}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-900 ring-1 ring-emerald-200/80"
                      >
                        <MapPin className="h-3 w-3 text-emerald-700" />
                        <span>{v.label}</span>
                        <span className="rounded bg-white px-1 text-[10px] font-bold tabular-nums text-emerald-800">
                          {v.count}
                        </span>
                      </span>
                    ))}
                  </div>
                )}
              </section>

              {/* Recent Activities List */}
              <section className="overflow-hidden rounded-xl border border-slate-200">
                <div className="border-b border-slate-100 bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-700">
                  Recent Activities ({selectedRow.recentActivities.length})
                </div>
                {selectedRow.recentActivities.length === 0 ? (
                  <p className="p-4 text-center text-xs text-slate-500">
                    No recent activities logged yet.
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {selectedRow.recentActivities.map((act) => {
                      const v = act.village_id
                        ? villageById.get(act.village_id)
                        : undefined;
                      return (
                        <li
                          key={act.id}
                          className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-bold text-slate-900">
                              {act.activity_type}
                              {act.sub_type ? ` • ${act.sub_type}` : ""}
                            </p>
                            <p className="truncate text-[11px] text-slate-500">
                              {v ? formatDistrictVillageLabel(v) : "—"}
                              {act.hybrid_name ? ` • ${act.hybrid_name}` : ""}
                              {act.activity_date
                                ? ` • ${formatDate(act.activity_date)}`
                                : ""}
                            </p>
                          </div>
                          <span
                            className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              act.gps_verified
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-red-100 text-red-700"
                            }`}
                          >
                            {act.gps_verified ? (
                              <MapPin className="h-3 w-3" />
                            ) : (
                              <MapPinOff className="h-3 w-3" />
                            )}
                            {act.gps_verified ? "GPS OK" : "No GPS"}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            </div>
          </div>
        )}
      </StagedModal>
    </div>
  );
}
