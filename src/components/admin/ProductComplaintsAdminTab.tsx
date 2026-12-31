"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  AlertOctagon,
  AlertTriangle,
  Camera,
  CheckCircle2,
  ClipboardList,
  Loader2,
  RefreshCw,
  X,
} from "lucide-react";
import { fetchWithTimeout } from "@/lib/fetchWithTimeout";
import { formatDate } from "@/lib/routing";
import { EmptyState } from "@/components/ui/EmptyState";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { StagedModal } from "@/components/ui/StagedModal";
import type { ComplaintSubdivision, ProductComplaint } from "@/types/database";

type ComplaintStatusFilter =
  | "all"
  | "open"
  | "in_review"
  | "resolved"
  | "rejected";
type SubdivisionFilter = "ALL" | ComplaintSubdivision;

interface EnrichedComplaint extends ProductComplaint {
  employee_name?: string | null;
  employee_role?: string | null;
}

const SUBDIVISION_LABELS: Record<ComplaintSubdivision, string> = {
  germination: "Germination",
  vigour: "Vigour",
  physical_purity: "Physical Purity",
  crop_performance: "Crop Performance",
  other: "Other",
};

function getSubdivisionLabel(value: string): string {
  return (SUBDIVISION_LABELS as Record<string, string>)[value] ?? value;
}

const SUBDIVISION_FILTERS: Array<{ value: SubdivisionFilter; label: string }> = [
  { value: "ALL", label: "All Subdivisions" },
  { value: "germination", label: "Germination" },
  { value: "vigour", label: "Vigour" },
  { value: "physical_purity", label: "Physical Purity" },
  { value: "crop_performance", label: "Crop Performance" },
  { value: "other", label: "Other" },
];

const STATUS_FILTERS: Array<{ value: ComplaintStatusFilter; label: string }> = [
  { value: "all", label: "All Status" },
  { value: "open", label: "Open" },
  { value: "in_review", label: "In Review" },
  { value: "resolved", label: "Resolved" },
  { value: "rejected", label: "Rejected" },
];

function getComplaintStatusClass(status: string): string {
  switch (status) {
    case "resolved":
      return "bg-emerald-100 text-emerald-800 border-emerald-200";
    case "in_review":
      return "bg-sky-100 text-sky-800 border-sky-200";
    case "rejected":
      return "bg-rose-100 text-rose-800 border-rose-200";
    default:
      return "bg-amber-100 text-amber-900 border-amber-200";
  }
}

