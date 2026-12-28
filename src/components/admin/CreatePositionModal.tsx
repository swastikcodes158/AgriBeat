"use client";

import { useState, type FormEvent } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Layers,
  Loader2,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { StagedModal } from "@/components/ui/StagedModal";
import {
  blockNegativeKeyDown,
  clampNonNegativeString,
} from "@/lib/numberInput";
import {
  createCompanyPosition,
  deleteCompanyPosition,
  updateCompanyPosition,
} from "@/lib/adminApi";
import type { CompanyPosition } from "@/types/database";

interface CreatePositionModalProps {
  positions: CompanyPosition[];
  tableAvailable: boolean;
  onClose: () => void;
  onChanged: (message: string) => void;
}

const PRESET_TEMPLATES = [
  { name: "Business Head", rank: 1, canEdit: true },
  { name: "South-West Business Head", rank: 2, canEdit: true },
  { name: "MPSR Head", rank: 3, canEdit: true },
  { name: "TBM", rank: 4, canEdit: false },
  { name: "SO / SA", rank: 5, canEdit: false },
  { name: "FS", rank: 6, canEdit: false },
  { name: "FA", rank: 7, canEdit: false },
];

export function CreatePositionModal({
  positions,
  tableAvailable,
  onClose,
  onChanged,
}: CreatePositionModalProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [positionName, setPositionName] = useState("");
  const [rankLevel, setRankLevel] = useState<string>("4");
  const [canEditHierarchy, setCanEditHierarchy] = useState(false);

  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const sortedPositions = [...positions].sort(
    (a, b) =>
      a.rank_level - b.rank_level ||
      a.position_name.localeCompare(b.position_name)
  );

  function resetForm() {
    setEditingId(null);
    setPositionName("");
    setRankLevel("4");
    setCanEditHierarchy(false);
  }

  function startEdit(pos: CompanyPosition) {
    setEditingId(pos.id);
    setPositionName(pos.position_name);
    setRankLevel(String(pos.rank_level));
    setCanEditHierarchy(Boolean(pos.can_edit_hierarchy));
    setError(null);
    setSuccess(null);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const cleanName = positionName.trim();
    const rankNum = Number(rankLevel);
    if (cleanName.length < 2) {
      setError("Enter a position name (at least 2 characters).");
      return;
    }
    if (!Number.isFinite(rankNum) || rankNum < 1) {
      setError("Rank level must be a positive integer (1 = topmost).");
      return;
    }

    setSaving(true);
    try {
      if (editingId) {
        await updateCompanyPosition(editingId, {
          position_name: cleanName,
          rank_level: Math.round(rankNum),
          can_edit_hierarchy: canEditHierarchy,
        });
        const msg = `Updated position "${cleanName}".`;
        setSuccess(msg);
        onChanged(msg);
        resetForm();
      } else {
        await createCompanyPosition({
          position_name: cleanName,
          rank_level: Math.round(rankNum),
          can_edit_hierarchy: canEditHierarchy,
        });
        const msg = `Created position "${cleanName}" (Rank ${Math.round(rankNum)}).`;
        setSuccess(msg);
        onChanged(msg);
        resetForm();
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to save position."
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(pos: CompanyPosition) {
    setError(null);
    setSuccess(null);
    setDeletingId(pos.id);
    try {
      await deleteCompanyPosition(pos.id);
      setConfirmDeleteId(null);
      if (editingId === pos.id) resetForm();
      const msg = `Deleted position "${pos.position_name}".`;
      setSuccess(msg);
      onChanged(msg);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to delete position."
      );
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <StagedModal
      open
      onClose={onClose}
      ariaLabel="Custom Position Builder"
      maxWidthClass="max-w-2xl"
    >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-gradient-to-r from-emerald-950 to-emerald-800 px-6 py-4 text-white">
          <div>
            <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-emerald-200">
              <Layers className="h-3.5 w-3.5" />
              <span>Custom Position Builder</span>
            </p>
            <h2 className="mt-1 text-lg font-bold">
              Manage Org Positions &amp; Ranks
            </h2>
            <p className="text-[11px] text-emerald-100/90">
              Define custom titles (e.g., Business Head → South-West Business Head → MPSR Head → lower tiers).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-white/80 transition hover:bg-white/15 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          {!tableAvailable && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <span>
                Table <code className="font-mono font-semibold">public.company_positions</code>{" "}
                is not yet initialized in Supabase. Run{" "}
                <code className="font-mono font-semibold">
                  supabase/custom_positions_and_hierarchy.sql
                </code>{" "}
                in the SQL Editor to enable saving custom positions.
              </span>
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-900">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <span>{success}</span>
            </div>
          )}

          {/* Create / Edit Form */}
          <form
            onSubmit={handleSubmit}
            className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-700">
                {editingId ? "Edit Position" : "Create New Position"}
              </h3>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-[11px] font-bold text-slate-600 hover:underline"
                >
                  Cancel Edit
                </button>
              )}
            </div>

            {!editingId && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-bold uppercase text-slate-500">
                  Quick Fill:
                </span>
                {PRESET_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.name}
                    type="button"
                    onClick={() => {
                      setPositionName(tpl.name);
                      setRankLevel(String(tpl.rank));
                      setCanEditHierarchy(tpl.canEdit);
                    }}
                    className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 transition hover:border-emerald-300 hover:bg-emerald-50"
                  >
                    {tpl.rank}. {tpl.name}
                  </button>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label
                  htmlFor="pos-name"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Position Name
                </label>
                <input
                  id="pos-name"
                  type="text"
                  required
                  value={positionName}
                  onChange={(e) => setPositionName(e.target.value)}
                  placeholder="e.g. Regional Business Lead"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
                />
              </div>

              <div>
                <label
                  htmlFor="pos-rank"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Rank Level (1 = Top)
                </label>
                <input
                  id="pos-rank"
                  type="number"
                  min={0}
                  step={1}
                  required
                  value={rankLevel}
                  onKeyDown={blockNegativeKeyDown}
                  onChange={(e) =>
                    setRankLevel(clampNonNegativeString(e.target.value))
                  }
                  onBlur={() =>
                    setRankLevel(clampNonNegativeString(rankLevel) || "0")
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
                />
              </div>
            </div>

            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 bg-white p-3">
              <input
                type="checkbox"
                checked={canEditHierarchy}
                onChange={(e) => setCanEditHierarchy(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
              />
              <div>
                <p className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" />
                  <span>Can Edit Team Hierarchy</span>
                </p>
                <p className="text-[11px] text-slate-500">
                  Keep <strong>OFF</strong> for positions below MPSR Head. Enable only for
                  top leadership slots (Business Head, South-West Business Head, MPSR Heads).
                </p>
              </div>
            </label>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-emerald-800 disabled:opacity-60"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
              <span>
                {saving
                  ? "Saving..."
                  : editingId
                    ? "Save Position Changes"
                    : "Create Position"}
              </span>
            </button>
          </form>

          {/* Existing Positions List */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-600">
              Saved Company Positions ({sortedPositions.length})
            </h3>
            {sortedPositions.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-center text-xs text-slate-500">
                No custom positions created yet. Use the form above or click a Quick Fill chip.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
                {sortedPositions.map((pos) => (
                  <li
                    key={pos.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-3"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-xs font-extrabold tabular-nums text-emerald-800 ring-1 ring-emerald-200">
                        {pos.rank_level}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-slate-900">
                          {pos.position_name}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {pos.can_edit_hierarchy ? (
                            <span className="font-semibold text-emerald-700">
                              Hierarchy Editor Enabled
                            </span>
                          ) : (
                            <span>Downline View Only (Editor Restricted)</span>
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => startEdit(pos)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
                      >
                        <Pencil className="h-3 w-3" />
                        <span>Edit</span>
                      </button>
                      {confirmDeleteId === pos.id ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={deletingId === pos.id}
                            onClick={() => void handleDelete(pos)}
                            className="rounded-lg bg-red-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-red-700 disabled:opacity-50"
                          >
                            {deletingId === pos.id ? "..." : "Confirm"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded-lg border border-slate-200 px-2 py-1.5 text-[11px] font-bold text-slate-600"
                          >
                            No
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(pos.id)}
                          aria-label={`Delete ${pos.position_name}`}
                          className="inline-flex items-center justify-center rounded-lg border border-red-200 bg-red-50 p-1.5 text-red-700 hover:bg-red-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
    </StagedModal>
  );
}
