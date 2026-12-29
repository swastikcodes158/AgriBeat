import { NextResponse, type NextRequest } from "next/server";
import {
  CACHE_TTL_DIST_MAP_SEC,
  cacheKeyDistMap,
  cacheReadThrough,
} from "@/lib/serverCache";
import { requireVerifiedSession } from "@/lib/serverAuth";
import { startRequestLogger } from "@/lib/serverLogger";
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

  const companyId = auth.session.company_id;
  const empId = auth.session.id;
  const logger = startRequestLogger("/api/field/distributors", companyId);

  try {
    const { data: result, hit } = await cacheReadThrough<{
      distributors: Distributor[];
      tablesAvailable: boolean;
      message?: string;
    }>(cacheKeyDistMap(companyId, empId), CACHE_TTL_DIST_MAP_SEC, async () => {
      const supabase = getSupabaseAdminClient();
      const { data: assignRows, error: assignErr } = await supabase
        .from("distributor_employee_assignments")
        .select("distributor_id")
        .eq("company_id", companyId)
        .eq("employee_id", empId);

      if (assignErr) {
        if (isMissingTableError(assignErr.message)) {
          return {
            distributors: [],
            tablesAvailable: false,
            message:
              "Run supabase/distributors_and_assignments.sql in Supabase SQL Editor to enable distributor mapping.",
          };
        }
        throw new Error(
          `Failed to load assigned distributors: ${assignErr.message}`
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
        return { distributors: [], tablesAvailable: true };
      }

      const { data: distRows, error: distErr } = await supabase
        .from("distributors")
        .select("*")
        .eq("company_id", companyId)
        .eq("is_active", true)
        .in("id", distIds)
        .order("name", { ascending: true });

      if (distErr) {
        throw new Error(`Failed to load distributor details: ${distErr.message}`);
      }

      return {
        distributors: (distRows ?? []) as Distributor[],
        tablesAvailable: true,
      };
    });

    logger.info("Served assigned distributors", {
      cache_hit: hit,
      count: result.distributors.length,
    });
    return NextResponse.json(result, {
      headers: { "X-Cache": hit ? "HIT" : "MISS" },
    });
  } catch (err) {
    const msg =
      err instanceof Error
        ? err.message
        : "Unexpected error loading assigned distributors.";
    logger.error(msg, "DIST_MAP_READ_ERROR");
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
