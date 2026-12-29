"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, RefreshCw, ShieldAlert } from "lucide-react";
import { fetchWithTimeout } from "@/lib/fetchWithTimeout";
import { formatDate } from "@/lib/routing";
import { EmptyState } from "@/components/ui/EmptyState";
import { TableSkeleton } from "@/components/ui/Skeleton";
import type { AuditLog } from "@/types/database";

const ACTION_FILTERS = [
  { value: "ALL", label: "All Actions" },
  { value: "device.", label: "Device Resets" },
  { value: "employee.", label: "Employee Access" },
  { value: "sales_order.", label: "Sales Orders" },
  { value: "complaint.", label: "Complaints" },
  { value: "export.", label: "Exports" },
  { value: "consent.", label: "Consent" },
];

export function AuditLogsAdminTab() {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [available, setAvailable] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionFilter, setActionFilter] = useState("ALL");

  const loadLogs = useCallback(async (filter: string) => {
    setLoading(true);
    setError(null);
    try {
      const qs =
        filter && filter !== "ALL"
          ? `?action=${encodeURIComponent(filter)}`
          : "";
      const res = await fetchWithTimeout(`/api/admin/audit-logs${qs}`, {
        method: "GET",
        cache: "no-store",
        credentials: "same-origin",
      });
      const data = (await res.json().catch(() => null)) as {
        logs?: AuditLog[];
        tablesAvailable?: boolean;
        message?: string;
        error?: string;
      } | null;
      if (!res.ok) {
        throw new Error(data?.error || `HTTP ${res.status}`);
      }
      setAvailable(data?.tablesAvailable !== false);
      setLogs(Array.isArray(data?.logs) ? data.logs : []);
      if (data?.tablesAvailable === false && data?.message) {
        setError(data.message);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load audit logs."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => void loadLogs(actionFilter), 0);
    return () => window.clearTimeout(t);
  }, [actionFilter, loadLogs]);

  return (
    <div className="space-y-4">
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/85 bg-white p-4 shadow-sm">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-white">
            <ShieldAlert className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-extrabold text-slate-900">
                Audit Logs (Read-Only)
              </h2>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold tabular-nums text-slate-700">
                {logs.length}
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              Immutable trail of device resets, status changes, complaints, consents &amp; data exports
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void loadLogs(actionFilter)}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          <span>Refresh</span>
        </button>
      </section>

      <section className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-slate-200/85 bg-white p-3.5 shadow-sm">
        {ACTION_FILTERS.map((f) => (
          <button
            key={f.value}
            type="button"
            onClick={() => setActionFilter(f.value)}
            className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${
              actionFilter === f.value
                ? "bg-slate-900 text-white"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            {f.label}
          </button>
        ))}
      </section>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-medium text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <span>{error}</span>
        </div>
      )}

      <section className="overflow-hidden rounded-2xl border border-slate-200/85 bg-white shadow-sm">
        {loading ? (
          <TableSkeleton rows={6} cols={5} />
        ) : !available ? (
          <EmptyState
            compact
            icon={<ShieldAlert className="h-5 w-5" />}
            title="Audit Logs migration pending"
            description="Run supabase/step2_security_compliance.sql in your Supabase SQL Editor to enable immutable audit logging."
          />
        ) : logs.length === 0 ? (
          <EmptyState
            compact
            icon={<ShieldAlert className="h-5 w-5" />}
            title="No audit events yet"
            description="Sensitive actions and data exports will appear here automatically."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[840px] text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-3 py-3">Actor</th>
                  <th className="px-3 py-3">Action</th>
                  <th className="px-3 py-3">Entity</th>
                  <th className="px-3 py-3">IP Address</th>
                  <th className="px-4 py-3">Change Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 whitespace-nowrap text-[11px] text-slate-600">
                      {formatDate(log.created_at)}
                    </td>
                    <td className="px-3 py-3">
                      <p className="font-bold text-slate-900">
                        {log.actor_name || "System"}
                      </p>
                      {log.actor_role && (
                        <p className="text-[10px] text-slate-500">
                          {log.actor_role}
                        </p>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-[10px] font-bold text-slate-800">
                        {log.action}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-slate-700">
                      <span className="font-semibold">{log.entity_type}</span>
                      {log.entity_id && (
                        <span className="ml-1 font-mono text-[10px] text-slate-400">
                          {log.entity_id.slice(0, 8)}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-3 font-mono text-[11px] text-slate-500">
                      {log.ip_address || "—"}
                    </td>
                    <td className="px-4 py-3 max-w-[260px]">
                      <code className="block truncate rounded bg-slate-50 px-2 py-1 font-mono text-[10px] text-slate-600">
                        {log.after_json
                          ? JSON.stringify(log.after_json)
                          : log.before_json
                            ? JSON.stringify(log.before_json)
                            : "—"}
                      </code>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
