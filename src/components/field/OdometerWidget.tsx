"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Gauge,
  Loader2,
  LogIn,
  LogOut,
  X,
} from "lucide-react";
import { fetchWithTimeout } from "@/lib/fetchWithTimeout";
import { generateIdempotencyKey } from "@/lib/idempotency";
import {
  blockNegativeKeyDown,
  clampNonNegativeString,
} from "@/lib/numberInput";
import { isLikelyNetworkError } from "@/lib/offlineCache";
import { idbEnqueueSubmission } from "@/lib/offlineDb";
import { compressPhotoProof } from "@/lib/photoCompress";
import { StagedModal } from "@/components/ui/StagedModal";
import type { Lang } from "@/lib/i18n";
import type { TravelLog } from "@/types/database";

const HIGH_DELTA_KM = 350;

interface OdometerWidgetProps {
  companyId: string;
  empId: string;
  lang: Lang;
  onPendingChanged?: () => void;
}

export function OdometerWidget({
  companyId,
  empId,
  lang,
  onPendingChanged,
}: OdometerWidgetProps) {
  const isHi = lang === "hi";
  const [openLog, setOpenLog] = useState<TravelLog | null>(null);
  const [completedTodayLog, setCompletedTodayLog] = useState<TravelLog | null>(null);
  const [tablesAvailable, setTablesAvailable] = useState(true);
  const [modalMode, setModalMode] = useState<"start" | "end" | null>(null);
  const [reading, setReading] = useState("");
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [idempKey, setIdempKey] = useState(generateIdempotencyKey);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadTodayLog = useCallback(async () => {
    try {
      const res = await fetchWithTimeout("/api/travel-logs", {
        method: "GET",
        cache: "no-store",
        credentials: "same-origin",
      });
      if (!res.ok) return;
      const payload = (await res.json().catch(() => null)) as {
        todayOpenLog?: TravelLog | null;
        todayCompletedLog?: TravelLog | null;
        tablesAvailable?: boolean;
      } | null;
      setTablesAvailable(payload?.tablesAvailable !== false);
      setOpenLog(payload?.todayOpenLog ?? null);
      setCompletedTodayLog(payload?.todayCompletedLog ?? null);
    } catch {
      // Offline / slow network: keep existing state
    }
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => void loadTodayLog(), 0);
    return () => window.clearTimeout(t);
  }, [loadTodayLog]);

  function openModal(mode: "start" | "end") {
    setError(null);
    setReading("");
    setPhotoFile(null);
    setIdempKey(generateIdempotencyKey());
    setModalMode(mode);
  }

  const parsedReading = Number(reading);
  const startOdo = Number(openLog?.start_odometer ?? 0);
  const liveDelta =
    modalMode === "end" && reading.trim() !== "" && Number.isFinite(parsedReading)
      ? Math.round((parsedReading - startOdo) * 10) / 10
      : null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (reading.trim() === "" || !Number.isFinite(parsedReading) || parsedReading < 0) {
      setError(
        isHi
          ? "कृपया 0 या उससे अधिक सही ओडोमीटर रीडिंग दर्ज करें।"
          : "Enter a valid odometer reading (>= 0)."
      );
      return;
    }

    if (modalMode === "end" && openLog && parsedReading < startOdo) {
      setError(
        isHi
          ? `अंतिम रीडिंग (${parsedReading}) शुरुआती रीडिंग (${startOdo}) से कम नहीं हो सकती।`
          : `End odometer (${parsedReading}) cannot be less than start (${startOdo}).`
      );
      return;
    }

    setBusy(true);
    try {
      const compressedBlob = photoFile ? await compressPhotoProof(photoFile) : null;

      const queueOffline = async () => {
        if (modalMode === "start") {
          await idbEnqueueSubmission({
            id: idempKey,
            idempotencyKey: idempKey,
            kind: "travel_start",
            companyId,
            empId,
            createdAt: new Date().toISOString(),
            payload: {
              start_odometer: parsedReading,
              log_date: new Date().toISOString().slice(0, 10),
            },
            photos: compressedBlob
              ? [{ name: "start-odo.jpg", mimeType: "image/jpeg", blob: compressedBlob }]
              : undefined,
            attempts: 0,
          });
          setNotice(
            isHi
              ? "दिन शुरू लॉग ऑफ़लाइन सहेजा गया — ऑनलाइन आने पर ऑटो-सिंक होगा।"
              : "Day Start saved offline — will auto-sync when online."
          );
        } else if (openLog) {
          await idbEnqueueSubmission({
            id: idempKey,
            idempotencyKey: idempKey,
            kind: "travel_end",
            companyId,
            empId,
            createdAt: new Date().toISOString(),
            payload: {
              log_id: openLog.id,
              end_odometer: parsedReading,
            },
            photos: compressedBlob
              ? [{ name: "end-odo.jpg", mimeType: "image/jpeg", blob: compressedBlob }]
              : undefined,
            attempts: 0,
          });
          setNotice(
            isHi
              ? "दिन समाप्ति लॉग ऑफ़लाइन सहेजा गया — ऑनलाइन आने पर ऑटो-सिंक होगा।"
              : "Day End saved offline — will auto-sync when online."
          );
        }
        onPendingChanged?.();
        setModalMode(null);
      };

      if (typeof navigator !== "undefined" && !navigator.onLine) {
        await queueOffline();
        return;
      }

      let photoPath: string | null = null;
      if (compressedBlob) {
        const fd = new FormData();
        fd.append("file", compressedBlob, `${modalMode}-odo.jpg`);
        const upRes = await fetchWithTimeout("/api/uploads/activity-photo", {
          method: "POST",
          credentials: "same-origin",
          body: fd,
        });
        if (upRes.ok) {
          const upData = (await upRes.json().catch(() => null)) as {
            path?: string;
          } | null;
          photoPath = upData?.path ?? null;
        }
      }

      if (modalMode === "start") {
        const res = await fetchWithTimeout("/api/travel-logs", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            start_odometer: parsedReading,
            start_photo_url: photoPath,
            idempotency_key: idempKey,
          }),
        });
        const data = (await res.json().catch(() => null)) as {
          log?: TravelLog;
          alreadyCheckedIn?: boolean;
          alreadyCompleted?: boolean;
          error?: string;
        } | null;
        if (!res.ok || !data?.log) {
          throw new Error(data?.error || "Failed to save Day Start reading.");
        }
        if (data.alreadyCompleted) {
          setOpenLog(null);
          setCompletedTodayLog(data.log);
          setNotice(
            isHi
              ? `आज की यात्रा पहले ही पूर्ण हो चुकी है (${data.log.distance_km ?? 0} km)।`
              : `Today's shift is already completed (${data.log.distance_km ?? 0} km).`
          );
        } else {
          setOpenLog(data.log);
          setNotice(
            data.alreadyCheckedIn
              ? isHi
                ? `आप आज पहले ही चेक-इन कर चुके हैं (${data.log.start_odometer} km)।`
                : `Already checked in today (${data.log.start_odometer} km).`
              : isHi
                ? `दिन शुरू हुआ • शुरुआती रीडिंग: ${data.log.start_odometer} km`
                : `Day started • Start reading: ${data.log.start_odometer} km`
          );
        }
      } else if (openLog) {
        const res = await fetchWithTimeout(
          `/api/travel-logs/${encodeURIComponent(openLog.id)}/checkout`,
          {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              end_odometer: parsedReading,
              end_photo_url: photoPath,
              idempotency_key: idempKey,
            }),
          }
        );
        const data = (await res.json().catch(() => null)) as {
          log?: TravelLog;
          highDistanceWarning?: boolean;
          error?: string;
        } | null;
        if (!res.ok || !data?.log) {
          throw new Error(data?.error || "Failed to save Day End reading.");
        }
        setOpenLog(null);
        setCompletedTodayLog(data.log);
        setNotice(
          isHi
            ? `दिन समाप्त • कुल दूरी: ${data.log.distance_km ?? 0} km`
            : `Day ended • Logged ${data.log.distance_km ?? 0} km${
                data.highDistanceWarning ? " (High distance flagged)" : ""
              }`
        );
      }

      setModalMode(null);
    } catch (err) {
      if (isLikelyNetworkError(err)) {
        try {
          const compressedBlob = photoFile ? await compressPhotoProof(photoFile) : null;
          await idbEnqueueSubmission({
            id: idempKey,
            idempotencyKey: idempKey,
            kind: modalMode === "start" ? "travel_start" : "travel_end",
            companyId,
            empId,
            createdAt: new Date().toISOString(),
            payload:
              modalMode === "start"
                ? {
                    start_odometer: parsedReading,
                    log_date: new Date().toISOString().slice(0, 10),
                  }
                : { log_id: openLog?.id, end_odometer: parsedReading },
            photos: compressedBlob
              ? [{ name: `${modalMode}-odo.jpg`, mimeType: "image/jpeg", blob: compressedBlob }]
              : undefined,
            attempts: 0,
          });
          onPendingChanged?.();
          setNotice(
            isHi
              ? "ऑफ़लाइन सहेजा गया — इंटरनेट आने पर ऑटो-सिंक होगा।"
              : "Saved offline — will auto-sync when online."
          );
          setModalMode(null);
          return;
        } catch {
          // fall through to show original error
        }
      }
      setError(err instanceof Error ? err.message : "Failed to save odometer log.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <section className="rounded-2xl border border-slate-200/90 bg-white p-3 shadow-xs">
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                openLog
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-slate-100 text-slate-600"
              }`}
            >
              <Gauge className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-xs font-extrabold text-slate-900">
                {isHi ? "ओडोमीटर यात्रा लॉग" : "Odometer Travel Log"}
              </p>
              <p className="truncate text-[11px] text-slate-500">
                {openLog
                  ? `${isHi ? "शुरुआत" : "Started"}: ${openLog.start_odometer} km`
                  : completedTodayLog
                    ? `${isHi ? "आज पूर्ण" : "Completed today"}: ${completedTodayLog.distance_km ?? 0} km`
                    : tablesAvailable
                      ? isHi
                        ? "आज की यात्रा अभी शुरू नहीं हुई"
                        : "Not checked in today"
                      : "Run wave4 SQL to activate"}
              </p>
            </div>
          </div>

          {openLog ? (
            <button
              type="button"
              onClick={() => openModal("end")}
              className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-amber-600 px-3 text-xs font-extrabold text-white transition hover:bg-amber-700 active:scale-95"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>{isHi ? "दिन समाप्त" : "Day End"}</span>
            </button>
          ) : completedTodayLog ? (
            <span className="inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-3 text-xs font-extrabold text-emerald-800">
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>{isHi ? "पूर्ण" : "Completed"}</span>
            </span>
          ) : (
            <button
              type="button"
              onClick={() => openModal("start")}
              className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-emerald-700 px-3 text-xs font-extrabold text-white transition hover:bg-emerald-800 active:scale-95"
            >
              <LogIn className="h-3.5 w-3.5" />
              <span>{isHi ? "दिन शुरू" : "Day Start"}</span>
            </button>
          )}
        </div>

        {notice && (
          <p className="mt-2 flex items-center gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            <span>{notice}</span>
          </p>
        )}
      </section>

      <StagedModal
        open={modalMode !== null}
        onClose={() => {
          if (!busy) setModalMode(null);
        }}
        ariaLabel={modalMode === "start" ? "Day Start Odometer" : "Day End Odometer"}
        maxWidthClass="max-w-[380px]"
      >
        <div className="flex items-center justify-between bg-gradient-to-r from-emerald-900 to-emerald-700 px-4 py-3.5 text-white">
          <div className="flex items-center gap-2">
            <Gauge className="h-4 w-4 text-emerald-200" />
            <h3 className="text-sm font-extrabold">
              {modalMode === "start"
                ? isHi
                  ? "दिन शुरू करें (ओडोमीटर)"
                  : "Day Start — Check In"
                : isHi
                  ? "दिन समाप्त करें (ओडोमीटर)"
                  : "Day End — Check Out"}
            </h3>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => setModalMode(null)}
            aria-label="Close"
            className="rounded-lg p-1 text-white/80 hover:bg-white/15"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5 p-4">
          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-2.5 text-xs font-medium text-red-800">
              {error}
            </div>
          )}

          {modalMode === "end" && openLog && (
            <p className="rounded-xl bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-700">
              {isHi ? "शुरुआती रीडिंग" : "Start Odometer"}:{" "}
              <strong className="tabular-nums">{openLog.start_odometer} km</strong>
            </p>
          )}

          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">
              {modalMode === "start"
                ? isHi
                  ? "शुरुआती ओडोमीटर रीडिंग (km) *"
                  : "Start Odometer Reading (km) *"
                : isHi
                  ? "अंतिम ओडोमीटर रीडिंग (km) *"
                  : "End Odometer Reading (km) *"}
            </label>
            <input
              type="number"
              inputMode="decimal"
              min={0}
              step="0.1"
              required
              value={reading}
              onKeyDown={blockNegativeKeyDown}
              onChange={(e) => setReading(clampNonNegativeString(e.target.value))}
              onBlur={() => setReading(clampNonNegativeString(reading))}
              placeholder="e.g. 14250"
              className="min-h-[46px] w-full rounded-xl border border-slate-300 px-3 text-base font-bold tabular-nums text-slate-900 outline-none focus:border-emerald-600"
            />
          </div>

          {liveDelta !== null && liveDelta >= 0 && (
            <div
              className={`rounded-xl px-3 py-2 text-xs font-bold ${
                liveDelta > HIGH_DELTA_KM
                  ? "border border-amber-300 bg-amber-50 text-amber-900"
                  : "bg-emerald-50 text-emerald-900"
              }`}
            >
              <span className="inline-flex items-center gap-1.5">
                {liveDelta > HIGH_DELTA_KM && (
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                )}
                <span>
                  {isHi ? "तय दूरी" : "Distance"}: {liveDelta} km
                  {liveDelta > HIGH_DELTA_KM
                    ? isHi
                      ? " (असामान्य रूप से अधिक — कृपया पुनः जाँचें)"
                      : " (Unusually high — please double-check)"
                    : ""}
                </span>
              </span>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">
              {isHi ? "ओडोमीटर फोटो (वैकल्पिक)" : "Odometer Photo (Optional)"}
            </label>
            <label className="flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100">
              <Camera className="h-4 w-4 text-emerald-700" />
              <span className="truncate">
                {photoFile ? photoFile.name : isHi ? "फोटो चुनें / खींचें" : "Capture / Choose Photo"}
              </span>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                className="sr-only"
                onChange={(e) => setPhotoFile(e.target.files?.[0] ?? null)}
              />
            </label>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-emerald-700 px-4 text-sm font-extrabold text-white hover:bg-emerald-800 disabled:opacity-60"
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>
              {busy
                ? isHi
                  ? "सहेजा जा रहा है..."
                  : "Saving..."
                : modalMode === "start"
                  ? isHi
                    ? "चेक-इन सेव करें"
                    : "Save Day Start"
                  : isHi
                    ? "चेक-आउट सेव करें"
                    : "Save Day End"}
            </span>
          </button>
        </form>
      </StagedModal>
    </>
  );
}
