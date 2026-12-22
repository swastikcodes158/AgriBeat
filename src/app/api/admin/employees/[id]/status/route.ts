import { NextResponse, type NextRequest } from "next/server";
import { requireAdminSession } from "@/lib/serverAuth";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";

const ALLOWED_STATUSES = new Set(["active", "blocked", "pending", "expired"]);

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminSession(request, { requireZonalHead: true });
  if (!auth.ok) return auth.response;

  try {
    const { id: targetEmpId } = await context.params;
    const body = (await request.json().catch(() => null)) as {
      status?: unknown;
    } | null;

    const status =
      typeof body?.status === "string" ? body.status.trim().toLowerCase() : "";

    if (!targetEmpId || !ALLOWED_STATUSES.has(status)) {
      return NextResponse.json(
        { error: "Valid employee id and status are required." },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdminClient();
    const { error } = await supabase
      .from("employees")
      .update({ access_status: status })
      .eq("id", targetEmpId)
      .eq("company_id", auth.session.company_id);

    if (error) {
      return NextResponse.json(
        { error: `Failed to update employee status: ${error.message}` },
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
            : "Unexpected error updating status.",
      },
      { status: 500 }
    );
  }
}
