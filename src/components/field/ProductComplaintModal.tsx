"use client";

import { useEffect, useState, type FormEvent } from "react";
import { AlertOctagon, Camera, Loader2, Trash2, X } from "lucide-react";
import { fetchWithTimeout } from "@/lib/fetchWithTimeout";
import { generateIdempotencyKey } from "@/lib/idempotency";
import { isLikelyNetworkError } from "@/lib/offlineCache";
import { idbEnqueueSubmission } from "@/lib/offlineDb";
import {
  blockNegativeKeyDown,
  clampNonNegativeString,
} from "@/lib/numberInput";
import { compressPhotoProof } from "@/lib/photoCompress";
import {
  fetchAssignedFieldDistributors,
  fetchFieldProducts,
} from "@/lib/salesOrdersApi";
import { CheckmarkDraw } from "@/components/ui/CheckmarkDraw";
import { StagedModal } from "@/components/ui/StagedModal";
import type { Lang } from "@/lib/i18n";
import type {
  ComplaintSubdivision,
  Distributor,
  Product,
} from "@/types/database";

const MAX_COMPLAINT_PHOTOS = 10;

const COMPLAINT_SUBDIVISIONS: Array<{
  value: ComplaintSubdivision;
  labelEn: string;
  labelHi: string;
}> = [
  { value: "germination", labelEn: "Germination", labelHi: "अंकुरण (Germination)" },
  { value: "vigour", labelEn: "Vigour", labelHi: "ओज / वृद्धि (Vigour)" },
  { value: "physical_purity", labelEn: "Physical Purity", labelHi: "भौतिक शुद्धता" },
  { value: "crop_performance", labelEn: "Crop Performance", labelHi: "फसल प्रदर्शन" },
  { value: "other", labelEn: "Other", labelHi: "अन्य (Other)" },
];

interface ProductComplaintModalProps {
  open: boolean;
  companyId: string;
  empId: string;
  lang: Lang;
  onClose: () => void;
  onPendingChanged?: () => void;
}

