import { NextResponse, type NextRequest } from "next/server";
import { cacheDel, cacheKeyDistMap } from "@/lib/serverCache";
import { requireAdminSession } from "@/lib/serverAuth";
import { withServerSpan } from "@/lib/serverTracing";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";
import type { Distributor } from "@/types/database";

export async function PATCH(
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
      route: "/api/admin/distributors/[id]",
      operation: "distributor.update",
      db_table: "distributors",
    },
    async (span) => {
  try {
    const { id: distributorId } = await context.params;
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

    if (!distributorId) {
      return NextResponse.json(
        { error: "Distributor id is required." },
        { status: 400 }
      );
    }

    const updates: Partial<Distributor> = {};
    if (typeof body?.name === "string") {
      const clean = body.name.trim();
      if (clean.length < 2) {
        return NextResponse.json(
          { error: "Distributor name must be at least 2 characters." },
          { status: 400 }
        );
      }
      updates.name = clean;
    }
    if (body?.distributor_code !== undefined) {
      updates.distributor_code =
        typeof body.distributor_code === "string" && body.distributor_code.trim()
          ? body.distributor_code.trim()
          : null;
    }
    if (body?.mobile !== undefined) {
      updates.mobile =
        typeof body.mobile === "string" && body.mobile.trim()
          ? body.mobile.trim()
          : null;
    }
    if (body?.territory_name !== undefined) {
      updates.territory_name =
        typeof body.territory_name === "string" && body.territory_name.trim()
          ? body.territory_name.trim()
          : null;
    }
    if (body?.default_stock_point_name !== undefined) {
      updates.default_stock_point_name =
        typeof body.default_stock_point_name === "string" &&
        body.default_stock_point_name.trim()
          ? body.default_stock_point_name.trim()
          : null;
    }
    if (body?.default_stock_point_contact !== undefined) {
      updates.default_stock_point_contact =
        typeof body.default_stock_point_contact === "string" &&
        body.default_stock_point_contact.trim()
          ? body.default_stock_point_contact.trim()
          : null;
    }
    if (typeof body?.is_active === "boolean") {
      updates.is_active = body.is_active;
    }

    const supabase = getSupabaseAdminClient();
    const companyId = auth.session.company_id;

    let distRow: Distributor | null = null;
    if (Object.keys(updates).length > 0) {
      const { data, error } = await supabase
        .from("distributors")
        .update(updates)
        .eq("id", distributorId)
        .eq("company_id", companyId)
        .select("*")
        .single();
      if (error || !data) {
        return NextResponse.json(
          { error: `Failed to update distributor: ${error?.message || "Not found"}` },
          { status: 500 }
        );
      }
      distRow = data as Distributor;
    } else {
      const { data } = await supabase
        .from("distributors")
        .select("*")
        .eq("id", distributorId)
        .eq("company_id", companyId)
        .single();
      distRow = (data as Distributor | null) ?? null;
    }

    if (!distRow) {
      return NextResponse.json(
        { error: "Distributor not found." },
        { status: 404 }
      );
    }

    let nextAssigned: string[] | undefined;
    if (Array.isArray(body?.assigned_employee_ids)) {
      nextAssigned = Array.from(
        new Set(
          body.assigned_employee_ids.filter(
            (id): id is string => typeof id === "string" && id.trim().length > 0
          )
        )
      );

      // Replace mappings cleanly for this distributor
      await supabase
        .from("distributor_employee_assignments")
        .delete()
        .eq("company_id", companyId)
        .eq("distributor_id", distributorId);

      if (nextAssigned.length > 0) {
        const withAssignedBy = await supabase
          .from("distributor_employee_assignments")
          .insert(
            nextAssigned.map((employee_id) => ({
              company_id: companyId,
              distributor_id: distributorId,
              employee_id,
              assigned_by: auth.session.id,
            }))
          );

        if (withAssignedBy.error) {
          const msg = withAssignedBy.error.message.toLowerCase();
          if (msg.includes("assigned_by") || msg.includes("column")) {
            const fallback = await supabase
              .from("distributor_employee_assignments")
              .insert(
                nextAssigned.map((employee_id) => ({
                  company_id: companyId,
                  distributor_id: distributorId,
                  employee_id,
                }))
              );
            if (fallback.error) {
              return NextResponse.json(
                { error: `Failed to save employee mappings: ${fallback.error.message}` },
                { status: 500 }
              );
            }
          } else {
            return NextResponse.json(
              { error: `Failed to save employee mappings: ${withAssignedBy.error.message}` },
              { status: 500 }
            );
          }
        }
      }
    }

    const { data: prevMaps } = await supabase
      .from("distributor_employee_assignments")
      .select("employee_id")
      .eq("company_id", companyId)
      .eq("distributor_id", distributorId);
    const affectedEmpIds = new Set<string>(
      (prevMaps ?? []).map((r) => String(r.employee_id ?? "")).filter(Boolean)
    );
    if (Array.isArray(nextAssigned)) {
      for (const id of nextAssigned) affectedEmpIds.add(id);
    }
    if (affectedEmpIds.size > 0) {
      await cacheDel(
        Array.from(affectedEmpIds).map((id) => cacheKeyDistMap(companyId, id))
      );
    }

    span.setStatusCode(200);
    return NextResponse.json({
      distributor: {
        ...distRow,
        ...(nextAssigned !== undefined
          ? { assigned_employee_ids: nextAssigned }
          : {}),
      },
    });
  } catch (err) {
    span.setStatusCode(500);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Unexpected error updating distributor.",
      },
      { status: 500 }
    );
  }
    }
  );
}
