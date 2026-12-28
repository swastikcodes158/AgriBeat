"use client";

import { ChevronDown, ListChecks } from "lucide-react";
import { t, type Lang } from "@/lib/i18n";
import {
  blockNegativeKeyDown,
  clampNonNegativeNumber,
} from "@/lib/numberInput";
import type { FormField, Json } from "@/types/database";

export type CustomResponseMap = Record<string, string | number | boolean | string[]>;

interface ParsedOption {
  value: string;
  label: string;
}

function parseOptions(optionsJson: Json | null, lang: Lang): ParsedOption[] {
  if (!optionsJson) return [];
  if (Array.isArray(optionsJson)) {
    return optionsJson
      .map((item): ParsedOption | null => {
        if (typeof item === "string" || typeof item === "number") {
          return { value: String(item), label: String(item) };
        }
        if (item && typeof item === "object" && !Array.isArray(item)) {
          const obj = item as Record<string, Json | undefined>;
          const val = String(obj.value ?? obj.label_en ?? obj.label ?? "");
          if (!val) return null;
          const label =
            lang === "hi"
              ? String(obj.label_hi ?? obj.label_en ?? obj.label ?? val)
              : String(obj.label_en ?? obj.label ?? val);
          return { value: val, label };
        }
        return null;
      })
      .filter((x): x is ParsedOption => x !== null);
  }
  return [];
}

export function getFieldLabel(field: FormField, lang: Lang): string {
  if (lang === "hi" && field.label_hi !== null && field.label_hi !== undefined && String(field.label_hi).trim().length > 0) {
    return String(field.label_hi);
  }
  return field.label_en;
}

interface DynamicCustomFieldsProps {
  fields: FormField[];
  loading: boolean;
  values: CustomResponseMap;
  previousValues?: CustomResponseMap | null;
  lang: Lang;
  segmentBadge?: {
    label: string;
    className: string;
  } | null;
  onChange: (fieldKey: string, value: string | number | boolean | string[]) => void;
}

function formatPreviousAnswer(
  val: string | number | boolean | string[] | undefined,
  lang: Lang
): string {
  if (val === undefined || val === null || val === "") return "";
  if (typeof val === "boolean") return val ? t(lang, "yes") : t(lang, "no");
  if (Array.isArray(val)) return val.join(", ");
  return String(val);
}

