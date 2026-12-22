import { NextResponse, type NextRequest } from "next/server";
import { requireAdminSession } from "@/lib/serverAuth";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";

export async function POST(request: NextRequest) {
  const auth = await requireAdminSession(request, { requireZonalHead: true });
  if (!auth.ok) return auth.response;

  try {
    const body = (await request.json().catch(() => null)) as {
      updates?: Array<{ id?: unknown; sort_order?: unknown }>;
    } | null;

    const updates = Array.isArray(body?.updates)
      ? body.updates
          .filter(
            (u) =>
              typeof u?.id === "string" &&
              u.id.trim().length > 0 &&
              typeof u?.sort_order === "number" &&
              Number.isFinite(u.sort_order)
          )
          .map((u) => ({
            id: String(u.id).trim(),
            sort_order: Math.max(1, Math.round(Number(u.sort_order))),
          }))
      : [];

    if (updates.length === 0) {
      return NextResponse.json({ ok: true });
    }

    const supabase = getSupabaseAdminClient();
    const results = await Promise.all(
      updates.map((u) =>
        supabase
          .from("form_fields")
          .update({ sort_order: u.sort_order })
          .eq("id", u.id)
          .eq("company_id", auth.session.company_id)
      )
    );

    const failed = results.find((r) => r.error);
    if (failed?.error) {
      return NextResponse.json(
        { error: `Failed to save question order: ${failed.error.message}` },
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
            : "Unexpected error reordering fields.",
      },
      { status: 500 }
    );
  }
}
