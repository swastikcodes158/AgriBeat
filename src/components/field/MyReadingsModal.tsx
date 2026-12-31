"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertOctagon,
  Calendar,
  Gauge,
  Loader2,
  ShoppingCart,
  X,
} from "lucide-react";
import { fetchWithTimeout } from "@/lib/fetchWithTimeout";
import { StagedModal } from "@/components/ui/StagedModal";
import type { Lang } from "@/lib/i18n";
import type {
  Activity as ActivityRow,
  ProductComplaint,
  SalesOrder,
  TravelLog,
} from "@/types/database";

interface MyReadingsModalProps {
  open: boolean;
  empId: string;
  lang: Lang;
  onClose: () => void;
}

interface DayBucket {
  date: string;
  travelLogs: TravelLog[];
  activitiesCount: number;
  complaints: ProductComplaint[];
  ordersCount: number;
}

function getComplaintStatusBadge(status: string): { label: string; cls: string } {
  switch (status) {
    case "resolved":
      return { label: "Resolved", cls: "bg-emerald-100 text-emerald-800" };
    case "in_review":
      return { label: "In Review", cls: "bg-sky-100 text-sky-800" };
    case "rejected":
      return { label: "Rejected", cls: "bg-rose-100 text-rose-800" };
    default:
      return { label: "Open", cls: "bg-amber-100 text-amber-900" };
  }
}