export function DynamicCustomFields({
  fields,
  loading,
  values,
  previousValues = null,
  lang,
  segmentBadge = null,
  onChange,
}: DynamicCustomFieldsProps) {
  if (loading) {
    return (
      <section className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-xs">
        <p className="text-xs font-medium text-slate-500">
          {t(lang, "loadingFields")}
        </p>
        <div className="mt-2.5 space-y-2">
          <div className="h-10 animate-pulse rounded-xl bg-slate-100" />
          <div className="h-10 animate-pulse rounded-xl bg-slate-100" />
        </div>
      </section>
    );
  }

  if (fields.length === 0) {
    return (
      <section className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 px-3.5 py-3 text-xs text-slate-500">
        {t(lang, "noCustomFields")}
      </section>
    );
  }

  return (
    <section className="space-y-3.5 rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-xs">
      <div className="space-y-2 border-b border-slate-100 pb-2.5">
        <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-700">
          <ListChecks className="h-3.5 w-3.5 text-emerald-700" />
          <span>{t(lang, "customFieldsHeading")}</span>
        </div>
        {segmentBadge && (
          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${segmentBadge.className}`}
          >
            {segmentBadge.label}
          </span>
        )}
      </div>

      {fields.map((field) => {
        const label = getFieldLabel(field, lang);
        const rawType = String(field.field_type ?? "text").trim().toLowerCase();
        const options = parseOptions(field.options_json, lang);
        const currentValue = values[field.field_key];
        const fieldId = `cf-${field.field_key}`;

        return (
          <div key={field.id} className="space-y-1.5">
            <label
              htmlFor={fieldId}
              className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-slate-800"
            >
              <span>{label}</span>
              {field.is_required && (
                <span className="rounded bg-red-50 px-1.5 py-0.5 text-[10px] font-bold text-red-700">
                  * {t(lang, "requiredBadge")}
                </span>
              )}
            </label>

            {rawType === "textarea" ? (
              <textarea
                id={fieldId}
                rows={3}
                value={typeof currentValue === "string" ? currentValue : ""}
                onChange={(e) => onChange(field.field_key, e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
              />
            ) : rawType === "number" || rawType === "integer" || rawType === "decimal" ? (
              <input
                id={fieldId}
                type="number"
                inputMode="decimal"
                min={0}
                step={rawType === "integer" ? "1" : "any"}
                value={currentValue === undefined ? "" : String(currentValue)}
                onKeyDown={blockNegativeKeyDown}
                onChange={(e) =>
                  onChange(
                    field.field_key,
                    e.target.value === ""
                      ? ""
                      : clampNonNegativeNumber(
                          e.target.value,
                          rawType === "integer"
                        )
                  )
                }
                onBlur={(e) =>
                  onChange(
                    field.field_key,
                    e.target.value === ""
                      ? ""
                      : clampNonNegativeNumber(
                          e.target.value,
                          rawType === "integer"
                        )
                  )
                }
                className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
              />
            ) : rawType === "date" ? (
              <input
                id={fieldId}
                type="date"
                value={typeof currentValue === "string" ? currentValue : ""}
                onChange={(e) => onChange(field.field_key, e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
              />
            ) : rawType === "select" || rawType === "dropdown" ? (
              <div className="relative">
                <select
                  id={fieldId}
                  value={typeof currentValue === "string" ? currentValue : ""}
                  onChange={(e) => onChange(field.field_key, e.target.value)}
                  className="min-h-[44px] w-full appearance-none rounded-xl border border-slate-300 bg-white py-2.5 pl-3 pr-9 text-sm font-medium text-slate-900 outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
                >
                  <option value="">{t(lang, "selectOption")}</option>
                  {options.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              </div>
            ) : rawType === "radio" ? (
              <div className="flex flex-wrap gap-2">
                {options.map((opt) => {
                  const selected = currentValue === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => onChange(field.field_key, opt.value)}
                      className={`min-h-[40px] rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                        selected
                          ? "border-emerald-700 bg-emerald-700 text-white"
                          : "border-slate-300 bg-white text-slate-700 hover:border-emerald-400"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            ) : rawType === "multi_select" || rawType === "multiselect" ? (
              <div className="flex flex-wrap gap-2">
                {options.map((opt) => {
                  const list = Array.isArray(currentValue) ? currentValue : [];
                  const selected = list.includes(opt.value);
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => {
                        const next = selected
                          ? list.filter((v) => v !== opt.value)
                          : [...list, opt.value];
                        onChange(field.field_key, next);
                      }}
                      className={`min-h-[40px] rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                        selected
                          ? "border-emerald-700 bg-emerald-50 text-emerald-900 ring-1 ring-emerald-700"
                          : "border-slate-300 bg-white text-slate-700 hover:border-emerald-400"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            ) : rawType === "boolean" || rawType === "checkbox" ? (
              <div className="grid grid-cols-2 gap-2">
                {[
                  { val: true, label: t(lang, "yes") },
                  { val: false, label: t(lang, "no") },
                ].map((choice) => {
                  const selected = currentValue === choice.val;
                  return (
                    <button
                      key={String(choice.val)}
                      type="button"
                      onClick={() => onChange(field.field_key, choice.val)}
                      className={`min-h-[42px] rounded-xl border text-xs font-bold transition ${
                        selected
                          ? "border-emerald-700 bg-emerald-700 text-white"
                          : "border-slate-300 bg-white text-slate-700 hover:border-emerald-400"
                      }`}
                    >
                      {choice.label}
                    </button>
                  );
                })}
              </div>
            ) : (
              <input
                id={fieldId}
                type="text"
                value={typeof currentValue === "string" ? currentValue : ""}
                onChange={(e) => onChange(field.field_key, e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
              />
            )}

            {previousValues && (() => {
              const prevFormatted = formatPreviousAnswer(
                previousValues[field.field_key],
                lang
              );
              if (!prevFormatted) return null;
              return (
                <p className="text-[11px] font-medium text-indigo-700">
                  {t(lang, "prevAnswerPrefix")}:{" "}
                  <span className="font-semibold">{prevFormatted}</span>
                </p>
              );
            })()}
          </div>
        );
      })}
    </section>
  );
}
