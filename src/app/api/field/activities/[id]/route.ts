import { NextResponse, type NextRequest } from "next/server";
import { isZonalHeadDesignation } from "@/lib/routing";
import { requireVerifiedSession } from "@/lib/serverAuth";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";
import type { Json } from "@/types/database";

/**
 * PATCH /api/field/activities/[id]
 * Securely updates an existing activity record in-place ("Update Previous Record Only / Edit Mistake").
 * Caller must either own the activity (emp_id === session.id) or be ZONAL_HEAD.
 */
export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireVerifiedSession(request);
  if (!auth.ok) return auth.response;

  try {
    const { id: activityId } = await context.params;
    if (!activityId) {
      return NextResponse.json(
        { error: "Activity id is required." },
        { status: 400 }
      );
    }

    const body = (await request.json().catch(() => null)) as {
      village_id?: unknown;
      hybrid_name?: unknown;
      farmer_id?: unknown;
      custom_responses_json?: unknown;
    } | null;

    const supabase = getSupabaseAdminClient();
    const { data: existing, error: fetchErr } = await supabase
      .from("activities")
      .select("id, company_id, emp_id")
      .eq("id", activityId)
      .eq("company_id", auth.session.company_id)
      .maybeSingle();

    if (fetchErr || !existing) {
      return NextResponse.json(
        { error: "Previous activity record not found." },
        { status: 404 }
      );
    }

    const isOwner = existing.emp_id === auth.session.id;
    const isZonalHead = isZonalHeadDesignation(auth.session.designation);
    if (!isOwner && !isZonalHead) {
      return NextResponse.json(
        {
          error:
            "Forbidden: You can only edit mistakes on your own activity records.",
        },
        { status: 403 }
      );
    }

    const updates: {
      village_id?: string;
      hybrid_name?: string | null;
      farmer_id?: string | null;
      custom_responses_json?: Json;
    } = {};

    if (typeof body?.village_id === "string" && body.village_id.trim()) {
      updates.village_id = body.village_id.trim();
    }
    if (body?.hybrid_name !== undefined) {
      updates.hybrid_name =
        typeof body.hybrid_name === "string" && body.hybrid_name.trim()
          ? body.hybrid_name.trim()
          : null;
    }
    if (body?.farmer_id !== undefined) {
      updates.farmer_id =
        typeof body.farmer_id === "string" && body.farmer_id.trim()
          ? body.farmer_id.trim()
          : null;
    }
    if (body?.custom_responses_json !== undefined) {
      updates.custom_responses_json = body.custom_responses_json as Json;
    }

    const { data, error } = await supabase
      .from("activities")
      .update(updates)
      .eq("id", activityId)
      .eq("company_id", auth.session.company_id)
      .select(
        "id, company_id, emp_id, village_id, activity_type, sub_type, hybrid_name, farmer_id, retailer_id, subject_mobile, custom_responses_json, gps_lat, gps_lng, gps_verified, point_awarded, activity_date"
      )
      .single();

    if (error) {
      return NextResponse.json(
        { error: `Failed to update activity: ${error.message}` },
        { status: 500 }
      );
    }

    return NextResponse.json({ activity: data });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Unexpected error updating activity.",
      },
      { status: 500 }
    );
  }
}
