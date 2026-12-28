import { NextResponse, type NextRequest } from "next/server";
import { requireVerifiedSession } from "@/lib/serverAuth";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";
import type { Distributor } from "@/types/database";

function isMissingTableError(msg: string | undefined): boolean {
  const m = String(msg ?? "").toLowerCase();
  return m.includes("does not exist") || m.includes("schema cache");
}

/**
 * GET /api/field/distributors
 * Returns ONLY active distributors assigned to the currently logged-in employee
 * via `public.distributor_employee_assignments`.
 */
export async function GET(request: NextRequest) {
  const auth = await requireVerifiedSession(request);
  if (!auth.ok) return auth.response;

  try {
    const supabase = getSupabaseAdminClient();
    const companyId = auth.session.company_id;
    const empId = auth.session.id;

    const { data: assignRows, error: assignErr } = await supabase
      .from("distributor_employee_assignments")
      .select("distributor_id")
      .eq("company_id", companyId)
      .eq("employee_id", empId);

    if (assignErr) {
      if (isMissingTableError(assignErr.message)) {
        return NextResponse.json({
          distributors: [],
          tablesAvailable: false,
          message:
            "Run supabase/distributors_and_assignments.sql in Supabase SQL Editor to enable distributor mapping.",
        });
      }
      return NextResponse.json(
        { error: `Failed to load assigned distributors: ${assignErr.message}` },
        { status: 500 }
      );
    }

    const distIds = Array.from(
      new Set(
        (assignRows ?? [])
          .map((r) => String(r.distributor_id ?? "").trim())
          .filter(Boolean)
      )
    );

    if (distIds.length === 0) {
      return NextResponse.json({ distributors: [], tablesAvailable: true });
    }

    const { data: distRows, error: distErr } = await supabase
      .from("distributors")
      .select("*")
      .eq("company_id", companyId)
      .eq("is_active", true)
      .in("id", distIds)
      .order("name", { ascending: true });

    if (distErr) {
      return NextResponse.json(
        { error: `Failed to load distributor details: ${distErr.message}` },
        { status: 500 }
      );
    }

    return NextResponse.json({
      distributors: (distRows ?? []) as Distributor[],
      tablesAvailable: true,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Unexpected error loading assigned distributors.",
      },
      { status: 500 }
    );
  }
}
