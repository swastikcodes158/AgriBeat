import { NextResponse, type NextRequest } from "next/server";
import { writeAuditLog } from "@/lib/auditLog";
import { isCompanySalesTargetsEnabled } from "@/lib/salesTargetsFeature";
import {
  requireAdminSession,
  requireVerifiedSession,
} from "@/lib/serverAuth";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";

/**
 * GET /api/admin/feature-flags
 * Returns tenant feature flag state (`enable_sales_targets`).
 * Readable by any verified session in the company so /field and /admin know whether to render module UI.
 */
export async function GET(request: NextRequest) {
  const auth = await requireVerifiedSession(request);
  if (!auth.ok) return auth.response;

  const enabled = await isCompanySalesTargetsEnabled(auth.session.company_id);
  return NextResponse.json({ enable_sales_targets: enabled });
}

/**
 * POST /api/admin/feature-flags
 * Admin-only toggle for `companies.enable_sales_targets`.
 */
export async function POST(request: NextRequest) {
  const auth = await requireAdminSession(request, {
    requireHierarchyEditor: true,
  });
  if (!auth.ok) return auth.response;

  try {
    const body = (await request.json().catch(() => null)) as {
      enable_sales_targets?: unknown;
    } | null;

    if (typeof body?.enable_sales_targets !== "boolean") {
      return NextResponse.json(
        { error: "enable_sales_targets must be a boolean." },
        { status: 400 }
      );
    }

    const nextValue = body.enable_sales_targets;
    const companyId = auth.session.company_id;
    const supabase = getSupabaseAdminClient();

    const { error } = await supabase
      .from("companies")
      .update({ enable_sales_targets: nextValue })
      .eq("id", companyId);

    if (error) {
      return NextResponse.json(
        {
          error: `Failed to update flag: ${error.message}. Run supabase/sales_and_targets.sql first.`,
        },
        { status: error.code === "42703" ? 400 : 500 }
      );
    }

    await writeAuditLog({
      companyId,
      actorEmployeeId: auth.session.id,
      action: nextValue
        ? "feature_flag.sales_targets.enabled"
        : "feature_flag.sales_targets.disabled",
      entityType: "company",
      entityId: companyId,
      afterJson: { enable_sales_targets: nextValue },
      request,
    });

    return NextResponse.json({ enable_sales_targets: nextValue });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to toggle feature flag.",
      },
      { status: 500 }
    );
  }
}
