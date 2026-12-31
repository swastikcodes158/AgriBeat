"use client";

import { useMemo, useState } from "react";
import { Phone, Search, Sprout, Users } from "lucide-react";
import { formatDate } from "@/lib/routing";
import { formatDistrictVillageLabel } from "@/lib/villageSort";
import { EmptyState } from "@/components/ui/EmptyState";
import { TableSkeleton } from "@/components/ui/Skeleton";
import type { Activity, VillageBeat } from "@/types/database";

interface PresaPosaAttendeesTabProps {
  activities: Activity[];
  villages: VillageBeat[];
  loading: boolean;
}

interface AttendeeRow {
  key: string;
  farmerName: string;
  mobile: string;
  category: "PRESA" | "POSA";
  meetingType: string;
  villageLabel: string;
  activityDate: string;
}

export function PresaPosaAttendeesTab({
  activities,
  villages,
  loading,
}: PresaPosaAttendeesTabProps) {
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState<"ALL" | "PRESA" | "POSA">("ALL");

  const villageById = useMemo(
    () => new Map(villages.map((v) => [v.id, v])),
    [villages]
  );

  const attendees = useMemo<AttendeeRow[]>(() => {
    const out: AttendeeRow[] = [];
    for (const act of activities) {
      const typeUpper = String(act.activity_type ?? "").toUpperCase();
      const subUpper = String(act.sub_type ?? "").toUpperCase();
      const isPresa = typeUpper.includes("PRESA") || subUpper.includes("PRESA");
      const isPosa = typeUpper.includes("POSA") || subUpper.includes("POSA");
      if (!isPresa && !isPosa) continue;

      const category: "PRESA" | "POSA" = isPresa ? "PRESA" : "POSA";
      const rawJson =
        act.custom_responses_json &&
        typeof act.custom_responses_json === "object" &&
        !Array.isArray(act.custom_responses_json)
          ? (act.custom_responses_json as Record<string, unknown>)
          : {};

      const meetingType = String(
        rawJson.meeting_type ?? act.sub_type ?? act.activity_type ?? "Meeting"
      ).trim();
      const v = act.village_id ? villageById.get(act.village_id) : undefined;
      const villageLabel = v ? formatDistrictVillageLabel(v) : "—";
      const activityDate = String(act.activity_date ?? act.created_at ?? "").slice(
        0,
        10
      );

      const hostName = String(rawJson.host_farmer_name ?? "").trim();
      const hostMobile = String(rawJson.host_farmer_mobile ?? "").trim();
      const mobilesRaw = rawJson.farmer_mobiles;
      const mobiles = Array.isArray(mobilesRaw)
        ? mobilesRaw.map((m) => String(m ?? "").trim()).filter(Boolean)
        : [];

      if (hostMobile || hostName) {
        out.push({
          key: `${act.id}-host`,
          farmerName: hostName || "Host Farmer",
          mobile: hostMobile || act.subject_mobile || "—",
          category,
          meetingType,
          villageLabel,
          activityDate,
        });
      }

      for (let i = 0; i < mobiles.length; i += 1) {
        const mob = mobiles[i];
        if (mob === hostMobile) continue;
        out.push({
          key: `${act.id}-${mob}-${i}`,
          farmerName: `Attendee #${i + 1}`,
          mobile: mob,
          category,
          meetingType,
          villageLabel,
          activityDate,
        });
      }

      if (!hostMobile && !hostName && mobiles.length === 0 && act.subject_mobile) {
        out.push({
          key: `${act.id}-subj`,
          farmerName: "Farmer",
          mobile: act.subject_mobile,
          category,
          meetingType,
          villageLabel,
          activityDate,
        });
      }
    }

    return out.sort((a, b) => b.activityDate.localeCompare(a.activityDate));
  }, [activities, villageById]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return attendees.filter((row) => {
      if (catFilter !== "ALL" && row.category !== catFilter) return false;
      if (!q) return true;
      return (
        row.farmerName.toLowerCase().includes(q) ||
        row.mobile.toLowerCase().includes(q) ||
        row.meetingType.toLowerCase().includes(q) ||
        row.villageLabel.toLowerCase().includes(q)
      );
    });
  }, [attendees, catFilter, search]);

  return (
    <div className="space-y-4">
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/85 bg-white p-4 shadow-sm">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
            <Users className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-extrabold text-slate-900">
                PRESA / POSA Attended Farmers
              </h2>
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold tabular-nums text-amber-900">
                {filtered.length}
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              Farmers captured across PRESA &amp; POSA meetings with Attended Farmer Mobile Number
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl bg-slate-100 p-1">
            {(["ALL", "PRESA", "POSA"] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCatFilter(cat)}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  catFilter === cat
                    ? "bg-emerald-700 text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="relative min-w-[200px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, mobile, village..."
              className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2 pl-8 pr-3 text-xs font-medium text-slate-900 outline-none focus:border-emerald-600 focus:bg-white"
            />
          </div>
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-200/85 bg-white shadow-sm">
        {loading ? (
          <TableSkeleton rows={6} cols={6} />
        ) : filtered.length === 0 ? (
          <EmptyState
            compact
            icon={<Sprout className="h-5 w-5" />}
            title="No PRESA / POSA attendees recorded"
            description="When field teams submit PRESA or POSA meetings with Attended Farmer Mobile Numbers, they appear here."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Farmer Name</th>
                  <th className="px-3 py-3">Attended Farmer Mobile Number</th>
                  <th className="px-3 py-3">Category</th>
                  <th className="px-3 py-3">Meeting Type</th>
                  <th className="px-3 py-3">Village</th>
                  <th className="px-4 py-3 text-right">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((row) => (
                  <tr key={row.key} className="hover:bg-emerald-50/35">
                    <td className="px-4 py-3 font-bold text-slate-900">
                      {row.farmerName}
                    </td>
                    <td className="px-3 py-3">
                      {row.mobile !== "—" ? (
                        <a
                          href={`tel:${row.mobile}`}
                          className="inline-flex items-center gap-1 font-mono font-bold text-emerald-800 hover:underline"
                        >
                          <Phone className="h-3 w-3" />
                          {row.mobile}
                        </a>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                          row.category === "PRESA"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-amber-100 text-amber-900"
                        }`}
                      >
                        {row.category}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-slate-700">
                      {row.meetingType}
                    </td>
                    <td className="px-3 py-3 text-slate-700">
                      {row.villageLabel}
                    </td>
                    <td className="px-4 py-3 text-right text-slate-600">
                      {row.activityDate ? formatDate(row.activityDate) : "—"}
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