export function ProductComplaintModal({
  open,
  companyId,
  empId,
  lang,
  onClose,
  onPendingChanged,
}: ProductComplaintModalProps) {
  const isHi = lang === "hi";
  const [products, setProducts] = useState<Product[]>([]);
  const [distributors, setDistributors] = useState<Distributor[]>([]);
  const [distLoading, setDistLoading] = useState(false);

  const [subdivision, setSubdivision] =
    useState<ComplaintSubdivision>("germination");
  const [otherReason, setOtherReason] = useState("");
  const [productId, setProductId] = useState("");
  const [productName, setProductName] = useState("");
  const [batchNumber, setBatchNumber] = useState("");
  const [packetsPurchased, setPacketsPurchased] = useState("");
  const [packetsWithComplaint, setPacketsWithComplaint] = useState("");
  const [farmerName, setFarmerName] = useState("");
  const [distributorId, setDistributorId] = useState("");
  const [distributorName, setDistributorName] = useState("");
  const [remarks, setRemarks] = useState("");
  const [photoFiles, setPhotoFiles] = useState<File[]>([]);
  const [idempKey, setIdempKey] = useState(generateIdempotencyKey);
  const [saving, setSaving] = useState(false);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    fetchFieldProducts()
      .then((res) => {
        if (active) setProducts(res.products);
      })
      .catch(() => {});

    const t = window.setTimeout(() => {
      if (!active) return;
      setDistLoading(true);
      fetchAssignedFieldDistributors()
        .then((res) => {
          if (active) setDistributors(res.distributors);
        })
        .catch(() => {
          if (active) setDistributors([]);
        })
        .finally(() => {
          if (active) setDistLoading(false);
        });
    }, 0);

    return () => {
      active = false;
      window.clearTimeout(t);
    };
  }, [open]);

  function resetForm() {
    setSubdivision("germination");
    setOtherReason("");
    setProductId("");
    setProductName("");
    setBatchNumber("");
    setPacketsPurchased("");
    setPacketsWithComplaint("");
    setFarmerName("");
    setDistributorId("");
    setDistributorName("");
    setRemarks("");
    setPhotoFiles([]);
    setIdempKey(generateIdempotencyKey());
    setSubmittedRef(null);
    setError(null);
  }

  function handleAddPhotos(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    const incoming = Array.from(fileList);
    setPhotoFiles((prev) => {
      const combined = [...prev, ...incoming].slice(0, MAX_COMPLAINT_PHOTOS);
      if (prev.length + incoming.length > MAX_COMPLAINT_PHOTOS) {
        setError(
          isHi
            ? `अधिकतम ${MAX_COMPLAINT_PHOTOS} फ़ोटो ही जोड़े जा सकते हैं।`
            : `Maximum ${MAX_COMPLAINT_PHOTOS} photos allowed per complaint.`
        );
      }
      return combined;
    });
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (subdivision === "other" && otherReason.trim().length < 3) {
      setError(
        isHi
          ? "कृपया 'अन्य' का कारण दर्ज करें।"
          : "Please enter a reason for 'Other'."
      );
      return;
    }

    const finalProductName = productName.trim();
    if (!finalProductName || !batchNumber.trim()) {
      setError(
        isHi
          ? "उत्पाद का नाम और बैच नंबर अनिवार्य है।"
          : "Product name and batch number are required."
      );
      return;
    }

    const parsedPurchased = Number(packetsPurchased);
    const parsedComplaint = Number(packetsWithComplaint);
    if (
      packetsPurchased.trim() === "" ||
      !Number.isFinite(parsedPurchased) ||
      parsedPurchased < 0 ||
      packetsWithComplaint.trim() === "" ||
      !Number.isFinite(parsedComplaint) ||
      parsedComplaint < 0
    ) {
      setError(
        isHi
          ? "कृपया खरीदे गए पैकेट और शिकायत वाले पैकेट की संख्या दर्ज करें।"
          : "Please enter Number of Packets Purchased and Number of Packets Having Complaint."
      );
      return;
    }
    if (parsedComplaint > parsedPurchased) {
      setError(
        isHi
          ? "शिकायत वाले पैकेट खरीदे गए पैकेट से अधिक नहीं हो सकते।"
          : "Number of packets having complaint cannot exceed purchased packets."
      );
      return;
    }

    const finalFarmerName = farmerName.trim();
    if (finalFarmerName.length < 2) {
      setError(
        isHi
          ? "कृपया किसान का नाम दर्ज करें (अनिवार्य)।"
          : "Farmer name is required."
      );
      return;
    }

    if (distributors.length > 0 && !distributorId) {
      setError(
        isHi
          ? "कृपया अपना आवंटित डिस्ट्रीब्यूटर चुनें।"
          : "Please select an assigned distributor."
      );
      return;
    }

    setSaving(true);
    try {
      const cappedFiles = photoFiles.slice(0, MAX_COMPLAINT_PHOTOS);
      const settled = await Promise.allSettled(
        cappedFiles.map((f) => compressPhotoProof(f))
      );
      const compressedBlobs: Blob[] = [];
      const failedMsgs: string[] = [];
      settled.forEach((res, idx) => {
        if (res.status === "fulfilled") {
          compressedBlobs.push(res.value);
        } else {
          const fname = cappedFiles[idx]?.name || `photo #${idx + 1}`;
          failedMsgs.push(
            res.reason instanceof Error
              ? res.reason.message
              : `Could not decode "${fname}".`
          );
        }
      });

      if (failedMsgs.length > 0 && compressedBlobs.length === 0) {
        setError(failedMsgs[0]);
        setSaving(false);
        return;
      }
      if (failedMsgs.length > 0) {
        setError(
          `Skipped ${failedMsgs.length} unsupported photo(s): ${failedMsgs[0]}`
        );
      }

      const basePayload = {
        subdivision,
        other_reason: subdivision === "other" ? otherReason.trim() : null,
        product_id: productId || null,
        product_name: finalProductName,
        batch_number: batchNumber.trim(),
        packets_purchased: Math.round(parsedPurchased),
        packets_with_complaint: Math.round(parsedComplaint),
        farmer_name: finalFarmerName,
        distributor_id: distributorId || null,
        distributor_name: distributorName.trim() || null,
        remarks: remarks.trim() || null,
        idempotency_key: idempKey,
      };

      const enqueueOffline = async () => {
        await idbEnqueueSubmission({
          id: idempKey,
          idempotencyKey: idempKey,
          kind: "complaint",
          companyId,
          empId,
          createdAt: new Date().toISOString(),
          payload: basePayload,
          photos:
            compressedBlobs.length > 0
              ? compressedBlobs.map((blob, i) => ({
                  name: `complaint-${i + 1}.jpg`,
                  mimeType: "image/jpeg",
                  blob,
                }))
              : undefined,
          attempts: 0,
        });
        onPendingChanged?.();
        setSubmittedRef("OFFLINE-QUEUED");
      };

      if (typeof navigator !== "undefined" && !navigator.onLine) {
        await enqueueOffline();
        return;
      }

      const photoUrls: string[] = [];
      for (let i = 0; i < compressedBlobs.length; i += 1) {
        const fd = new FormData();
        fd.append("file", compressedBlobs[i], `complaint-${i + 1}.jpg`);
        const upRes = await fetchWithTimeout("/api/uploads/activity-photo", {
          method: "POST",
          credentials: "same-origin",
          body: fd,
        });
        if (upRes.ok) {
          const upData = (await upRes.json().catch(() => null)) as {
            path?: string;
          } | null;
          if (upData?.path) photoUrls.push(upData.path);
        }
      }

      const res = await fetchWithTimeout("/api/complaints", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...basePayload, photo_urls: photoUrls }),
      });
      const data = (await res.json().catch(() => null)) as {
        complaint?: { id?: string };
        error?: string;
      } | null;
      if (!res.ok) {
        throw new Error(data?.error || "Failed to submit product complaint.");
      }
      setSubmittedRef(data?.complaint?.id?.slice(0, 8).toUpperCase() || "LOGGED");
    } catch (err) {
      if (isLikelyNetworkError(err)) {
        try {
          const cappedFiles = photoFiles.slice(0, MAX_COMPLAINT_PHOTOS);
          const compressedBlobs = await Promise.all(
            cappedFiles.map((f) => compressPhotoProof(f))
          );
          await idbEnqueueSubmission({
            id: idempKey,
            idempotencyKey: idempKey,
            kind: "complaint",
            companyId,
            empId,
            createdAt: new Date().toISOString(),
            payload: {
              subdivision,
              other_reason: subdivision === "other" ? otherReason.trim() : null,
              product_id: productId || null,
              product_name: finalProductName,
              batch_number: batchNumber.trim(),
              packets_purchased: Math.round(parsedPurchased),
              packets_with_complaint: Math.round(parsedComplaint),
              farmer_name: finalFarmerName,
              distributor_id: distributorId || null,
              distributor_name: distributorName.trim() || null,
              remarks: remarks.trim() || null,
            },
            photos:
              compressedBlobs.length > 0
                ? compressedBlobs.map((blob, i) => ({
                    name: `complaint-${i + 1}.jpg`,
                    mimeType: "image/jpeg",
                    blob,
                  }))
                : undefined,
            attempts: 0,
          });
          onPendingChanged?.();
          setSubmittedRef("OFFLINE-QUEUED");
          return;
        } catch {
          // fall through
        }
      }
      setError(
        err instanceof Error ? err.message : "Failed to submit complaint."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <StagedModal
      open={open}
      onClose={() => {
        if (!saving) {
          resetForm();
          onClose();
        }
      }}
      ariaLabel="Product Complaint"
      variant="bottom-sheet"
      maxWidthClass="max-w-[430px]"
    >
      <div className="flex items-center justify-between bg-gradient-to-r from-rose-900 to-rose-700 px-4 py-3.5 text-white">
        <div className="flex items-center gap-2">
          <AlertOctagon className="h-4 w-4 text-rose-200" />
          <h3 className="text-sm font-extrabold">
            {isHi ? "उत्पाद शिकायत दर्ज करें" : "Product Complaint"}
          </h3>
        </div>
        <button
          type="button"
          disabled={saving}
          onClick={() => {
            resetForm();
            onClose();
          }}
          aria-label="Close"
          className="rounded-lg p-1 text-white/80 hover:bg-white/15"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {submittedRef ? (
        <div className="flex flex-col items-center p-6 text-center">
          <CheckmarkDraw size={72} strokeColor="#059669" bgColor="#ecfdf5" />
          <h4 className="mt-3 text-base font-extrabold text-slate-900">
            {submittedRef === "OFFLINE-QUEUED"
              ? isHi
                ? "शिकायत ऑफ़लाइन सहेजी गई"
                : "Complaint Saved Offline"
              : isHi
                ? "शिकायत सफलतापूर्वक दर्ज हुई"
                : "Complaint Submitted"}
          </h4>
          <p className="mt-1 rounded-full bg-slate-100 px-3 py-0.5 font-mono text-xs font-bold text-slate-700">
            Ref: {submittedRef}
          </p>
          <button
            type="button"
            onClick={() => {
              resetForm();
              onClose();
            }}
            className="mt-5 min-h-[46px] w-full rounded-2xl bg-emerald-700 text-sm font-bold text-white hover:bg-emerald-800"
          >
            {isHi ? "ठीक है" : "Done"}
          </button>
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          className="flex-1 space-y-3 overflow-y-auto p-4"
        >
          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-2.5 text-xs font-medium text-red-800">
              {error}
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-bold text-slate-700">
              {isHi ? "शिकायत का प्रकार *" : "Complaint Subdivision *"}
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              {COMPLAINT_SUBDIVISIONS.map((sub) => {
                const active = subdivision === sub.value;
                return (
                  <button
                    key={sub.value}
                    type="button"
                    onClick={() => setSubdivision(sub.value)}
                    className={`min-h-[42px] rounded-xl border px-2.5 text-left text-[11px] font-bold transition ${
                      active
                        ? "border-rose-700 bg-rose-700 text-white"
                        : "border-slate-200 bg-slate-50 text-slate-700 hover:border-rose-300"
                    }`}
                  >
                    {isHi ? sub.labelHi : sub.labelEn}
                  </button>
                );
              })}
            </div>
          </div>

          {subdivision === "other" && (
            <div>
              <label className="mb-1 block text-xs font-bold text-rose-800">
                {isHi ? "अन्य कारण लिखें *" : "Other Reason *"}
              </label>
              <input
                type="text"
                required
                value={otherReason}
                onChange={(e) => setOtherReason(e.target.value)}
                placeholder="Describe issue..."
                className="min-h-[44px] w-full rounded-xl border border-rose-300 px-3 text-xs outline-none focus:border-rose-600"
              />
            </div>
          )}

          {/* Required Packet Counts (ALL subdivisions) */}
          <div className="grid grid-cols-2 gap-2 rounded-xl border border-rose-200/70 bg-rose-50/40 p-2.5">
            <div>
              <label className="mb-1 block text-[10px] font-bold leading-tight text-slate-800">
                {isHi
                  ? "खरीदे गए पैकेट की संख्या *"
                  : "Number of Packets Purchased *"}
              </label>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                step={1}
                required
                value={packetsPurchased}
                onKeyDown={blockNegativeKeyDown}
                onChange={(e) =>
                  setPacketsPurchased(clampNonNegativeString(e.target.value))
                }
                placeholder="0"
                className="min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-2.5 text-sm font-bold outline-none focus:border-rose-600"
              />
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold leading-tight text-slate-800">
                {isHi
                  ? "शिकायत वाले पैकेट की संख्या *"
                  : "Number of Packets Having Complaint *"}
              </label>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                step={1}
                required
                value={packetsWithComplaint}
                onKeyDown={blockNegativeKeyDown}
                onChange={(e) =>
                  setPacketsWithComplaint(
                    clampNonNegativeString(e.target.value)
                  )
                }
                placeholder="0"
                className="min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-2.5 text-sm font-bold outline-none focus:border-rose-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700">
                {isHi ? "उत्पाद *" : "Product *"}
              </label>
              {products.length > 0 ? (
                <select
                  required
                  value={productId}
                  onChange={(e) => {
                    const pid = e.target.value;
                    setProductId(pid);
                    const match = products.find((p) => p.id === pid);
                    setProductName(match?.name ?? "");
                  }}
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-2 text-xs font-semibold outline-none focus:border-rose-600"
                >
                  <option value="">Select...</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  required
                  value={productName}
                  onChange={(e) => setProductName(e.target.value)}
                  placeholder="Product name"
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 px-2.5 text-xs outline-none focus:border-rose-600"
                />
              )}
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700">
                {isHi ? "बैच नंबर *" : "Batch Number *"}
              </label>
              <input
                type="text"
                required
                value={batchNumber}
                onChange={(e) => setBatchNumber(e.target.value)}
                placeholder="e.g. B-2026-01"
                className="min-h-[44px] w-full rounded-xl border border-slate-300 px-2.5 font-mono text-xs outline-none focus:border-rose-600"
              />
            </div>
          </div>

          <div className="space-y-2.5">
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700">
                {isHi ? "किसान नाम *" : "Farmer Name *"}
              </label>
              <input
                type="text"
                required
                value={farmerName}
                onChange={(e) => setFarmerName(e.target.value)}
                placeholder={
                  isHi ? "किसान का पूरा नाम लिखें" : "Enter farmer full name"
                }
                className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-xs outline-none focus:border-rose-600"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700">
                {isHi ? "डिस्ट्रीब्यूटर *" : "Distributor *"}
              </label>
              {distLoading ? (
                <div className="min-h-[44px] animate-pulse rounded-xl bg-slate-100" />
              ) : distributors.length === 0 ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[11px] font-medium text-amber-900">
                  {isHi
                    ? "आपके खाते को अभी कोई डिस्ट्रीब्यूटर आवंटित नहीं है।"
                    : "No distributors assigned to your account yet."}
                </div>
              ) : (
                <select
                  required
                  value={distributorId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setDistributorId(id);
                    const match = distributors.find((d) => d.id === id);
                    setDistributorName(match?.name ?? "");
                  }}
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-900 outline-none focus:border-rose-600"
                >
                  <option value="">
                    {isHi ? "डिस्ट्रीब्यूटर चुनें..." : "Select assigned distributor..."}
                  </option>
                  {distributors.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                      {d.territory_name ? ` — ${d.territory_name}` : ""}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          <textarea
            rows={2}
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            placeholder={
              isHi ? "अतिरिक्त विवरण (वैकल्पिक)" : "Additional remarks..."
            }
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs outline-none"
          />

          {/* Up to 10 Compressed Photo Proofs */}
          <div className="space-y-2">
            <label
              className={`flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed px-3 text-xs font-semibold transition ${
                photoFiles.length >= MAX_COMPLAINT_PHOTOS
                  ? "cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400"
                  : "border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100"
              }`}
            >
              <Camera className="h-4 w-4 text-rose-700" />
              <span>
                {isHi
                  ? `फ़ोटो जोड़ें (${photoFiles.length}/${MAX_COMPLAINT_PHOTOS})`
                  : `Attach Photos (${photoFiles.length}/${MAX_COMPLAINT_PHOTOS})`}
              </span>
              <input
                type="file"
                accept="image/*"
                multiple
                disabled={photoFiles.length >= MAX_COMPLAINT_PHOTOS}
                className="sr-only"
                onChange={(e) => {
                  handleAddPhotos(e.target.files);
                  e.target.value = "";
                }}
              />
            </label>

            {photoFiles.length > 0 && (
              <ul className="space-y-1">
                {photoFiles.map((f, idx) => (
                  <li
                    key={`${f.name}-${idx}`}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px]"
                  >
                    <span className="truncate font-medium text-slate-700">
                      #{idx + 1} • {f.name}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setPhotoFiles((prev) =>
                          prev.filter((_, i) => i !== idx)
                        )
                      }
                      aria-label="Remove photo"
                      className="rounded p-0.5 text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-rose-700 text-sm font-extrabold text-white hover:bg-rose-800 disabled:opacity-60"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>
              {saving
                ? isHi
                  ? "जमा हो रहा है..."
                  : "Submitting..."
                : isHi
                  ? "शिकायत जमा करें"
                  : "Submit Complaint"}
            </span>
          </button>
        </form>
      )}
    </StagedModal>
  );
}
