import { NextResponse, type NextRequest } from "next/server";
import { requireAdminSession } from "@/lib/serverAuth";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";
import type { FormField, Json } from "@/types/database";

export async function GET(request: NextRequest) {
  const auth = await requireAdminSession(request);
  if (!auth.ok) return auth.response;

  try {
    const supabase = getSupabaseAdminClient();
    const companyId = auth.session.company_id;
    const colsWithSegment =
      "id, company_id, activity_type, field_key, label_en, label_hi, field_type, options_json, is_required, sort_order, is_active, farmer_segment";
    const colsBase =
      "id, company_id, activity_type, field_key, label_en, label_hi, field_type, options_json, is_required, sort_order, is_active";

    const primary = await supabase
      .from("form_fields")
      .select(colsWithSegment)
      .eq("company_id", companyId)
      .order("activity_type", { ascending: true })
      .order("sort_order", { ascending: true });

    if (!primary.error) {
      return NextResponse.json({
        fields: (primary.data ?? []) as unknown as FormField[],
        hasSegmentColumn: true,
      });
    }

    const fallback = await supabase
      .from("form_fields")
      .select(colsBase)
      .eq("company_id", companyId)
      .order("activity_type", { ascending: true })
      .order("sort_order", { ascending: true });

    if (fallback.error) {
      const msg = fallback.error.message;
      const isPerm = msg.toLowerCase().includes("permission denied");
      return NextResponse.json(
        {
          error: isPerm
            ? "Permission denied reading form_fields. Verify SUPABASE_SERVICE_ROLE_KEY is set on the server (or grant SELECT to service_role) and tap Retry."
            : `Failed to load form fields: ${msg}`,
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      fields: (fallback.data ?? []) as unknown as FormField[],
      hasSegmentColumn: false,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Unexpected error loading form fields.",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAdminSession(request);
  if (!auth.ok) return auth.response;

  try {
    const body = (await request.json().catch(() => null)) as {
      activity_type?: unknown;
      farmer_segment?: unknown;
      targets?: Array<{ activity_type?: unknown; farmer_segment?: unknown }>;
      field_key?: unknown;
      label_en?: unknown;
      label_hi?: unknown;
      field_type?: unknown;
      options_json?: unknown;
      is_required?: unknown;
      sort_order?: unknown;
    } | null;

    const labelEn =
      typeof body?.label_en === "string" ? body.label_en.trim() : "";
    const labelHi =
      typeof body?.label_hi === "string" && body.label_hi.trim()
        ? body.label_hi.trim()
        : labelEn;
    const fieldType =
      typeof body?.field_type === "string" ? body.field_type.trim() : "text";
    const rawKey =
      typeof body?.field_key === "string" ? body.field_key.trim() : "";
    const fieldKey =
      rawKey ||
      labelEn
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "")
        .slice(0, 48);

    const safeOptions: Json = Array.isArray(body?.options_json)
      ? body.options_json.map((o) => String(o).trim()).filter(Boolean)
      : [];

    // Support both batch `targets: [{ activity_type, farmer_segment }]` and single legacy payload
    const rawTargets = Array.isArray(body?.targets) && body.targets.length > 0
      ? body.targets
      : [
          {
            activity_type: body?.activity_type,
            farmer_segment: body?.farmer_segment,
          },
        ];

    const seenKeys = new Set<string>();
    const targets: Array<{ activity_type: string; farmer_segment: string }> = [];
    for (const t of rawTargets) {
      const aType =
        typeof t?.activity_type === "string" ? t.activity_type.trim() : "";
      const fSeg =
        typeof t?.farmer_segment === "string" && t.farmer_segment.trim()
          ? t.farmer_segment.trim()
          : "all";
      if (!aType) continue;
      const dedupeKey = `${aType}::${fSeg}`;
      if (seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);
      targets.push({ activity_type: aType, farmer_segment: fSeg });
    }

    if (targets.length === 0 || !labelEn || !fieldKey) {
      return NextResponse.json(
        { error: "At least one target section and label_en are required." },
        { status: 400 }
      );
    }

    const rawSortOrder = Number(body?.sort_order ?? 0);
    if (
      !Number.isFinite(rawSortOrder) ||
      !Number.isInteger(rawSortOrder) ||
      rawSortOrder < 0
    ) {
      return NextResponse.json(
        { error: "sort_order must be a non-negative integer (0 or more)." },
        { status: 400 }
      );
    }
    const sortOrder = rawSortOrder;
    const isRequired = Boolean(body?.is_required);

    const rowsToInsert = targets.map((t) => ({
      company_id: auth.session.company_id,
      activity_type: t.activity_type,
      farmer_segment: t.farmer_segment,
      field_key: fieldKey,
      label_en: labelEn,
      label_hi: labelHi,
      field_type: fieldType,
      options_json: safeOptions,
      is_required: isRequired,
      sort_order: sortOrder,
      is_active: true,
    }));

    const supabase = getSupabaseAdminClient();
    const { data, error } = await supabase
      .from("form_fields")
      .insert(rowsToInsert)
      .select("*");

    if (error) {
      return NextResponse.json(
        { error: `Failed to create field(s): ${error.message}` },
        { status: 500 }
      );
    }

    const inserted = (data ?? []) as unknown as FormField[];
    return NextResponse.json(
      { field: inserted[0] ?? null, fields: inserted },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Unexpected error creating form field.",
      },
      { status: 500 }
    );
  }
}
