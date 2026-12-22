import { NextResponse, type NextRequest } from "next/server";
import { requireAdminSession } from "@/lib/serverAuth";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";
import type { Json } from "@/types/database";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminSession(request, { requireZonalHead: true });
  if (!auth.ok) return auth.response;

  try {
    const { id: fieldId } = await context.params;
    const body = (await request.json().catch(() => null)) as {
      farmer_segment?: unknown;
      label_en?: unknown;
      label_hi?: unknown;
      field_type?: unknown;
      options_json?: unknown;
      is_required?: unknown;
      is_active?: unknown;
    } | null;

    if (!fieldId) {
      return NextResponse.json({ error: "Field id is required." }, { status: 400 });
    }

    const supabase = getSupabaseAdminClient();

    // Toggle-only update
    if (
      typeof body?.is_active === "boolean" &&
      body.label_en === undefined
    ) {
      const { error } = await supabase
        .from("form_fields")
        .update({ is_active: body.is_active })
        .eq("id", fieldId)
        .eq("company_id", auth.session.company_id);

      if (error) {
        return NextResponse.json(
          { error: `Failed to update field status: ${error.message}` },
          { status: 500 }
        );
      }
      return NextResponse.json({ ok: true });
    }

    const labelEn =
      typeof body?.label_en === "string" ? body.label_en.trim() : "";
    if (!labelEn) {
      return NextResponse.json(
        { error: "Question label (English) is required." },
        { status: 400 }
      );
    }

    const safeOptions: Json = Array.isArray(body?.options_json)
      ? body.options_json.map((o) => String(o).trim()).filter(Boolean)
      : [];

    const { data, error } = await supabase
      .from("form_fields")
      .update({
        farmer_segment:
          typeof body?.farmer_segment === "string" && body.farmer_segment.trim()
            ? body.farmer_segment.trim()
            : "all",
        label_en: labelEn,
        label_hi:
          typeof body?.label_hi === "string" && body.label_hi.trim()
            ? body.label_hi.trim()
            : labelEn,
        field_type:
          typeof body?.field_type === "string" ? body.field_type.trim() : "text",
        options_json: safeOptions,
        is_required: Boolean(body?.is_required),
      })
      .eq("id", fieldId)
      .eq("company_id", auth.session.company_id)
      .select("*")
      .single();

    if (error) {
      return NextResponse.json(
        { error: `Failed to update question: ${error.message}` },
        { status: 500 }
      );
    }

    return NextResponse.json({ field: data });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Unexpected error updating form field.",
      },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminSession(request, { requireZonalHead: true });
  if (!auth.ok) return auth.response;

  try {
    const { id: fieldId } = await context.params;
    if (!fieldId) {
      return NextResponse.json({ error: "Field id is required." }, { status: 400 });
    }

    const supabase = getSupabaseAdminClient();
    const { error } = await supabase
      .from("form_fields")
      .delete()
      .eq("id", fieldId)
      .eq("company_id", auth.session.company_id);

    if (error) {
      return NextResponse.json(
        { error: `Failed to delete field: ${error.message}` },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Unexpected error deleting form field.",
      },
      { status: 500 }
    );
  }
}
