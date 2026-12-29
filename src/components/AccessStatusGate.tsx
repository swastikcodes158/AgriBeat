"use client";

import {
  Clock,
  ShieldBan,
  CalendarX2,
  AlertCircle,
  RefreshCw,
  ArrowLeft,
  Info,
} from "lucide-react";
import type { Employee } from "@/types/database";
import {
  formatDate,
  formatEmploymentType,
  formatMobile,
  getStatusBadgeClasses,
  normalizeAccessStatus,
} from "@/lib/routing";

interface AccessStatusGateProps {
  employee: Employee;
  rpcWarning?: string;
  onBack: () => void;
  onRefresh?: () => void;
  refreshing?: boolean;
  justRegistered?: boolean;
}

const GATE_COPY: Record<
  string,
  {
    title: string;
    description: string;
    accent: string;
    iconBg: string;
    icon: typeof Clock;
  }
> = {
  pending: {
    title: "Pending Approval",
    description:
      "Your AgriBeat access request has been recorded and is waiting for approval from your Zonal Head / Admin.",
    accent: "border-amber-200 bg-amber-50/70",
    iconBg: "bg-amber-100 text-amber-700 ring-amber-50",
    icon: Clock,
  },
  rejected: {
    title: "Request Rejected",
    description:
      "Your access request was rejected by the administrator. Contact your manager or Zonal Head if you believe this was a mistake.",
    accent: "border-rose-200 bg-rose-50/70",
    iconBg: "bg-rose-100 text-rose-700 ring-rose-50",
    icon: ShieldBan,
  },
  blocked: {
    title: "Access Blocked",
    description:
      "Your account has been blocked by the administrator. Please contact your Zonal Head / Admin to restore access.",
    accent: "border-red-200 bg-red-50/70",
    iconBg: "bg-red-100 text-red-700 ring-red-50",
    icon: ShieldBan,
  },
  terminated: {
    title: "Account Terminated",
    description:
      "This employee account has been terminated and login access is permanently revoked. All historical field records remain preserved under this employee's name.",
    accent: "border-rose-300 bg-rose-50/90",
    iconBg: "bg-rose-900 text-white ring-rose-100",
    icon: ShieldBan,
  },
  expired: {
    title: "Temporary Access Expired",
    description:
      "Your 1-month temporary access window has expired. Request renewal from your Zonal Head / Admin to continue logging field activities.",
    accent: "border-orange-200 bg-orange-50/70",
    iconBg: "bg-orange-100 text-orange-700 ring-orange-50",
    icon: CalendarX2,
  },
  inactive: {
    title: "Access Unavailable",
    description:
      "Your account is not currently active. Please reach out to your Zonal Head / Admin for assistance.",
    accent: "border-slate-200 bg-slate-50",
    iconBg: "bg-slate-200 text-slate-700 ring-slate-100",
    icon: AlertCircle,
  },
};

export function AccessStatusGate({
  employee,
  rpcWarning,
  onBack,
  onRefresh,
  refreshing = false,
  justRegistered = false,
}: AccessStatusGateProps) {
  const statusKey = normalizeAccessStatus(employee.access_status);
  const config = GATE_COPY[statusKey] ?? GATE_COPY.inactive;
  const Icon = config.icon;

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xl shadow-emerald-950/5">
      <div className={`border-b p-6 text-center ${config.accent}`}>
        <div
          className={`mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full ring-8 ${config.iconBg}`}
        >
          <Icon className="h-7 w-7" />
        </div>
        <span
          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${getStatusBadgeClasses(
            employee.access_status
          )}`}
        >
          {employee.access_status || "inactive"}
        </span>
        <h2 className="mt-2 text-xl font-bold text-slate-900">{config.title}</h2>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
          {justRegistered
            ? "Registration submitted successfully! Your profile is saved with access_status = 'pending' and awaits Zonal Head approval."
            : config.description}
        </p>
        {statusKey === "rejected" && employee.rejection_reason && (
          <p className="mt-2 rounded-lg border border-rose-200 bg-white/80 px-3 py-2 text-xs font-medium text-rose-900">
            <strong>Reason:</strong> {employee.rejection_reason}
          </p>
        )}
      </div>

      <div className="space-y-4 p-6">
        <dl className="divide-y divide-slate-100 rounded-xl border border-slate-100 bg-slate-50/70 text-sm">
          <div className="flex items-center justify-between px-4 py-2.5">
            <dt className="text-slate-500">Name</dt>
            <dd className="font-semibold text-slate-900">{employee.name}</dd>
          </div>
          <div className="flex items-center justify-between px-4 py-2.5">
            <dt className="text-slate-500">Mobile</dt>
            <dd className="font-mono text-slate-900">
              {formatMobile(employee.mobile)}
            </dd>
          </div>
          <div className="flex items-center justify-between px-4 py-2.5">
            <dt className="text-slate-500">Designation</dt>
            <dd className="font-medium text-slate-900">{employee.designation}</dd>
          </div>
          <div className="flex items-center justify-between px-4 py-2.5">
            <dt className="text-slate-500">Region</dt>
            <dd className="font-medium text-slate-900">{employee.region_name}</dd>
          </div>
          <div className="flex items-center justify-between px-4 py-2.5">
            <dt className="text-slate-500">Employment Type</dt>
            <dd className="font-medium text-slate-900">
              {formatEmploymentType(employee.employment_type)}
            </dd>
          </div>
          {employee.access_expires_at && (
            <div className="flex items-center justify-between px-4 py-2.5">
              <dt className="text-slate-500">Access Expiry</dt>
              <dd className="font-medium text-slate-900">
                {formatDate(employee.access_expires_at)}
              </dd>
            </div>
          )}
        </dl>

        {rpcWarning && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
            <span>{rpcWarning}</span>
          </div>
        )}

        <div className="flex flex-col gap-2.5 sm:flex-row">
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={refreshing}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-3 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
              <span>{refreshing ? "Checking..." : "Check Status Again"}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onBack}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Login</span>
          </button>
        </div>
      </div>
    </div>
  );
}
