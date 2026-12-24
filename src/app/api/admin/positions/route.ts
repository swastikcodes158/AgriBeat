import { NextResponse, type NextRequest } from "next/server";
import {
  requireAdminSession,
  resolveServerHierarchyPermissions,
} from "@/lib/serverAuth";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";
import type { CompanyPosition } from "@/types/database";

export async function GET(request: NextRequest) {
  const auth = await requireAdminSession(request);
  if (!auth.ok) return auth.response;

  const permissions =
    auth.permissions ?? (await resolveServerHierarchyPermissions(auth.session));

  return NextResponse.json({
    positions: permissions.positions,
    positionsTableAvailable: permissions.positionsTableAvailable,
    canEditHierarchy: permissions.canEditHierarchy,
  });
}

export async function POST(request: NextRequest) {
  const auth = await requireAdminSession(request, {
    requireHierarchyEditor: true,
  });
  if (!auth.ok) return auth.response;

  try {
    const body = (await request.json().catch(() => null)) as {
      position_name?: unknown;
      rank_level?: unknown;
      can_edit_hierarchy?: unknown;
    } | null;

    const positionName =
      typeof body?.position_name === "string" ? body.position_name.trim() : "";
    const rankRaw = Number(body?.rank_level);
    const rankLevel =
      Number.isFinite(rankRaw) && rankRaw >= 1 ? Math.round(rankRaw) : 10;
    const canEditHierarchy = body?.can_edit_hierarchy === true;

    if (!positionName || positionName.length < 2) {
      return NextResponse.json(
        { error: "Position name is required (at least 2 characters)." },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdminClient();
    const { data, error } = await supabase
      .from("company_positions")
      .insert({
        company_id: auth.session.company_id,
        position_name: positionName,
        rank_level: rankLevel,
        can_edit_hierarchy: canEditHierarchy,
      })
      .select(
        "id, company_id, position_name, rank_level, can_edit_hierarchy, created_at"
      )
      .single();

    if (error) {
      const msg = error.message || "Failed to create position.";
      const isMissingTable =
        msg.toLowerCase().includes("does not exist") ||
        msg.toLowerCase().includes("company_positions");
      return NextResponse.json(
        {
          error: isMissingTable
            ? "Table public.company_positions does not exist yet. Run supabase/custom_positions_and_hierarchy.sql in Supabase SQL Editor first."
            : msg.toLowerCase().includes("duplicate")
              ? `Position "${positionName}" already exists.`
              : `Failed to create position: ${msg}`,
        },
        { status: isMissingTable ? 400 : 500 }
      );
    }

    return NextResponse.json({ position: data as CompanyPosition }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Unexpected error creating position.",
      },
      { status: 500 }
    );
  }
}
