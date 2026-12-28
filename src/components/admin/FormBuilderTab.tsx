"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  Copy,
  GripVertical,
  ListChecks,
  Loader2,
  Pencil,
  Plus,
  Save,
  ToggleLeft,
  ToggleRight,
  Trash2,
  X,
} from "lucide-react";
import {
  batchUpdateFormFieldOrders,
  createFormFieldsBatch,
  deleteFormField,
  fetchAllFormFieldsForAdmin,
  toggleFormFieldActive,
  updateFormField,
} from "@/lib/adminApi";
import {
  FARMER_SEGMENT_OPTIONS,
  FORM_BUILDER_ACTIVITY_TYPES,
  FORM_BUILDER_SECTIONS,
  getFarmerSegmentMeta,
  normalizeFarmerSegment,
} from "@/lib/fieldConstants";
import {
  blockNegativeKeyDown,
  clampNonNegativeNumber,
  clampNonNegativeString,
} from "@/lib/numberInput";
import type { FormField, Json } from "@/types/database";

const FIELD_TYPES = [
  { value: "text", label: "Text (Single Line)" },
  { value: "textarea", label: "Long Text (Textarea)" },
  { value: "number", label: "Number" },
  { value: "select", label: "Dropdown (Select)" },
  { value: "radio", label: "Radio Buttons" },
  { value: "multi_select", label: "Multi-Select Chips" },
  { value: "boolean", label: "Yes / No" },
  { value: "date", label: "Date" },
] as const;

const OPTION_FIELD_TYPES = new Set(["select", "radio", "multi_select"]);

function slugifyFieldKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48);
}

interface FormBuilderTabProps {
  companyId: string;
  initialFields?: FormField[];
  initialHasSegmentColumn?: boolean;
}

