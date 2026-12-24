import { NextResponse, type NextRequest } from "next/server";
import { getDownlineEmployeeIds } from "@/lib/adminAnalytics";
import { requireAdminSession } from "@/lib/serverAuth";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";
import type { Employee } from "@/types/database";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminSession(request, {
    requireHierarchyEditor: true,
  });
  if (!auth.ok) return auth.response;

  try {
    const { id: targetEmpId } = await context.params;
    if (!targetEmpId) {
      return NextResponse.json(
        { error: "Employee id is required." },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdminClient();

    // Enforce company & subtree boundary for non-root leaders
    if (!auth.permissions?.isCompanyRootAdmin) {
      const { data: allEmps } = await supabase
        .from("employees")
        .select("id, manager_id")
        .eq("company_id", auth.session.company_id);

      const callerDownline = getDownlineEmployeeIds(
        auth.session.id,
        (allEmps ?? []) as Employee[]
      );
      if (!callerDownline.has(targetEmpId)) {
        return NextResponse.json(
          {
            error:
              "Forbidden: You can only reset device locks for employees in your downline.",
          },
          { status: 403 }
        );
      }
    }

    const rpcRes = await supabase.rpc("release_employee_device_lock", {
      p_emp_id: targetEmpId,
      p_force_admin: true,
    });

    if (rpcRes.error) {
      // Fallback: clear columns directly if RPC signature differs
      const directRes = await supabase
        .from("employees")
        .update({
          active_device_id: null,
          active_device_info: null,
          device_locked_at: null,
        })
        .eq("id", targetEmpId)
        .eq("company_id", auth.session.company_id);

      if (directRes.error) {
        return NextResponse.json(
          {
            error: `Failed to reset device lock: ${rpcRes.error.message}`,
          },
          { status: 500 }
        );
      }
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Unexpected error resetting device lock.",
      },
      { status: 500 }
    );
  }
}
