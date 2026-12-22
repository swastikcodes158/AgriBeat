import { NextResponse, type NextRequest } from "next/server";
import { getDownlineEmployeeIds } from "@/lib/adminAnalytics";
import { EMPLOYEE_COLUMNS } from "@/lib/constants";
import { requireAdminSession } from "@/lib/serverAuth";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";
import type { Employee } from "@/types/database";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminSession(request, { requireZonalHead: true });
  if (!auth.ok) return auth.response;

  try {
    const { id: targetEmpId } = await context.params;
    const body = (await request.json().catch(() => null)) as {
      manager_id?: unknown;
      designation?: unknown;
      territory_name?: unknown;
    } | null;

    const designation =
      typeof body?.designation === "string" ? body.designation.trim() : "";
    const managerId =
      typeof body?.manager_id === "string" && body.manager_id.trim()
        ? body.manager_id.trim()
        : null;
    const territoryName =
      typeof body?.territory_name === "string" && body.territory_name.trim()
        ? body.territory_name.trim()
        : null;

    if (!targetEmpId || !designation) {
      return NextResponse.json(
        { error: "Employee id and designation are required." },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdminClient();

    // Prevent circular self-reporting / subordinate reporting loops server-side
    if (managerId) {
      const { data: allEmps } = await supabase
        .from("employees")
        .select("id, manager_id")
        .eq("company_id", auth.session.company_id);

      const blocked = getDownlineEmployeeIds(
        targetEmpId,
        (allEmps ?? []) as Employee[]
      );
      if (blocked.has(managerId)) {
        return NextResponse.json(
          { error: "Invalid manager: would create a circular reporting loop." },
          { status: 400 }
        );
      }
    }

    const { data, error } = await supabase
      .from("employees")
      .update({
        manager_id: managerId,
        designation,
        territory_name: territoryName,
      })
      .eq("id", targetEmpId)
      .eq("company_id", auth.session.company_id)
      .select(EMPLOYEE_COLUMNS)
      .single();

    if (error) {
      return NextResponse.json(
        { error: `Failed to update employee hierarchy: ${error.message}` },
        { status: 500 }
      );
    }

    return NextResponse.json({ employee: data });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Unexpected error updating hierarchy.",
      },
      { status: 500 }
    );
  }
}
