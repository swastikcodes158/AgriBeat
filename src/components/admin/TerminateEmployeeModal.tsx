"use client";

import { useMemo, useState } from "react";
import { AlertCircle, Loader2, MapPin, UserX, X } from "lucide-react";
import { terminateEmployeeAndTransferVillages } from "@/lib/adminApi";
import { normalizeAccessStatus } from "@/lib/routing";
import type { Employee, VillageBeat } from "@/types/database";

interface TerminateEmployeeModalProps {
  employee: Employee;
  allEmployees: Employee[];
  villages: VillageBeat[];
  onClose: () => void;
  onTerminated: (message: string) => void;
}

export function TerminateEmployeeModal({
  employee,
  allEmployees,
  villages,
  onClose,
  onTerminated,
}: TerminateEmployeeModalProps) {
  const assignedVillages = useMemo(
    () => villages.filter((v) => v.assigned_emp_id === employee.id),
    [employee.id, villages]
  );

  const replacementCandidates = useMemo(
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

  const [replacementId, setReplacementId] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleConfirm() {
    setError(null);
    if (assignedVillages.length > 0 && !replacementId) {
      setError(
        "Please select an active replacement employee to receive the assigned villages."
      );
      return;
    }

    setSubmitting(true);
    try {
      const targetId = replacementId || replacementCandidates[0]?.id;
      const { transferredCount } = await terminateEmployeeAndTransferVillages(
        employee.id,
        assignedVillages.length > 0 && targetId ? targetId : employee.id
      );

      const targetName =
        replacementCandidates.find((r) => r.id === targetId)?.name ??
        "replacement employee";

      const msg =
        assignedVillages.length > 0
          ? `Terminated ${employee.name} and transferred ${transferredCount} village(s) to ${targetName}.`
          : `Terminated ${employee.name}. Login access revoked immediately.`;

      onTerminated(msg);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to terminate employee."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Terminate ${employee.name}`}
        className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-rose-200 bg-rose-50 px-5 py-4">
          <div className="flex items-start gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-900 text-white">
              <UserX className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-rose-950">
                Terminate &amp; Transfer Villages
              </h2>
              <p className="mt-0.5 text-xs text-rose-800">
                {employee.name} ({employee.designation})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1 text-rose-700 hover:bg-rose-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-700">
            This will set <code className="font-mono font-semibold">access_status = &apos;terminated&apos;</code>{" "}
            and <code className="font-mono font-semibold">terminated_at = now()</code>,
            immediately revoking login access. All historical field activities remain
            preserved under <strong>{employee.name}</strong>.
          </div>

          <div className="flex items-center justify-between rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-sky-900">
              <MapPin className="h-4 w-4 text-sky-700" />
              Assigned Villages to Transfer
            </span>
            <span className="rounded-full bg-white px-2.5 py-0.5 font-extrabold text-sky-900 ring-1 ring-sky-200">
              {assignedVillages.length}
            </span>
          </div>

          {assignedVillages.length > 0 && (
            <div>
              <label
                htmlFor="replacement-emp-select"
                className="mb-1 block text-xs font-bold text-slate-800"
              >
                Select Replacement Active Employee *
              </label>
              <select
                id="replacement-emp-select"
                value={replacementId}
                onChange={(e) => setReplacementId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-900 outline-none focus:border-rose-600 focus:ring-2 focus:ring-rose-500/20"
              >
                <option value="">Choose an active MPSR employee...</option>
                {replacementCandidates.map((cand) => (
                  <option key={cand.id} value={cand.id}>
                    {cand.name} ({cand.designation}
                    {cand.territory_name ? ` • ${cand.territory_name}` : ""})
                  </option>
                ))}
              </select>
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="flex-1 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 transition hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleConfirm()}
              disabled={submitting}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-rose-900 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-rose-950 disabled:opacity-60"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <UserX className="h-4 w-4" />
              )}
              <span>{submitting ? "Processing..." : "Confirm Termination"}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
