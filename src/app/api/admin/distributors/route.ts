import { NextResponse, type NextRequest } from "next/server";
import { cacheDel, cacheKeyDistMap } from "@/lib/serverCache";
import { requireAdminSession } from "@/lib/serverAuth";
import { withServerSpan } from "@/lib/serverTracing";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";
import type { Distributor, DistributorEmployeeAssignment } from "@/types/database";

function isMissingTableError(msg: string | undefined): boolean {
  const m = String(msg ?? "").toLowerCase();
  return m.includes("does not exist") || m.includes("schema cache");
}

export async function GET(request: NextRequest) {
  const auth = await requireAdminSession(request, {
    requireHierarchyEditor: true,
  });
  if (!auth.ok) return auth.response;

  try {
    const supabase = getSupabaseAdminClient();
    const companyId = auth.session.company_id;

    const { data: distRows, error: distErr } = await supabase
      .from("distributors")
      .select("*")
      .eq("company_id", companyId)
      .order("name", { ascending: true });

    if (distErr) {
      if (isMissingTableError(distErr.message)) {
        return NextResponse.json({
          distributors: [],
          tablesAvailable: false,
          message:
            "Run supabase/distributors_and_assignments.sql in Supabase SQL Editor to enable Distributor Management.",
        });
      }
      return NextResponse.json(
        { error: `Failed to load distributors: ${distErr.message}` },
        { status: 500 }
      );
    }

    const { data: assignRows } = await supabase
      .from("distributor_employee_assignments")
      .select("distributor_id, employee_id")
      .eq("company_id", companyId);

    const assignedMap = new Map<string, string[]>();
    for (const row of (assignRows ?? []) as DistributorEmployeeAssignment[]) {
      const list = assignedMap.get(row.distributor_id) ?? [];
      list.push(row.employee_id);
      assignedMap.set(row.distributor_id, list);
    }

    const distributors: Distributor[] = ((distRows ?? []) as Distributor[]).map(
      (d) => ({
        ...d,
        assigned_employee_ids: assignedMap.get(d.id) ?? [],
      })
    );

    return NextResponse.json({ distributors, tablesAvailable: true });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Unexpected error loading distributors.",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAdminSession(request, {
    requireHierarchyEditor: true,
  });
  if (!auth.ok) return auth.response;

  return withServerSpan(
    {
      company_id: auth.session.company_id,
      route: "/api/admin/distributors",
      operation: "distributor.create",
      db_table: "distributors",
    },
    async (span) => {
  try {
    const body = (await request.json().catch(() => null)) as {
      name?: unknown;
      distributor_code?: unknown;
      mobile?: unknown;
      territory_name?: unknown;
      default_stock_point_name?: unknown;
      default_stock_point_contact?: unknown;
      is_active?: unknown;
      assigned_employee_ids?: unknown;
    } | null;

    const name = typeof body?.name === "string" ? body.name.trim() : "";
    if (!name || name.length < 2) {
      return NextResponse.json(
        { error: "Distributor name is required (at least 2 characters)." },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdminClient();
    const companyId = auth.session.company_id;

    const { data: created, error: createErr } = await supabase
      .from("distributors")
      .insert({
        company_id: companyId,
        name,
        distributor_code:
          typeof body?.distributor_code === "string" &&
          body.distributor_code.trim()
            ? body.distributor_code.trim()
            : null,
        mobile:
          typeof body?.mobile === "string" && body.mobile.trim()
            ? body.mobile.trim()
            : null,
        territory_name:
          typeof body?.territory_name === "string" && body.territory_name.trim()
            ? body.territory_name.trim()
            : null,
        default_stock_point_name:
          typeof body?.default_stock_point_name === "string" &&
          body.default_stock_point_name.trim()
            ? body.default_stock_point_name.trim()
            : null,
        default_stock_point_contact:
          typeof body?.default_stock_point_contact === "string" &&
          body.default_stock_point_contact.trim()
            ? body.default_stock_point_contact.trim()
            : null,
        is_active: body?.is_active !== false,
      })
      .select("*")
      .single();

    if (createErr || !created) {
      return NextResponse.json(
        {
          error: isMissingTableError(createErr?.message)
            ? "Run supabase/distributors_and_assignments.sql first."
            : `Failed to create distributor: ${createErr?.message || "Unknown"}`,
        },
        { status: isMissingTableError(createErr?.message) ? 400 : 500 }
      );
    }

    const dist = created as Distributor;
    const empIds = Array.isArray(body?.assigned_employee_ids)
      ? Array.from(
          new Set(
            body.assigned_employee_ids.filter(
              (id): id is string => typeof id === "string" && id.trim().length > 0
            )
          )
        )
      : [];

    if (empIds.length > 0) {
      const withAssignedBy = await supabase
        .from("distributor_employee_assignments")
        .insert(
          empIds.map((employee_id) => ({
            company_id: companyId,
            distributor_id: dist.id,
            employee_id,
            assigned_by: auth.session.id,
          }))
        );

      if (withAssignedBy.error) {
        const msg = withAssignedBy.error.message.toLowerCase();
        // Fallback if optional `assigned_by` column is not migrated yet
        if (msg.includes("assigned_by") || msg.includes("column")) {
          const fallback = await supabase
            .from("distributor_employee_assignments")
            .insert(
              empIds.map((employee_id) => ({
                company_id: companyId,
                distributor_id: dist.id,
                employee_id,
              }))
            );
          if (fallback.error) {
            return NextResponse.json(
              {
                error: `Distributor created, but failed to assign employees: ${fallback.error.message}`,
              },
              { status: 500 }
            );
          }
        } else {
          return NextResponse.json(
            {
              error: `Distributor created, but failed to assign employees: ${withAssignedBy.error.message}`,
            },
            { status: 500 }
          );
        }
      }
    }

    if (empIds.length > 0) {
      await cacheDel(empIds.map((id) => cacheKeyDistMap(companyId, id)));
    }

    span.setStatusCode(201);
    return NextResponse.json(
      { distributor: { ...dist, assigned_employee_ids: empIds } },
      { status: 201 }
    );
  } catch (err) {
    span.setStatusCode(500);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Unexpected error creating distributor.",
      },
      { status: 500 }
    );
  }
    }
  );
}
