import { NextResponse, type NextRequest } from "next/server";
import { isSingleDeviceLockEnabled } from "@/lib/deviceLock";
import { requireVerifiedSession } from "@/lib/serverAuth";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";

export async function POST(request: NextRequest) {
  const auth = await requireVerifiedSession(request);
  if (!auth.ok) return auth.response;

  if (!isSingleDeviceLockEnabled()) {
    return NextResponse.json({
      valid: true,
      deviceLockDisabled: true,
    });
  }

  try {
    const body = (await request.json().catch(() => null)) as {
      deviceId?: unknown;
    } | null;

    const deviceId =
      typeof body?.deviceId === "string" ? body.deviceId.trim() : "";

    if (!deviceId) {
      return NextResponse.json(
        { valid: false, reason: "DEVICE_LOCK_RESET" },
        { status: 200 }
      );
    }

    const supabase = getSupabaseAdminClient();
    const { data, error } = await supabase
      .from("employees")
      .select("active_device_id, active_device_info")
      .eq("id", auth.session.id)
      .eq("company_id", auth.session.company_id)
      .maybeSingle();

    if (error) {
      const msg = error.message.toLowerCase();
      // Gracefully allow if columns are not yet created in Supabase
      if (msg.includes("does not exist") || msg.includes("column")) {
        return NextResponse.json({ valid: true, activeDeviceId: deviceId });
      }
      return NextResponse.json(
        { error: `Device verification failed: ${error.message}` },
        { status: 500 }
      );
    }

    const row = (data ?? null) as {
      active_device_id?: string | null;
      active_device_info?: string | null;
    } | null;
    const serverDeviceId = row?.active_device_id
      ? String(row.active_device_id).trim()
      : null;

    if (!serverDeviceId || serverDeviceId !== deviceId) {
      return NextResponse.json({
        valid: false,
        reason: "DEVICE_LOCK_RESET",
        activeDeviceInfo: row?.active_device_info ?? null,
      });
    }

    return NextResponse.json({
      valid: true,
      activeDeviceId: serverDeviceId,
      activeDeviceInfo: row?.active_device_info ?? null,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Unexpected device verification error.",
      },
      { status: 500 }
    );
  }
}
