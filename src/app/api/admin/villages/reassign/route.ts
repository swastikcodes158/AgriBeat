import { NextResponse, type NextRequest } from "next/server";
import { cacheDel, cacheKeyVillages } from "@/lib/serverCache";
import { requireAdminSession } from "@/lib/serverAuth";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";

export async function POST(request: NextRequest) {
  const auth = await requireAdminSession(request, {
    requireHierarchyEditor: true,
  });
  if (!auth.ok) return auth.response;

  try {
    const body = (await request.json().catch(() => null)) as {
      villageIds?: unknown;
      targetEmpId?: unknown;
    } | null;

    const villageIds = Array.isArray(body?.villageIds)
      ? body.villageIds.filter((v): v is string => typeof v === "string" && v.trim().length > 0)
      : [];
    const targetEmpId =
      typeof body?.targetEmpId === "string" ? body.targetEmpId.trim() : "";

    if (villageIds.length === 0 || !targetEmpId) {
      return NextResponse.json(
        { error: "villageIds and targetEmpId are required." },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdminClient();
    const { data, error } = await supabase
      .from("villages_beat")
      .update({ assigned_emp_id: targetEmpId })
      .in("id", villageIds)
      .eq("company_id", auth.session.company_id)
      .select("id");

    if (error) {
      return NextResponse.json(
        { error: `Failed to reassign villages: ${error.message}` },
        { status: 500 }
      );
    }

    await cacheDel(cacheKeyVillages(auth.session.company_id));
    return NextResponse.json({ movedCount: (data ?? []).length });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Unexpected error reassigning villages.",
      },
      { status: 500 }
    );
  }
}