function formatStatusLabel(status: string): string {
  return status.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export function ProductComplaintsAdminTab({
  canReview = true,
}: {
  canReview?: boolean;
}) {
  const [complaints, setComplaints] = useState<EnrichedComplaint[]>([]);
  const [available, setAvailable] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [subdivisionFilter, setSubdivisionFilter] =
    useState<SubdivisionFilter>("ALL");
  const [statusFilter, setStatusFilter] =
    useState<ComplaintStatusFilter>("all");

  const [reviewing, setReviewing] = useState<EnrichedComplaint | null>(null);
  const [reviewStatus, setReviewStatus] = useState<
    "open" | "in_review" | "resolved" | "rejected"
  >("in_review");
  const [reviewNotes, setReviewNotes] = useState("");
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);

  const loadComplaints = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchWithTimeout("/api/complaints", {
        method: "GET",
        cache: "no-store",
        credentials: "same-origin",
      });
      const data = (await res.json().catch(() => null)) as {
        complaints?: EnrichedComplaint[];
        tablesAvailable?: boolean;
        message?: string;
        error?: string;
      } | null;
      if (!res.ok) {
        throw new Error(data?.error || `HTTP ${res.status}`);
      }
      setAvailable(data?.tablesAvailable !== false);
      setComplaints(Array.isArray(data?.complaints) ? data.complaints : []);
      if (data?.tablesAvailable === false && data?.message) {
        setError(data.message);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load product complaints."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => void loadComplaints(), 0);
    return () => window.clearTimeout(t);
  }, [loadComplaints]);

  const filteredComplaints = useMemo(
    () =>
      complaints.filter((c) => {
        if (subdivisionFilter !== "ALL" && c.subdivision !== subdivisionFilter) {
          return false;
        }
        if (statusFilter !== "all" && c.status !== statusFilter) {
          return false;
        }
        return true;
      }),
    [complaints, statusFilter, subdivisionFilter]
  );

  function openReview(c: EnrichedComplaint) {
    setReviewing(c);
    const current =
      c.status === "open" ||
      c.status === "in_review" ||
      c.status === "resolved" ||
      c.status === "rejected"
        ? c.status
        : "in_review";
    setReviewStatus(current === "open" ? "in_review" : current);
    setReviewNotes(c.admin_notes ?? "");
    setReviewError(null);
  }

  async function handleSubmitReview(e: FormEvent) {
    e.preventDefault();
    if (!reviewing) return;
    setReviewBusy(true);
    setReviewError(null);
    try {
      const res = await fetchWithTimeout(`/api/complaints/${reviewing.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          status: reviewStatus,
          admin_notes: reviewNotes.trim() || null,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        complaint?: ProductComplaint;
        error?: string;
      } | null;
      if (!res.ok || !data?.complaint) {
        throw new Error(data?.error || `HTTP ${res.status}`);
      }
      setComplaints((prev) =>
        prev.map((row) =>
          row.id === reviewing.id ? { ...row, ...data.complaint } : row
        )
      );
      setReviewing(null);
    } catch (err) {
      setReviewError(
        err instanceof Error ? err.message : "Failed to save review."
      );
    } finally {
      setReviewBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/85 bg-white p-4 shadow-sm">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-50 text-rose-700">
            <AlertOctagon className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-extrabold text-slate-900">
                Product Complaints
              </h2>
              <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-bold tabular-nums text-rose-900">
                {complaints.length}
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              Quality issues logged across germination, vigour, physical purity, crop performance &amp; other
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void loadComplaints()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          <span>Refresh</span>
        </button>
      </section>

      <section className="space-y-2.5 rounded-2xl border border-slate-200/85 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-1.5">
          {SUBDIVISION_FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              onClick={() => setSubdivisionFilter(f.value)}
              className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${
                subdivisionFilter === f.value
                  ? "bg-rose-700 text-white shadow-2xs"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5">
          {STATUS_FILTERS.map((s) => (
            <button
              key={s.value}
              type="button"
              onClick={() => setStatusFilter(s.value)}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                statusFilter === s.value
                  ? "bg-slate-900 text-white"
                  : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </section>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-medium text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <span>{error}</span>
        </div>
      )}

      <section className="overflow-hidden rounded-2xl border border-slate-200/85 bg-white shadow-sm">
        {loading ? (
          <TableSkeleton rows={5} cols={6} />
        ) : !available ? (
          <EmptyState
            compact
            icon={<AlertOctagon className="h-5 w-5" />}
            title="Product Complaints migration pending"
            description="Run supabase/wave4_travel_complaints_visibility.sql in your Supabase SQL Editor to enable complaints."
          />
        ) : filteredComplaints.length === 0 ? (
          <EmptyState
            compact
            icon={<ClipboardList className="h-5 w-5" />}
            title="No complaints found"
            description="No product complaints match the selected subdivision or status filters."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Date / Reporter</th>
                  <th className="px-3 py-3">Subdivision</th>
                  <th className="px-3 py-3">Product &amp; Batch</th>
                  <th className="px-3 py-3">Farmer / Distributor</th>
                  <th className="px-3 py-3 text-center">Proof</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredComplaints.map((c) => (
                  <tr key={c.id} className="hover:bg-rose-50/25">
                    <td className="px-4 py-3">
                      <p className="font-bold text-slate-900">
                        {c.employee_name || "Employee"}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {c.employee_role ? `${c.employee_role} • ` : ""}
                        {formatDate(c.created_at)}
                      </p>
                    </td>
                    <td className="px-3 py-3">
                      <span className="inline-flex rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-800 ring-1 ring-rose-200">
                        {getSubdivisionLabel(c.subdivision)}
                      </span>
                      {c.subdivision === "other" && c.other_reason && (
                        <p className="mt-1 max-w-[180px] truncate text-[11px] text-slate-600">
                          {c.other_reason}
                        </p>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <p className="font-bold text-slate-900">
                        {c.product_name}
                      </p>
                      <p className="font-mono text-[11px] text-slate-500">
                        Batch: {c.batch_number}
                      </p>
                      {c.packets_purchased !== undefined &&
                        c.packets_purchased !== null && (
                          <p className="text-[10px] font-bold text-rose-800">
                            Pkts: {c.packets_with_complaint ?? 0} /{" "}
                            {c.packets_purchased}
                          </p>
                        )}
                    </td>
                    <td className="px-3 py-3 text-slate-700">
                      {c.farmer_name && (
                        <p className="font-medium">F: {c.farmer_name}</p>
                      )}
                      {c.distributor_name && (
                        <p className="text-[11px] text-slate-500">
                          D: {c.distributor_name}
                        </p>
                      )}
                      {!c.farmer_name && !c.distributor_name && (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-center">
                      {Array.isArray(c.photo_urls) && c.photo_urls.length > 0 ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                          <Camera className="h-3 w-3" />
                          {c.photo_urls.length}
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <span
                        className={`inline-flex min-w-[84px] items-center justify-center rounded-full border px-2 py-0.5 text-[10px] font-bold ${getComplaintStatusClass(
                          c.status
                        )}`}
                      >
                        {formatStatusLabel(c.status)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {canReview ? (
                        <button
                          type="button"
                          onClick={() => openReview(c)}
                          className="rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-bold text-white transition hover:bg-slate-800"
                        >
                          Review
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-400">
                          View only
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <StagedModal
        open={Boolean(reviewing)}
        onClose={() => setReviewing(null)}
        ariaLabel="Review product complaint"
        maxWidthClass="max-w-lg"
      >
        {reviewing && (
          <form onSubmit={(e) => void handleSubmitReview(e)} className="p-5">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  Review Product Complaint
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  {reviewing.product_name} • Batch{" "}
                  <span className="font-mono font-semibold">
                    {reviewing.batch_number}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReviewing(null)}
                aria-label="Close"
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-slate-600">Subdivision</span>
                <span className="rounded-full bg-rose-100 px-2.5 py-0.5 font-bold text-rose-900">
                  {getSubdivisionLabel(reviewing.subdivision)}
                </span>
              </div>
              {reviewing.farmer_name && (
                <div>
                  <p className="font-semibold text-slate-600">Farmer</p>
                  <p className="mt-0.5 text-slate-900">{reviewing.farmer_name}</p>
                </div>
              )}
              {reviewing.packets_purchased !== undefined &&
                reviewing.packets_purchased !== null && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-600">
                      Packets (Complaint / Purchased)
                    </span>
                    <span className="font-bold tabular-nums text-rose-800">
                      {reviewing.packets_with_complaint ?? 0} /{" "}
                      {reviewing.packets_purchased}
                    </span>
                  </div>
                )}
              {reviewing.distributor_name && (
                <div>
                  <p className="font-semibold text-slate-600">Distributor</p>
                  <p className="mt-0.5 text-slate-900">
                    {reviewing.distributor_name}
                  </p>
                </div>
              )}
              {reviewing.other_reason && (
                <div>
                  <p className="font-semibold text-slate-600">Other Reason</p>
                  <p className="mt-0.5 text-slate-900">{reviewing.other_reason}</p>
                </div>
              )}
              {reviewing.remarks && (
                <div>
                  <p className="font-semibold text-slate-600">Field Remarks</p>
                  <p className="mt-0.5 text-slate-900">{reviewing.remarks}</p>
                </div>
              )}
              {Array.isArray(reviewing.photo_urls) &&
                reviewing.photo_urls.length > 0 && (
                  <div className="space-y-1.5 border-t border-slate-200 pt-2">
                    <p className="font-semibold text-slate-600">
                      Private Proof Photos (5-min Signed Links)
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {reviewing.photo_urls.map((path, idx) => (
                        <button
                          key={path}
                          type="button"
                          onClick={() => {
                            void fetchWithTimeout("/api/uploads/signed-url", {
                              method: "POST",
                              credentials: "same-origin",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ path }),
                            })
                              .then((r) => r.json())
                              .then((d: { signedUrl?: string }) => {
                                if (d?.signedUrl) {
                                  window.open(
                                    d.signedUrl,
                                    "_blank",
                                    "noopener,noreferrer"
                                  );
                                }
                              })
                              .catch(() => {});
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-800 hover:bg-slate-100"
                        >
                          <Camera className="h-3 w-3 text-rose-700" />
                          <span>View Proof #{idx + 1}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
            </div>

            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Review Status
                </label>
                <select
                  value={reviewStatus}
                  onChange={(e) =>
                    setReviewStatus(
                      e.target.value as
                        | "open"
                        | "in_review"
                        | "resolved"
                        | "rejected"
                    )
                  }
                  className="min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-900 outline-none focus:border-emerald-600"
                >
                  <option value="open">Open</option>
                  <option value="in_review">In Review</option>
                  <option value="resolved">Resolved</option>
                  <option value="rejected">Rejected</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Admin Resolution Notes
                </label>
                <textarea
                  rows={3}
                  value={reviewNotes}
                  onChange={(e) => setReviewNotes(e.target.value)}
                  placeholder="Enter QA follow-up, replacement details, or reason..."
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-emerald-600"
                />
              </div>

              {reviewError && (
                <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800">
                  {reviewError}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setReviewing(null)}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={reviewBusy}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
                >
                  {reviewBusy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  )}
                  <span>Save Review</span>
                </button>
              </div>
            </div>
          </form>
        )}
      </StagedModal>
    </div>
  );
}
