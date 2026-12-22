"use client";

import { useState, type FormEvent } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  RefreshCw,
  X,
} from "lucide-react";
import {
  MIN_PASSWORD_LENGTH,
  generateEasyStrongPassword,
  setEmployeePassword,
} from "@/lib/auth";
import { formatDate, formatMobile } from "@/lib/routing";
import type { Employee } from "@/types/database";

interface PasswordModalProps {
  mode: "admin_reset" | "self_change";
  employee: Employee;
  actorId: string;
  onClose: () => void;
  onSuccess?: (message: string) => void;
}

export function PasswordModal({
  mode,
  employee,
  actorId,
  onClose,
  onSuccess,
}: PasswordModalProps) {
  const isAdminReset = mode === "admin_reset";

  const [newPassword, setNewPassword] = useState<string>(() =>
    isAdminReset ? generateEasyStrongPassword() : ""
  );
  const [confirmPassword, setConfirmPassword] = useState<string>("");
  const [showPassword, setShowPassword] = useState<boolean>(isAdminReset);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      setError(
        `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`
      );
      return;
    }

    if (!isAdminReset && newPassword !== confirmPassword) {
      setError("Passwords do not match. Please re-enter carefully.");
      return;
    }

    setSubmitting(true);
    const result = await setEmployeePassword(employee.id, newPassword, actorId);
    setSubmitting(false);

    if (!result.ok) {
      setError(result.message);
      return;
    }

    setSaved(true);
    const message = isAdminReset
      ? `Password reset for ${employee.name}. Share the new credentials via WhatsApp.`
      : "Your password has been updated successfully.";
    onSuccess?.(message);
  }

  async function handleCopyWhatsApp() {
    const appUrl =
      typeof window !== "undefined" ? window.location.origin : "AgriBeat";
    const expiryLine = employee.access_expires_at
      ? `\nValid Till: ${formatDate(employee.access_expires_at)}`
      : "";
    const text = `AgriBeat (Limagrain MPSR) Login Credentials\nName: ${employee.name}\nMobile: ${employee.mobile}\nPassword: ${newPassword}${expiryLine}\nOpen App: ${appUrl}`;

    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // Fallback for older Android WebViews
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isAdminReset ? "Reset Employee Password" : "Change Password"}
        className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-emerald-200 bg-gradient-to-r from-emerald-900 to-emerald-700 px-5 py-4 text-white">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/20">
              <KeyRound className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-bold leading-tight">
                {isAdminReset ? "Reset Employee Password" : "Change Password"}
              </h2>
              <p className="mt-0.5 text-xs text-emerald-100">
                {employee.name} • {formatMobile(employee.mobile)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1 text-white/80 transition hover:bg-white/15 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label
                htmlFor="pw-modal-new"
                className="text-xs font-bold text-slate-700"
              >
                New Password (min. 8 characters)
              </label>
              {isAdminReset && (
                <button
                  type="button"
                  onClick={() => {
                    setNewPassword(generateEasyStrongPassword());
                    setSaved(false);
                    setCopied(false);
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 hover:underline"
                >
                  <RefreshCw className="h-3 w-3" />
                  <span>Regenerate</span>
                </button>
              )}
            </div>
            <div className="relative flex items-center">
              <input
                id="pw-modal-new"
                type={showPassword ? "text" : "password"}
                minLength={MIN_PASSWORD_LENGTH}
                value={newPassword}
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  setSaved(false);
                  setError(null);
                }}
                placeholder="At least 8 characters"
                required
                className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-3.5 pr-10 font-mono text-sm font-semibold text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute right-2 rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          {!isAdminReset && (
            <div>
              <label
                htmlFor="pw-modal-confirm"
                className="mb-1.5 block text-xs font-bold text-slate-700"
              >
                Confirm New Password
              </label>
              <input
                id="pw-modal-confirm"
                type={showPassword ? "text" : "password"}
                minLength={MIN_PASSWORD_LENGTH}
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  setError(null);
                }}
                placeholder="Re-enter new password"
                required
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
              />
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <span>{error}</span>
            </div>
          )}

          {saved && (
            <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-900">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
              <span>
                {isAdminReset
                  ? "Password saved! Copy the credentials below and send via WhatsApp."
                  : "Your password has been changed successfully."}
              </span>
            </div>
          )}

          {isAdminReset && (
            <button
              type="button"
              onClick={() => void handleCopyWhatsApp()}
              disabled={newPassword.length < MIN_PASSWORD_LENGTH}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-900 transition hover:bg-emerald-100 disabled:opacity-50"
            >
              {copied ? (
                <>
                  <Check className="h-4 w-4 text-emerald-700" />
                  <span>Copied for WhatsApp!</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4 text-emerald-700" />
                  <span>Copy Credentials for WhatsApp</span>
                </>
              )}
            </button>
          )}

          <div className="flex gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 transition hover:bg-slate-50"
            >
              {saved ? "Done" : "Cancel"}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-emerald-800 disabled:opacity-60"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <KeyRound className="h-3.5 w-3.5" />
              )}
              <span>{submitting ? "Saving..." : "Save Password"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