export function FormBuilderTab({
  companyId,
  initialFields,
  initialHasSegmentColumn = true,
}: FormBuilderTabProps) {
  const [fields, setFields] = useState<FormField[]>(initialFields ?? []);
  const [hasSegmentColumn, setHasSegmentColumn] = useState(
    initialHasSegmentColumn
  );
  const [loading, setLoading] = useState(!initialFields);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Filters for list view
  const [filterActivity, setFilterActivity] = useState<string>("ALL");
  const [filterSegment, setFilterSegment] = useState<string>("ALL");

  // Add-question form state (multi-section checkbox/pill selector)
  const [selectedSectionIds, setSelectedSectionIds] = useState<string[]>([
    FORM_BUILDER_SECTIONS[0].id,
  ]);
  const [labelEn, setLabelEn] = useState("");
  const [labelHi, setLabelHi] = useState("");
  const [fieldKey, setFieldKey] = useState("");
  const [fieldType, setFieldType] = useState<string>("text");
  const [optionsText, setOptionsText] = useState("");
  const [sortOrder, setSortOrder] = useState("10");
  const [isRequired, setIsRequired] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Copy-to-Other-Sections modal state
  const [cloningField, setCloningField] = useState<FormField | null>(null);
  const [cloneSectionIds, setCloneSectionIds] = useState<string[]>([]);
  const [cloneSaving, setCloneSaving] = useState(false);
  const [cloneError, setCloneError] = useState<string | null>(null);

  function toggleSectionSelection(
    id: string,
    setter: React.Dispatch<React.SetStateAction<string[]>>
  ) {
    setter((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  function openCloneModal(field: FormField) {
    setCloningField(field);
    setCloneSectionIds([]);
    setCloneError(null);
  }

  async function handleConfirmClone(e: FormEvent) {
    e.preventDefault();
    if (!cloningField) return;
    setCloneError(null);

    if (cloneSectionIds.length === 0) {
      setCloneError("Select at least one destination section to copy into.");
      return;
    }

    const targets = FORM_BUILDER_SECTIONS.filter((sec) =>
      cloneSectionIds.includes(sec.id)
    ).map((sec) => ({
      activity_type: sec.activity_type,
      farmer_segment: sec.farmer_segment,
    }));

    setCloneSaving(true);
    try {
      const inserted = await createFormFieldsBatch({
        company_id: companyId,
        targets,
        field_key: cloningField.field_key,
        label_en: cloningField.label_en,
        label_hi: cloningField.label_hi ?? cloningField.label_en,
        field_type: cloningField.field_type,
        options_json: Array.isArray(cloningField.options_json)
          ? cloningField.options_json
          : [],
        is_required: Boolean(cloningField.is_required),
        sort_order: Number(cloningField.sort_order ?? 10),
      });

      setCloningField(null);
      setNotice(
        `Copied "${cloningField.label_en}" into ${inserted.length} section(s).`
      );
      await loadFields();
    } catch (err) {
      setCloneError(
        err instanceof Error ? err.message : "Failed to copy question."
      );
    } finally {
      setCloneSaving(false);
    }
  }

  // Edit Question modal state
  const [editingField, setEditingField] = useState<FormField | null>(null);
  const [editSegment, setEditSegment] = useState<string>("all");
  const [editLabelEn, setEditLabelEn] = useState("");
  const [editLabelHi, setEditLabelHi] = useState("");
  const [editFieldType, setEditFieldType] = useState<string>("text");
  const [editOptionsText, setEditOptionsText] = useState("");
  const [editIsRequired, setEditIsRequired] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  function openEditModal(field: FormField) {
    setEditingField(field);
    setEditSegment(normalizeFarmerSegment(field.farmer_segment));
    setEditLabelEn(field.label_en ?? "");
    setEditLabelHi(field.label_hi ?? "");
    setEditFieldType(field.field_type ?? "text");
    setEditOptionsText(
      Array.isArray(field.options_json)
        ? field.options_json
            .map((item) =>
              typeof item === "object" && item !== null && !Array.isArray(item)
                ? String((item as Record<string, Json | undefined>).value ?? "")
                : String(item ?? "")
            )
            .filter(Boolean)
            .join(", ")
        : ""
    );
    setEditIsRequired(Boolean(field.is_required));
    setEditError(null);
  }

  async function handleSaveEdit(e: FormEvent) {
    e.preventDefault();
    if (!editingField) return;
    setEditError(null);

    const cleanLabelEn = editLabelEn.trim();
    if (cleanLabelEn.length < 2) {
      setEditError("Please enter an English question label.");
      return;
    }

    let optionsJson: Json = [];
    if (OPTION_FIELD_TYPES.has(editFieldType)) {
      const list = editOptionsText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      if (list.length === 0) {
        setEditError(
          "Enter comma-separated options for Select / Radio / Multi-Select fields."
        );
        return;
      }
      optionsJson = list;
    }

    setEditSaving(true);
    try {
      const updated = await updateFormField(editingField.id, {
        farmer_segment: editSegment,
        label_en: cleanLabelEn,
        label_hi: editLabelHi.trim() || cleanLabelEn,
        field_type: editFieldType,
        options_json: optionsJson,
        is_required: editIsRequired,
      });

      setFields((prev) =>
        prev.map((f) => (f.id === updated.id ? updated : f))
      );
      setNotice(`Updated "${updated.label_en}".`);
      setEditingField(null);
    } catch (err) {
      setEditError(
        err instanceof Error ? err.message : "Failed to save changes."
      );
    } finally {
      setEditSaving(false);
    }
  }

  const loadFields = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchAllFormFieldsForAdmin(companyId);
      setFields(res.fields);
      setHasSegmentColumn(res.hasSegmentColumn);
    } catch (err) {
      const rawMsg =
        err instanceof Error ? err.message : "Failed to load form fields.";
      if (rawMsg.toLowerCase().includes("permission denied")) {
        setError(
          "Unable to load form questions due to database permissions (RLS). Ensure SUPABASE_SERVICE_ROLE_KEY is configured on the server, then tap Retry."
        );
      } else {
        setError(rawMsg);
      }
    } finally {
      setLoading(false);
    }
  }, [companyId]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadFields();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadFields]);

  const filteredFields = useMemo(() => {
    return fields.filter((f) => {
      if (filterActivity !== "ALL" && f.activity_type !== filterActivity) {
        return false;
      }
      if (filterSegment !== "ALL") {
        const seg = normalizeFarmerSegment(f.farmer_segment);
        if (seg !== filterSegment) return false;
      }
      return true;
    });
  }, [fields, filterActivity, filterSegment]);

  async function handleAddField(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const cleanLabelEn = labelEn.trim();
    const cleanKey = slugifyFieldKey(fieldKey || cleanLabelEn);
    if (cleanLabelEn.length < 2) {
      setError("Please enter an English label for the question.");
      return;
    }
    if (!cleanKey) {
      setError("Please enter a valid field key.");
      return;
    }

    let optionsJson: Json = [];
    if (OPTION_FIELD_TYPES.has(fieldType)) {
      const list = optionsText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      if (list.length === 0) {
        setError("Enter comma-separated options for Select / Radio / Multi-Select fields.");
        return;
      }
      optionsJson = list;
    }

    if (selectedSectionIds.length === 0) {
      setError("Please select at least one target section.");
      return;
    }

    const targets = FORM_BUILDER_SECTIONS.filter((sec) =>
      selectedSectionIds.includes(sec.id)
    ).map((sec) => ({
      activity_type: sec.activity_type,
      farmer_segment: sec.farmer_segment,
    }));

    const parsedSort = clampNonNegativeNumber(sortOrder, true);
    if (
      sortOrder.trim() === "" ||
      !Number.isFinite(Number(sortOrder)) ||
      Number(sortOrder) < 0 ||
      !Number.isInteger(Number(sortOrder))
    ) {
      setError("Sort Order must be a non-negative whole number (0 or more).");
      return;
    }

    setSaving(true);
    try {
      const inserted = await createFormFieldsBatch({
        company_id: companyId,
        targets,
        field_key: cleanKey,
        label_en: cleanLabelEn,
        label_hi: labelHi.trim() || cleanLabelEn,
        field_type: fieldType,
        options_json: optionsJson,
        is_required: isRequired,
        sort_order: parsedSort,
      });

      setLabelEn("");
      setLabelHi("");
      setFieldKey("");
      setOptionsText("");
      setIsRequired(false);
      setNotice(
        `Added question to ${inserted.length} section(s) successfully.`
      );
      await loadFields();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to add custom field."
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleToggle(field: FormField) {
    setBusyId(field.id);
    setError(null);
    try {
      await toggleFormFieldActive(field.id, !field.is_active);
      setFields((prev) =>
        prev.map((f) =>
          f.id === field.id ? { ...f, is_active: !f.is_active } : f
        )
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to update field status."
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(field: FormField) {
    setBusyId(field.id);
    setError(null);
    try {
      await deleteFormField(field.id);
      setFields((prev) => prev.filter((f) => f.id !== field.id));
      setNotice(`Deleted "${field.label_en}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete field.");
    } finally {
      setBusyId(null);
    }
  }

  // Drag Lift reordering (pointer events for mouse + touch) + Up/Down fallback
  const listRef = useRef<HTMLUListElement | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragFromIndex, setDragFromIndex] = useState<number>(-1);
  const [dragOverIndex, setDragOverIndex] = useState<number>(-1);
  const [dragOffsetY, setDragOffsetY] = useState<number>(0);
  const [dragRowHeight, setDragRowHeight] = useState<number>(84);
  const dragStartYRef = useRef<number>(0);
  const [savingOrder, setSavingOrder] = useState(false);

  async function commitReorder(fromIdx: number, toIdx: number) {
    if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0) return;
    if (fromIdx >= filteredFields.length || toIdx >= filteredFields.length) return;

    const reorderedSubset = [...filteredFields];
    const [moved] = reorderedSubset.splice(fromIdx, 1);
    reorderedSubset.splice(toIdx, 0, moved);

    // Assign sequential sort_order (1, 2, 3...) to the reordered visible list
    const orderUpdates = reorderedSubset.map((f, idx) => ({
      id: f.id,
      sort_order: idx + 1,
    }));
    const newOrderMap = new Map(orderUpdates.map((u) => [u.id, u.sort_order]));

    const previousFields = fields;
    setFields((prev) =>
      prev
        .map((f) =>
          newOrderMap.has(f.id)
            ? { ...f, sort_order: newOrderMap.get(f.id)! }
            : f
        )
        .sort((a, b) => {
          const actCmp = a.activity_type.localeCompare(b.activity_type);
          if (actCmp !== 0) return actCmp;
          return a.sort_order - b.sort_order;
        })
    );

    setSavingOrder(true);
    setError(null);
    try {
      await batchUpdateFormFieldOrders(orderUpdates);
      setNotice("Question order saved and synced to /field.");
    } catch (err) {
      setFields(previousFields);
      setError(
        err instanceof Error ? err.message : "Failed to save question order."
      );
    } finally {
      setSavingOrder(false);
    }
  }

  function handleDragPointerDown(
    e: ReactPointerEvent<HTMLButtonElement>,
    fieldId: string,
    index: number
  ) {
    if (savingOrder) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const liEl = listRef.current?.children[index] as HTMLElement | undefined;
    const measured = liEl ? liEl.getBoundingClientRect().height : 84;
    setDragRowHeight(measured);
    dragStartYRef.current = e.clientY;
    setDraggingId(fieldId);
    setDragFromIndex(index);
    setDragOverIndex(index);
    setDragOffsetY(0);
  }

  function handleDragPointerMove(e: ReactPointerEvent<HTMLButtonElement>) {
    if (!draggingId || dragFromIndex < 0) return;
    const deltaY = e.clientY - dragStartYRef.current;
    setDragOffsetY(deltaY);
    const indexDelta = Math.round(deltaY / Math.max(48, dragRowHeight));
    const targetIdx = Math.max(
      0,
      Math.min(filteredFields.length - 1, dragFromIndex + indexDelta)
    );
    if (targetIdx !== dragOverIndex) {
      setDragOverIndex(targetIdx);
    }
  }

  function handleDragPointerEnd() {
    if (!draggingId) return;
    const from = dragFromIndex;
    const to = dragOverIndex;
    setDraggingId(null);
    setDragFromIndex(-1);
    setDragOverIndex(-1);
    setDragOffsetY(0);
    if (from !== to) {
      void commitReorder(from, to);
    }
  }

  return (
    <div className="grid gap-5 lg:grid-cols-12">
      {/* Left: Add New Custom Field Form */}
      <section className="rounded-2xl border border-slate-200/85 bg-white p-5 shadow-sm lg:col-span-5">
        <div className="mb-4 flex items-center gap-2 border-b border-slate-100 pb-3">
          <Plus className="h-4 w-4 text-emerald-700" />
          <h3 className="text-sm font-bold text-slate-900">
            Add Custom Form Question
          </h3>
        </div>

        {!hasSegmentColumn && (
          <div className="mb-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <span>
              Add column <code className="font-mono">farmer_segment text default &apos;all&apos;</code>{" "}
              to <code className="font-mono">form_fields</code> in Supabase to save
              segment-specific questions.
            </span>
          </div>
        )}

        <form onSubmit={handleAddField} className="space-y-3.5">
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-emerald-800">
                Target Sections (select 1 or more) *
              </span>
              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-900">
                {selectedSectionIds.length} selected
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50/40 p-2">
              {FORM_BUILDER_SECTIONS.map((sec) => {
                const checked = selectedSectionIds.includes(sec.id);
                return (
                  <button
                    key={sec.id}
                    type="button"
                    aria-pressed={checked}
                    onClick={() =>
                      toggleSectionSelection(sec.id, setSelectedSectionIds)
                    }
                    className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-left text-[11px] font-bold transition ${
                      checked
                        ? "border-emerald-700 bg-emerald-700 text-white shadow-2xs"
                        : "border-slate-200 bg-white text-slate-700 hover:border-emerald-400"
                    }`}
                  >
                    <span
                      className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                        checked
                          ? "border-white/70 bg-white/20 text-white"
                          : "border-slate-300 bg-slate-50 text-transparent"
                      }`}
                    >
                      <Check className="h-3 w-3" strokeWidth={3} />
                    </span>
                    <span className="truncate">{sec.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label
              htmlFor="fb-label-en"
              className="mb-1 block text-xs font-semibold text-slate-700"
            >
              Question Label (English) *
            </label>
            <input
              id="fb-label-en"
              type="text"
              value={labelEn}
              onChange={(e) => {
                setLabelEn(e.target.value);
                if (!fieldKey) {
                  setFieldKey(slugifyFieldKey(e.target.value));
                }
              }}
              placeholder="e.g. Competitor Brand Used"
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
            />
          </div>

          <div>
            <label
              htmlFor="fb-label-hi"
              className="mb-1 block text-xs font-semibold text-slate-700"
            >
              Question Label (Hindi / हिंदी)
            </label>
            <input
              id="fb-label-hi"
              type="text"
              value={labelHi}
              onChange={(e) => setLabelHi(e.target.value)}
              placeholder="उदा. उपयोग किया गया अन्य ब्रांड"
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label
                htmlFor="fb-key"
                className="mb-1 block text-xs font-semibold text-slate-700"
              >
                Field Key
              </label>
              <input
                id="fb-key"
                type="text"
                value={fieldKey}
                onChange={(e) => setFieldKey(slugifyFieldKey(e.target.value))}
                placeholder="competitor_brand"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 outline-none focus:border-emerald-600"
              />
            </div>
            <div>
              <label
                htmlFor="fb-order"
                className="mb-1 block text-xs font-semibold text-slate-700"
              >
                Sort Order
              </label>
              <input
                id="fb-order"
                type="number"
                min={0}
                step={1}
                value={sortOrder}
                onKeyDown={blockNegativeKeyDown}
                onChange={(e) =>
                  setSortOrder(clampNonNegativeString(e.target.value))
                }
                onBlur={() => {
                  const parsed = clampNonNegativeNumber(sortOrder, true);
                  setSortOrder(String(parsed));
                }}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-emerald-600"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="fb-type"
              className="mb-1 block text-xs font-semibold text-slate-700"
            >
              Field Type
            </label>
            <select
              id="fb-type"
              value={fieldType}
              onChange={(e) => setFieldType(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-emerald-600"
            >
              {FIELD_TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>

          {OPTION_FIELD_TYPES.has(fieldType) && (
            <div>
              <label
                htmlFor="fb-options"
                className="mb-1 block text-xs font-semibold text-slate-700"
              >
                Options (comma-separated) *
              </label>
              <input
                id="fb-options"
                type="text"
                value={optionsText}
                onChange={(e) => setOptionsText(e.target.value)}
                placeholder="e.g. Dekalb, Pioneer, Syngenta, Local"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-emerald-600"
              />
            </div>
          )}

          <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-800">
            <input
              type="checkbox"
              checked={isRequired}
              onChange={(e) => setIsRequired(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
            />
            <span>Required question on /field</span>
          </label>

          {error && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-800">
              <span className="flex min-w-0 flex-1 items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                <span>{error}</span>
              </span>
              <button
                type="button"
                onClick={() => void loadFields()}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-red-300 bg-white px-2.5 py-1 text-[11px] font-bold text-red-800 hover:bg-red-100"
              >
                Retry
              </button>
            </div>
          )}

          {notice && (
            <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-900">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
              <span>{notice}</span>
            </div>
          )}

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
            <span>{saving ? "Saving..." : "Add Question"}</span>
          </button>
        </form>
      </section>

      {/* Right: Existing Form Fields List */}
      <section className="overflow-hidden rounded-2xl border border-slate-200/85 bg-white shadow-sm lg:col-span-7">
        <div className="space-y-3 border-b border-slate-100 p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ListChecks className="h-4 w-4 text-emerald-700" />
              <h3 className="text-sm font-bold text-slate-900">
                Configured Questions ({filteredFields.length})
              </h3>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <select
              aria-label="Filter questions by activity type"
              value={filterActivity}
              onChange={(e) => setFilterActivity(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 outline-none focus:border-emerald-600"
            >
              <option value="ALL">All Activity Types</option>
              {FORM_BUILDER_ACTIVITY_TYPES.map((typeLabel) => (
                <option key={typeLabel} value={typeLabel}>
                  {typeLabel}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter questions by farmer segment"
              value={filterSegment}
              onChange={(e) => setFilterSegment(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 outline-none focus:border-emerald-600"
            >
              <option value="ALL">All Segments (View All)</option>
              {FARMER_SEGMENT_OPTIONS.map((seg) => (
                <option key={seg.value} value={seg.value}>
                  {seg.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {loading ? (
          <div className="space-y-2 p-4">
            <div className="h-16 animate-pulse rounded-xl bg-slate-100" />
            <div className="h-16 animate-pulse rounded-xl bg-slate-100" />
          </div>
        ) : filteredFields.length === 0 ? (
          <p className="p-8 text-center text-xs text-slate-500">
            No custom questions match these filters yet.
          </p>
        ) : (
          <ul ref={listRef} className="divide-y divide-slate-100">
            {filteredFields.map((field, index) => {
              const segMeta = getFarmerSegmentMeta(field.farmer_segment);
              const busy = busyId === field.id;
              const isDragging = draggingId === field.id;

              // Compute smooth sibling shift while dragging
              let translateY = 0;
              if (isDragging) {
                translateY = dragOffsetY;
              } else if (draggingId && dragFromIndex >= 0 && dragOverIndex >= 0) {
                const shift = dragRowHeight;
                if (dragFromIndex < dragOverIndex && index > dragFromIndex && index <= dragOverIndex) {
                  translateY = -shift;
                } else if (
                  dragFromIndex > dragOverIndex &&
                  index >= dragOverIndex &&
                  index < dragFromIndex
                ) {
                  translateY = shift;
                }
              }

              return (
                <li
                  key={field.id}
                  style={{
                    transform:
                      translateY !== 0
                        ? `translate3d(0, ${translateY}px, 0)`
                        : undefined,
                  }}
                  className={`relative flex items-start justify-between gap-2.5 p-4 transition-shadow ${
                    isDragging
                      ? "z-20 scale-[1.02] rounded-xl bg-white shadow-xl ring-2 ring-emerald-500"
                      : draggingId
                        ? "transition-transform duration-200 ease-out"
                        : ""
                  } ${
                    !isDragging
                      ? field.is_active
                        ? "bg-white"
                        : "bg-slate-50/80 opacity-65"
                      : ""
                  }`}
                >
                  {/* Drag Lift handle (mouse + touch) */}
                  <button
                    type="button"
                    aria-label={`Drag to reorder ${field.label_en}`}
                    title="Drag to reorder"
                    onPointerDown={(e) => handleDragPointerDown(e, field.id, index)}
                    onPointerMove={handleDragPointerMove}
                    onPointerUp={handleDragPointerEnd}
                    onPointerCancel={handleDragPointerEnd}
                    className="mt-0.5 flex h-8 w-7 shrink-0 cursor-grab touch-none items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-emerald-700 active:cursor-grabbing"
                  >
                    <GripVertical className="h-4 w-4" />
                  </button>

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${segMeta.badgeClass}`}
                      >
                        {segMeta.shortLabel}
                      </span>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600">
                        {field.field_type}
                      </span>
                      {field.is_required && (
                        <span className="rounded bg-red-50 px-1.5 py-0.5 text-[10px] font-bold text-red-700">
                          Required
                        </span>
                      )}
                      <span className="text-[10px] font-medium text-slate-400">
                        #{field.sort_order}
                      </span>
                    </div>
                    <p className="text-sm font-bold text-slate-900">
                      {field.label_en}
                    </p>
                    {field.label_hi && (
                      <p className="text-xs text-slate-600">{field.label_hi}</p>
                    )}
                    <p className="text-[11px] text-slate-500">
                      {field.activity_type} •{" "}
                      <code className="font-mono text-[10px]">{field.field_key}</code>
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center">
                    {/* Up / Down fallback controls */}
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        disabled={savingOrder || index === 0}
                        onClick={() => void commitReorder(index, index - 1)}
                        title="Move up"
                        aria-label={`Move ${field.label_en} up`}
                        className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-emerald-700 disabled:opacity-30"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={savingOrder || index === filteredFields.length - 1}
                        onClick={() => void commitReorder(index, index + 1)}
                        title="Move down"
                        aria-label={`Move ${field.label_en} down`}
                        className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-emerald-700 disabled:opacity-30"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => openCloneModal(field)}
                        title="Copy to Other Sections"
                        aria-label={`Copy ${field.label_en} to other sections`}
                        className="rounded-lg p-1.5 text-slate-500 transition hover:bg-sky-50 hover:text-sky-700 disabled:opacity-40"
                      >
                        <Copy className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => openEditModal(field)}
                        title="Edit question"
                        aria-label={`Edit ${field.label_en}`}
                        className="rounded-lg p-1.5 text-slate-500 transition hover:bg-emerald-50 hover:text-emerald-700 disabled:opacity-40"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleToggle(field)}
                        title={field.is_active ? "Deactivate" : "Activate"}
                        className="rounded-lg p-1.5 text-slate-600 transition hover:bg-slate-100 disabled:opacity-40"
                      >
                        {field.is_active ? (
                          <ToggleRight className="h-5 w-5 text-emerald-700" />
                        ) : (
                          <ToggleLeft className="h-5 w-5 text-slate-400" />
                        )}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDelete(field)}
                        title="Delete question"
                        className="rounded-lg p-1.5 text-slate-500 transition hover:bg-red-50 hover:text-red-700 disabled:opacity-40"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Edit Preexisting Question Modal */}
      {editingField && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
          onClick={() => setEditingField(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Edit Form Question"
            className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 bg-gradient-to-r from-emerald-900 to-emerald-700 px-5 py-4 text-white">
              <div className="flex items-center gap-2">
                <Pencil className="h-4 w-4 text-emerald-200" />
                <div>
                  <h2 className="text-base font-bold leading-tight">
                    Edit Question
                  </h2>
                  <p className="text-[11px] text-emerald-100">
                    {editingField.activity_type}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingField(null)}
                aria-label="Close edit modal"
                className="rounded-lg p-1 text-white/80 hover:bg-white/15 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-3.5 p-5">
              <div>
                <label
                  htmlFor="edit-fb-segment"
                  className="mb-1 block text-xs font-semibold text-emerald-800"
                >
                  Target Segment
                </label>
                <select
                  id="edit-fb-segment"
                  value={editSegment}
                  onChange={(e) => setEditSegment(e.target.value)}
                  className="w-full rounded-xl border-2 border-emerald-400 bg-emerald-50/40 px-3 py-2 text-sm font-bold text-emerald-950 outline-none focus:border-emerald-700"
                >
                  {FARMER_SEGMENT_OPTIONS.map((seg) => (
                    <option key={seg.value} value={seg.value}>
                      {seg.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="edit-fb-en"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Question Label (English) *
                </label>
                <input
                  id="edit-fb-en"
                  type="text"
                  value={editLabelEn}
                  onChange={(e) => setEditLabelEn(e.target.value)}
                  required
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
                />
              </div>

              <div>
                <label
                  htmlFor="edit-fb-hi"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Question Label (Hindi / हिंदी)
                </label>
                <input
                  id="edit-fb-hi"
                  type="text"
                  value={editLabelHi}
                  onChange={(e) => setEditLabelHi(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
                />
              </div>

              <div>
                <label
                  htmlFor="edit-fb-type"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Field Type
                </label>
                <select
                  id="edit-fb-type"
                  value={editFieldType}
                  onChange={(e) => setEditFieldType(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-emerald-600"
                >
                  {FIELD_TYPES.map((ft) => (
                    <option key={ft.value} value={ft.value}>
                      {ft.label}
                    </option>
                  ))}
                </select>
              </div>

              {OPTION_FIELD_TYPES.has(editFieldType) && (
                <div>
                  <label
                    htmlFor="edit-fb-options"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Dropdown Options (comma-separated) *
                  </label>
                  <input
                    id="edit-fb-options"
                    type="text"
                    value={editOptionsText}
                    onChange={(e) => setEditOptionsText(e.target.value)}
                    placeholder="e.g. Option A, Option B, Option C"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-emerald-600"
                  />
                </div>
              )}

              <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800">
                <input
                  type="checkbox"
                  checked={editIsRequired}
                  onChange={(e) => setEditIsRequired(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                />
                <span>Required question</span>
              </label>

              {editError && (
                <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-800">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                  <span>{editError}</span>
                </div>
              )}

              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setEditingField(null)}
                  disabled={editSaving}
                  className="flex-1 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editSaving}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
                >
                  {editSaving ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}
                  <span>{editSaving ? "Saving..." : "Save Changes"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Copy to Other Sections Modal */}
      {cloningField && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
          onClick={() => setCloningField(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Copy Question to Other Sections"
            className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 bg-gradient-to-r from-sky-900 to-sky-700 px-5 py-4 text-white">
              <div className="flex items-center gap-2">
                <Copy className="h-4 w-4 text-sky-200" />
                <div>
                  <h2 className="text-base font-bold leading-tight">
                    Copy to Other Sections
                  </h2>
                  <p className="truncate text-[11px] text-sky-100">
                    {cloningField.label_en}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCloningField(null)}
                aria-label="Close copy modal"
                className="rounded-lg p-1 text-white/80 hover:bg-white/15 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmClone} className="space-y-4 p-5">
              <p className="text-xs text-slate-600">
                Select one or more target sections to clone this question into
                (keeps exact Hindi/English labels, options, and type):
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                {FORM_BUILDER_SECTIONS.map((sec) => {
                  const isSource =
                    sec.activity_type === cloningField.activity_type &&
                    sec.farmer_segment ===
                      normalizeFarmerSegment(cloningField.farmer_segment);
                  const checked = cloneSectionIds.includes(sec.id);
                  return (
                    <button
                      key={sec.id}
                      type="button"
                      disabled={isSource}
                      aria-pressed={checked}
                      onClick={() =>
                        toggleSectionSelection(sec.id, setCloneSectionIds)
                      }
                      className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-left text-[11px] font-bold transition ${
                        isSource
                          ? "cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400"
                          : checked
                            ? "border-sky-700 bg-sky-700 text-white"
                            : "border-slate-200 bg-white text-slate-700 hover:border-sky-400"
                      }`}
                    >
                      <span
                        className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                          checked
                            ? "border-white/70 bg-white/20 text-white"
                            : "border-slate-300 bg-slate-50 text-transparent"
                        }`}
                      >
                        <Check className="h-3 w-3" strokeWidth={3} />
                      </span>
                      <span className="truncate">
                        {sec.label}
                        {isSource ? " (source)" : ""}
                      </span>
                    </button>
                  );
                })}
              </div>

              {cloneError && (
                <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-800">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                  <span>{cloneError}</span>
                </div>
              )}

              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setCloningField(null)}
                  disabled={cloneSaving}
                  className="flex-1 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={cloneSaving || cloneSectionIds.length === 0}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-sky-700 px-4 py-2.5 text-xs font-bold text-white hover:bg-sky-800 disabled:opacity-60"
                >
                  {cloneSaving ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                  <span>
                    {cloneSaving
                      ? "Copying..."
                      : `Copy (${cloneSectionIds.length})`}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
