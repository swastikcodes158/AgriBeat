import { NextResponse, type NextRequest } from "next/server";
import { cacheDel, cacheKeyDistMap } from "@/lib/serverCache";
import { requireAdminSession } from "@/lib/serverAuth";
import { withServerSpan } from "@/lib/serverTracing";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";
import type { Distributor } from "@/types/database";

function isMissingTableError(msg: string | undefined): boolean {
  const m = String(msg ?? "").toLowerCase();
  return m.includes("does not exist") || m.includes("schema cache");
}

function isMissingColumnError(msg: string | undefined): boolean {
  const m = String(msg ?? "").toLowerCase();
  return m.includes("assigned_by") || (m.includes("column") && m.includes("does not exist"));
}

/**
 * GET /api/admin/employees/[id]/distributors
 * Loads all active distributors for the company and the currently mapped distributor IDs
 * for the given employee.
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminSession(request, {
    requireHierarchyEditor: true,
  });
  if (!auth.ok) return auth.response;

  return withServerSpan(
    {
      company_id: auth.session.company_id,
      route: "/api/admin/employees/[id]/distributors",
      operation: "distributor.list_employee",
      db_table: "distributor_employee_assignments",
    },
    async () => {
  try {
    const { id: empId } = await context.params;
    if (!empId) {
      return NextResponse.json(
        { error: "Employee id is required." },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdminClient();
    const companyId = auth.session.company_id;

    const { data: distRows, error: distErr } = await supabase
      .from("distributors")
      .select("*")
      .eq("company_id", companyId)
      .eq("is_active", true)
      .order("name", { ascending: true });

    if (distErr) {
      if (isMissingTableError(distErr.message)) {
        return NextResponse.json({
          distributors: [],
          assignedDistributorIds: [],
          tablesAvailable: false,
          message:
            "Run supabase/distributors_and_assignments.sql in Supabase SQL Editor to enable distributor assignment.",
        });
      }
      return NextResponse.json(
        { error: `Failed to load distributors: ${distErr.message}` },
        { status: 500 }
      );
    }

    const { data: assignRows, error: assignErr } = await supabase
      .from("distributor_employee_assignments")
      .select("distributor_id")
      .eq("company_id", companyId)
      .eq("employee_id", empId);

    if (assignErr) {
      if (isMissingTableError(assignErr.message)) {
        return NextResponse.json({
          distributors: (distRows ?? []) as Distributor[],
          assignedDistributorIds: [],
          tablesAvailable: false,
          message:
            "Run supabase/distributors_and_assignments.sql to enable employee distributor mappings.",
        });
      }
      return NextResponse.json(
        { error: `Failed to load employee distributor mappings: ${assignErr.message}` },
        { status: 500 }
      );
    }

    const assignedDistributorIds = Array.from(
      new Set(
        (assignRows ?? [])
          .map((r) => String(r.distributor_id ?? "").trim())
          .filter(Boolean)
      )
    );

    return NextResponse.json({
      distributors: (distRows ?? []) as Distributor[],
      assignedDistributorIds,
      tablesAvailable: true,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Unexpected error loading employee distributors.",
      },
      { status: 500 }
    );
  }
    }
  );
}

/**
 * PUT /api/admin/employees/[id]/distributors
 * Replaces an employee's mapped distributors using `set_employee_distributors` RPC
 * when present, falling back to delete-unselected + upsert-selected.
 */
export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminSession(request, {
    requireHierarchyEditor: true,
  });
  if (!auth.ok) return auth.response;

  return withServerSpan(
    {
      company_id: auth.session.company_id,
      route: "/api/admin/employees/[id]/distributors",
      operation: "distributor.assign_employee",
      db_table: "distributor_employee_assignments",
    },
    async (span) => {
  try {
    const { id: empId } = await context.params;
    const body = (await request.json().catch(() => null)) as {
      distributor_ids?: unknown;
    } | null;

    if (!empId) {
      return NextResponse.json(
        { error: "Employee id is required." },
        { status: 400 }
      );
    }

    const distributorIds = Array.isArray(body?.distributor_ids)
      ? Array.from(
          new Set(
            body.distributor_ids
              .filter((id): id is string => typeof id === "string")
              .map((id) => id.trim())
              .filter(Boolean)
          )
        )
      : [];

    const supabase = getSupabaseAdminClient();
    const companyId = auth.session.company_id;

    // 1. Try atomic RPC `set_employee_distributors` first
    const rpcRes = await supabase.rpc("set_employee_distributors", {
      p_company_id: companyId,
      p_emp_id: empId,
      p_distributor_ids: distributorIds,
      p_assigned_by: auth.session.id,
    });

    if (!rpcRes.error) {
      await cacheDel(cacheKeyDistMap(companyId, empId));
      return NextResponse.json({
        assignedDistributorIds: distributorIds,
        method: "rpc",
      });
    }

    // 2. Fallback: delete unselected + upsert selected directly
    const { data: existingRows, error: fetchErr } = await supabase
      .from("distributor_employee_assignments")
      .select("distributor_id")
      .eq("company_id", companyId)
      .eq("employee_id", empId);

    if (fetchErr) {
      if (isMissingTableError(fetchErr.message)) {
        return NextResponse.json(
          {
            error:
              "Run supabase/distributors_and_assignments.sql in Supabase SQL Editor first.",
          },
          { status: 400 }
        );
      }
      return NextResponse.json(
        { error: `Failed to sync employee distributors: ${fetchErr.message}` },
        { status: 500 }
      );
    }

    const selectedSet = new Set(distributorIds);
    const toDelete = (existingRows ?? [])
      .map((r) => String(r.distributor_id ?? "").trim())
      .filter((id) => id && !selectedSet.has(id));

    if (toDelete.length > 0) {
      const delRes = await supabase
        .from("distributor_employee_assignments")
        .delete()
        .eq("company_id", companyId)
        .eq("employee_id", empId)
        .in("distributor_id", toDelete);
      if (delRes.error) {
        return NextResponse.json(
          { error: `Failed to remove unselected distributors: ${delRes.error.message}` },
          { status: 500 }
        );
      }
    }

    if (distributorIds.length > 0) {
      const upsertRows = distributorIds.map((distributor_id) => ({
        company_id: companyId,
        distributor_id,
        employee_id: empId,
        assigned_by: auth.session.id,
      }));
      const upsertRes = await supabase
        .from("distributor_employee_assignments")
        .upsert(upsertRows, { onConflict: "distributor_id,employee_id" });

      if (upsertRes.error) {
        if (isMissingColumnError(upsertRes.error.message)) {
          const fallbackUpsert = await supabase
            .from("distributor_employee_assignments")
            .upsert(
              distributorIds.map((distributor_id) => ({
                company_id: companyId,
                distributor_id,
                employee_id: empId,
              })),
              { onConflict: "distributor_id,employee_id" }
            );
          if (fallbackUpsert.error) {
            return NextResponse.json(
              { error: `Failed to save distributor mappings: ${fallbackUpsert.error.message}` },
              { status: 500 }
            );
          }
        } else {
          return NextResponse.json(
            { error: `Failed to save distributor mappings: ${upsertRes.error.message}` },
            { status: 500 }
          );
        }
      }
    }

    await cacheDel(cacheKeyDistMap(companyId, empId));
    span.setStatusCode(200);

    return NextResponse.json({
      assignedDistributorIds: distributorIds,
      method: "fallback",
    });
  } catch (err) {
    span.setStatusCode(500);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Unexpected error syncing employee distributors.",
      },
      { status: 500 }
    );
  }
    }
  );
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return PUT(request, context);
}
