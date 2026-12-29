import { NextResponse, type NextRequest } from "next/server";
import { isSingleDeviceLockEnabled } from "@/lib/deviceLock";
import { requireVerifiedSession } from "@/lib/serverAuth";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";

export async function POST(request: NextRequest) {
  const auth = await requireVerifiedSession(request);
  if (!auth.ok) return auth.response;

  if (!isSingleDeviceLockEnabled()) {
    return NextResponse.json({
      ok: true,
      skipped: true,
      deviceLockDisabled: true,
    });
  }

  try {
    const body = (await request.json().catch(() => null)) as {
      deviceId?: unknown;
    } | null;

    const deviceId =
      typeof body?.deviceId === "string" ? body.deviceId.trim() : "";

    const supabase = getSupabaseAdminClient();
    const { error } = await supabase.rpc("release_employee_device_lock", {
      p_emp_id: auth.session.id,
      p_device_id: deviceId || null,
      p_force_admin: false,
    });

    if (error) {
      const msg = error.message.toLowerCase();
      if (
        msg.includes("could not find the function") ||
        msg.includes("does not exist")
      ) {
        return NextResponse.json({ ok: true, skipped: true });
      }
      return NextResponse.json(
        { error: `Failed to release device lock: ${error.message}` },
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
            : "Unexpected error releasing device lock.",
      },
      { status: 500 }
    );
  }
}
