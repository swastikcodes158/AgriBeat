import { NextResponse, type NextRequest } from "next/server";
import { getDownlineEmployeeIds } from "@/lib/adminAnalytics";
import { EMPLOYEE_COLUMNS } from "@/lib/constants";
import { validateRealName } from "@/lib/profileName";
import { requireAdminSession } from "@/lib/serverAuth";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";
import type { Employee } from "@/types/database";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminSession(request, {
    requireHierarchyEditor: true,
  });
  if (!auth.ok) return auth.response;

  try {
    const { id: targetEmpId } = await context.params;
    const body = (await request.json().catch(() => null)) as {
      name?: unknown;
      manager_id?: unknown;
      designation?: unknown;
      position_id?: unknown;
      territory_name?: unknown;
    } | null;

    const hasNameField =
      body !== null && Object.prototype.hasOwnProperty.call(body, "name");
    let validatedName: string | undefined;
    if (hasNameField && typeof body?.name === "string") {
      const check = validateRealName(body.name);
      if (!check.ok) {
        return NextResponse.json({ error: check.errorEn }, { status: 400 });
      }
      validatedName = check.cleanName;
    }

    const designation =
      typeof body?.designation === "string" ? body.designation.trim() : "";
    const managerId =
      typeof body?.manager_id === "string" && body.manager_id.trim()
        ? body.manager_id.trim()
        : null;
    const hasPositionIdField =
      body !== null && Object.prototype.hasOwnProperty.call(body, "position_id");
    const positionId =
      typeof body?.position_id === "string" && body.position_id.trim()
        ? body.position_id.trim()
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

    const { data: allEmps, error: empsErr } = await supabase
      .from("employees")
      .select("id, manager_id")
      .eq("company_id", auth.session.company_id);

    if (empsErr) {
      return NextResponse.json(
        { error: `Failed to verify employee hierarchy: ${empsErr.message}` },
        { status: 500 }
      );
    }

    const empList = (allEmps ?? []) as Employee[];
    const targetEmployee = empList.find((e) => e.id === targetEmpId);
    if (!targetEmployee) {
      return NextResponse.json(
        { error: "Employee not found in this company." },
        { status: 404 }
      );
    }

    const callerRankLevel = auth.permissions?.currentPosition?.rank_level;
    const isRootOrBusinessHead =
      Boolean(auth.permissions?.isCompanyRootAdmin) ||
      (typeof callerRankLevel === "number" && callerRankLevel <= 1);
    const canAdoptOrphan =
      Boolean(auth.permissions?.canEditHierarchy) ||
      (typeof callerRankLevel === "number" && callerRankLevel <= 2);

    const isTargetOrphan =
      !targetEmployee.manager_id || targetEmployee.manager_id.trim().length === 0;

    // Enforce subtree boundary while allowing top-tier editors to adopt unassigned/orphan employees
    if (!isRootOrBusinessHead) {
      const callerDownline = getDownlineEmployeeIds(auth.session.id, empList);
      const inOwnDownline = callerDownline.has(targetEmpId);
      const canEditTarget = inOwnDownline || (isTargetOrphan && canAdoptOrphan);

      if (!canEditTarget) {
        return NextResponse.json(
          {
            error:
              "Forbidden: This employee belongs to another leader's active subtree. Only a company-wide Business Head can reassign them.",
          },
          { status: 403 }
        );
      }

      if (managerId && managerId !== auth.session.id) {
        const newMgrEmp = empList.find((e) => e.id === managerId);
        if (!newMgrEmp) {
          return NextResponse.json(
            { error: "Selected reporting manager does not exist in this company." },
            { status: 400 }
          );
        }
        const isMgrOrphan =
          !newMgrEmp.manager_id || newMgrEmp.manager_id.trim().length === 0;
        const canAssignManager =
          callerDownline.has(managerId) || (isMgrOrphan && canAdoptOrphan);
        if (!canAssignManager) {
          return NextResponse.json(
            {
              error:
                "Forbidden: Reporting manager must be within your own visible team (or unassigned).",
            },
            { status: 403 }
          );
        }
      }
    }

    // Prevent circular self-reporting / subordinate reporting loops server-side
    if (managerId) {
      const blocked = getDownlineEmployeeIds(targetEmpId, empList);
      if (blocked.has(managerId)) {
        return NextResponse.json(
          { error: "Invalid manager: would create a circular reporting loop." },
          { status: 400 }
        );
      }
    }

    // Validate custom position belongs to this company when supplied
    if (hasPositionIdField && positionId) {
      const { data: posRow, error: posErr } = await supabase
        .from("company_positions")
        .select("id")
        .eq("id", positionId)
        .eq("company_id", auth.session.company_id)
        .maybeSingle();

      if (posErr || !posRow) {
        return NextResponse.json(
          { error: "Selected position does not exist for this company." },
          { status: 400 }
        );
      }
    }

    const baseUpdates: Partial<Employee> = {
      manager_id: managerId,
      designation,
      territory_name: territoryName,
      ...(validatedName ? { name: validatedName } : {}),
    };

    if (hasPositionIdField) {
      const withPos = await supabase
        .from("employees")
        .update({ ...baseUpdates, position_id: positionId })
        .eq("id", targetEmpId)
        .eq("company_id", auth.session.company_id)
        .select(`${EMPLOYEE_COLUMNS}, position_id`)
        .single();

      if (!withPos.error) {
        return NextResponse.json({ employee: withPos.data });
      }

      if (positionId) {
        return NextResponse.json(
          {
            error: `Failed to assign position_id: ${withPos.error.message}. Run supabase/custom_positions_and_hierarchy.sql first.`,
          },
          { status: 500 }
        );
      }
    }

    const { data, error } = await supabase
      .from("employees")
      .update(baseUpdates)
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
