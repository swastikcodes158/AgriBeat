import { NextResponse, type NextRequest } from "next/server";
import { requireAdminSession } from "@/lib/serverAuth";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";
import type { CompanyPosition } from "@/types/database";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminSession(request, {
    requireHierarchyEditor: true,
  });
  if (!auth.ok) return auth.response;

  try {
    const { id } = await context.params;
    const body = (await request.json().catch(() => null)) as {
      position_name?: unknown;
      rank_level?: unknown;
      can_edit_hierarchy?: unknown;
    } | null;

    if (!id) {
      return NextResponse.json(
        { error: "Position id is required." },
        { status: 400 }
      );
    }

    const updates: Partial<CompanyPosition> = {};
    if (typeof body?.position_name === "string") {
      const clean = body.position_name.trim();
      if (clean.length < 2) {
        return NextResponse.json(
          { error: "Position name must be at least 2 characters." },
          { status: 400 }
        );
      }
      updates.position_name = clean;
    }
    if (body?.rank_level !== undefined) {
      const rankNum = Number(body.rank_level);
      if (!Number.isFinite(rankNum) || rankNum < 1) {
        return NextResponse.json(
          { error: "Rank level must be a positive integer (>= 1)." },
          { status: 400 }
        );
      }
      updates.rank_level = Math.round(rankNum);
    }
    if (typeof body?.can_edit_hierarchy === "boolean") {
      updates.can_edit_hierarchy = body.can_edit_hierarchy;
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json(
        { error: "No valid fields provided to update." },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdminClient();
    const { data, error } = await supabase
      .from("company_positions")
      .update(updates)
      .eq("id", id)
      .eq("company_id", auth.session.company_id)
      .select(
        "id, company_id, position_name, rank_level, can_edit_hierarchy, created_at"
      )
      .single();

    if (error) {
      return NextResponse.json(
        { error: `Failed to update position: ${error.message}` },
        { status: 500 }
      );
    }

    return NextResponse.json({ position: data as CompanyPosition });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Unexpected error updating position.",
      },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminSession(request, {
    requireHierarchyEditor: true,
  });
  if (!auth.ok) return auth.response;

  try {
    const { id } = await context.params;
    if (!id) {
      return NextResponse.json(
        { error: "Position id is required." },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdminClient();
    const { error } = await supabase
      .from("company_positions")
      .delete()
      .eq("id", id)
      .eq("company_id", auth.session.company_id);

    if (error) {
      return NextResponse.json(
        { error: `Failed to delete position: ${error.message}` },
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
            : "Unexpected error deleting position.",
      },
      { status: 500 }
    );
  }
}
