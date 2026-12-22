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
      return NextResponse.json(
        { error: `Failed to load form fields: ${fallback.error.message}` },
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
  const auth = await requireAdminSession(request, { requireZonalHead: true });
  if (!auth.ok) return auth.response;

  try {
    const body = (await request.json().catch(() => null)) as {
      activity_type?: unknown;
      farmer_segment?: unknown;
      field_key?: unknown;
      label_en?: unknown;
      label_hi?: unknown;
      field_type?: unknown;
      options_json?: unknown;
      is_required?: unknown;
      sort_order?: unknown;
    } | null;

    const activityType =
      typeof body?.activity_type === "string" ? body.activity_type.trim() : "";
    const farmerSegment =
      typeof body?.farmer_segment === "string" && body.farmer_segment.trim()
        ? body.farmer_segment.trim()
        : "all";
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

    if (!activityType || !labelEn || !fieldKey) {
      return NextResponse.json(
        { error: "activity_type and label_en are required." },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdminClient();
    const { data, error } = await supabase
      .from("form_fields")
      .insert({
        company_id: auth.session.company_id,
        activity_type: activityType,
        farmer_segment: farmerSegment,
        field_key: fieldKey,
        label_en: labelEn,
        label_hi: labelHi,
        field_type: fieldType,
        options_json: safeOptions,
        is_required: Boolean(body?.is_required),
        sort_order: Number(body?.sort_order ?? 1),
        is_active: true,
      })
      .select("*")
      .single();

    if (error) {
      return NextResponse.json(
        { error: `Failed to create field: ${error.message}` },
        { status: 500 }
      );
    }

    return NextResponse.json({ field: data }, { status: 201 });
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