export function MyReadingsModal({
  open,
  empId,
  lang,
  onClose,
}: MyReadingsModalProps) {
  const isHi = lang === "hi";
  const [loading, setLoading] = useState(true);
  const [travelLogs, setTravelLogs] = useState<TravelLog[]>([]);
  const [activities, setActivities] = useState<ActivityRow[]>([]);
  const [complaints, setComplaints] = useState<ProductComplaint[]>([]);
  const [orders, setOrders] = useState<SalesOrder[]>([]);
  const [view, setView] = useState<"daywise" | "complaints">("daywise");

  useEffect(() => {
    if (!open) return;
    let active = true;
    const t = window.setTimeout(() => {
      if (!active) return;
      setLoading(true);
      void Promise.allSettled([
        fetchWithTimeout("/api/travel-logs", {
          method: "GET",
          cache: "no-store",
          credentials: "same-origin",
        }).then((r) => (r.ok ? r.json() : null)),
        fetchWithTimeout("/api/activities", {
          method: "GET",
          cache: "no-store",
          credentials: "same-origin",
        }).then((r) => (r.ok ? r.json() : null)),
        fetchWithTimeout("/api/complaints", {
          method: "GET",
          cache: "no-store",
          credentials: "same-origin",
        }).then((r) => (r.ok ? r.json() : null)),
        fetchWithTimeout("/api/sales-orders", {
          method: "GET",
          cache: "no-store",
          credentials: "same-origin",
        }).then((r) => (r.ok ? r.json() : null)),
      ])
        .then(([trRes, actRes, cmpRes, ordRes]) => {
          if (!active) return;
          if (trRes.status === "fulfilled" && trRes.value) {
            const list = (trRes.value as { logs?: TravelLog[] }).logs ?? [];
            setTravelLogs(list.filter((l) => l.emp_id === empId));
          }
          if (actRes.status === "fulfilled" && actRes.value) {
            const list =
              (actRes.value as { activities?: ActivityRow[] }).activities ?? [];
            setActivities(list.filter((a) => a.emp_id === empId));
          }
          if (cmpRes.status === "fulfilled" && cmpRes.value) {
            const list =
              (cmpRes.value as { complaints?: ProductComplaint[] }).complaints ??
              [];
            setComplaints(list.filter((c) => c.emp_id === empId));
          }
          if (ordRes.status === "fulfilled" && ordRes.value) {
            const list = (ordRes.value as { orders?: SalesOrder[] }).orders ?? [];
            setOrders(list.filter((o) => o.created_by === empId));
          }
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 0);

    return () => {
      active = false;
      window.clearTimeout(t);
    };
  }, [empId, open]);

  const dayBuckets = useMemo<DayBucket[]>(() => {
    const map = new Map<string, DayBucket>();
    const ensure = (dateKey: string) => {
      const k = dateKey.slice(0, 10) || "Unknown";
      let b = map.get(k);
      if (!b) {
        b = {
          date: k,
          travelLogs: [],
          activitiesCount: 0,
          complaints: [],
          ordersCount: 0,
        };
        map.set(k, b);
      }
      return b;
    };

    for (const l of travelLogs) {
      ensure(l.log_date || l.started_at || "").travelLogs.push(l);
    }
    for (const a of activities) {
      ensure(a.activity_date || a.created_at || "").activitiesCount += 1;
    }
    for (const c of complaints) {
      ensure(c.created_at || "").complaints.push(c);
    }
    for (const o of orders) {
      ensure(o.created_at || "").ordersCount += 1;
    }

    return Array.from(map.values()).sort((a, b) =>
      b.date.localeCompare(a.date)
    );
  }, [activities, complaints, orders, travelLogs]);

  return (
    <StagedModal
      open={open}
      onClose={onClose}
      ariaLabel="My Readings and Day-Wise Log"
      variant="bottom-sheet"
      maxWidthClass="max-w-[430px]"
    >
      <div className="flex items-center justify-between bg-gradient-to-r from-emerald-900 to-emerald-700 px-4 py-3.5 text-white">
        <div className="flex items-center gap-2">
          <Calendar className="h-4 w-4 text-emerald-200" />
          <h3 className="text-sm font-extrabold">
            {isHi
              ? "मेरी रीडिंग और दिन-वार लॉग"
              : "My Readings & Day-Wise Log"}
          </h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="rounded-lg p-1 text-white/80 hover:bg-white/15"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Toggle: Day-Wise Log | My Complaints Status */}
      <div className="border-b border-slate-100 bg-slate-50 px-3.5 py-2.5">
        <div className="grid grid-cols-2 rounded-xl bg-white p-1 ring-1 ring-slate-200">
          <button
            type="button"
            onClick={() => setView("daywise")}
            className={`min-h-[36px] rounded-lg text-xs font-bold transition ${
              view === "daywise"
                ? "bg-emerald-700 text-white"
                : "text-slate-600"
            }`}
          >
            {isHi ? "दिन-वार लॉग" : "Day-Wise Log"}
          </button>
          <button
            type="button"
            onClick={() => setView("complaints")}
            className={`min-h-[36px] rounded-lg text-xs font-bold transition ${
              view === "complaints"
                ? "bg-rose-700 text-white"
                : "text-slate-600"
            }`}
          >
            {isHi
              ? `शिकायत स्थिति (${complaints.length})`
              : `Complaints (${complaints.length})`}
          </button>
        </div>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto p-3.5">
        {loading ? (
          <div className="flex flex-col items-center py-12 text-xs text-slate-500">
            <Loader2 className="mb-2 h-6 w-6 animate-spin text-emerald-700" />
            <span>{isHi ? "डेटा लोड हो रहा है..." : "Loading logs..."}</span>
          </div>
        ) : view === "daywise" ? (
          dayBuckets.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
              {isHi
                ? "अभी कोई रीडिंग या गतिविधि दर्ज नहीं है।"
                : "No readings or activities logged yet."}
            </p>
          ) : (
            dayBuckets.map((bucket) => (
              <article
                key={bucket.date}
                className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs"
              >
                <div className="flex items-center justify-between border-b border-slate-100 bg-emerald-50/70 px-3 py-2">
                  <span className="font-mono text-xs font-extrabold text-emerald-950">
                    {bucket.date}
                  </span>
                  <div className="flex items-center gap-1.5 text-[10px] font-bold">
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-white px-2 py-0.5 text-emerald-800 ring-1 ring-emerald-200">
                      <Activity className="h-2.5 w-2.5" />
                      {bucket.activitiesCount}
                    </span>
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-white px-2 py-0.5 text-sky-800 ring-1 ring-sky-200">
                      <ShoppingCart className="h-2.5 w-2.5" />
                      {bucket.ordersCount}
                    </span>
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-white px-2 py-0.5 text-rose-800 ring-1 ring-rose-200">
                      <AlertOctagon className="h-2.5 w-2.5" />
                      {bucket.complaints.length}
                    </span>
                  </div>
                </div>

                <div className="space-y-2 p-3 text-xs">
                  {bucket.travelLogs.length > 0 ? (
                    bucket.travelLogs.map((log) => (
                      <div
                        key={log.id}
                        className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-2.5 py-2"
                      >
                        <div className="flex items-center gap-1.5 text-slate-700">
                          <Gauge className="h-3.5 w-3.5 text-emerald-700" />
                          <span className="font-mono text-[11px] font-bold">
                            {log.start_odometer} →{" "}
                            {log.end_odometer !== null &&
                            log.end_odometer !== undefined
                              ? log.end_odometer
                              : "Open"}
                          </span>
                        </div>
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-mono text-[10px] font-extrabold text-emerald-900">
                          {log.distance_km !== null &&
                          log.distance_km !== undefined
                            ? `${log.distance_km} km`
                            : "In Progress"}
                        </span>
                      </div>
                    ))
                  ) : (
                    <p className="text-[11px] text-slate-400">
                      {isHi ? "ओडोमीटर लॉग नहीं" : "No odometer reading"}
                    </p>
                  )}
                </div>
              </article>
            ))
          )
        ) : complaints.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
            {isHi
              ? "आपने अभी कोई शिकायत दर्ज नहीं की है।"
              : "You have not submitted any complaints yet."}
          </p>
        ) : (
          complaints.map((c) => {
            const st = getComplaintStatusBadge(c.status);
            return (
              <article
                key={c.id}
                className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3 text-xs shadow-2xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-bold text-slate-900">
                      {c.product_name}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {String(c.subdivision).replace(/_/g, " ")} • Batch{" "}
                      <span className="font-mono">{c.batch_number}</span>
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${st.cls}`}
                  >
                    {st.label}
                  </span>
                </div>

                {(c.packets_purchased !== undefined &&
                  c.packets_purchased !== null) && (
                  <p className="text-[11px] font-medium text-slate-700">
                    {isHi ? "पैकेट" : "Packets"}:{" "}
                    <strong>{c.packets_with_complaint ?? 0}</strong> /{" "}
                    {c.packets_purchased}
                  </p>
                )}

                {c.admin_notes && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-2 text-[11px] text-slate-800">
                    <p className="font-bold text-slate-600">
                      {isHi ? "एडमिन टिप्पणी:" : "Reviewer Remarks:"}
                    </p>
                    <p className="mt-0.5">{c.admin_notes}</p>
                  </div>
                )}
              </article>
            );
          })
        )}
      </div>
    </StagedModal>
  );
}
