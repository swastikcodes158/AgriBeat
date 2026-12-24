import { NextResponse, type NextRequest } from "next/server";
import { requireAdminSession } from "@/lib/serverAuth";
import { getSupabaseServerAuthClient } from "@/lib/supabaseAdmin";

const MIN_PASSWORD_LENGTH = 8;

/**
 * POST /api/admin/password
 * Strictly ZONAL_HEAD-only endpoint for resetting team member passwords.
 * `p_actor_id` is ALWAYS derived from the verified HttpOnly session cookie.
 */
export async function POST(request: NextRequest) {
  const auth = await requireAdminSession(request, {
    requireHierarchyEditor: true,
  });
  if (!auth.ok) return auth.response;

  try {
    const body = (await request.json().catch(() => null)) as {
      empId?: unknown;
      newPassword?: unknown;
    } | null;

    const targetEmpId =
      typeof body?.empId === "string" ? body.empId.trim() : "";
    const newPassword =
      typeof body?.newPassword === "string" ? body.newPassword : "";

    if (!targetEmpId || newPassword.length < MIN_PASSWORD_LENGTH) {
      return NextResponse.json(
        {
          error: `Valid employee id and password (min ${MIN_PASSWORD_LENGTH} characters) are required.`,
        },
        { status: 400 }
      );
    }

    const supabase = getSupabaseServerAuthClient();
    const { error } = await supabase.rpc("set_employee_password", {
      p_emp_id: targetEmpId,
      p_new_password: newPassword,
      p_actor_id: auth.session.id,
    });

    if (error) {
      return NextResponse.json(
        { error: `Failed to update password: ${error.message}` },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Unexpected error updating password.",
      },
      { status: 500 }
    );
  }
}
