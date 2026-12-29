import { NextResponse, type NextRequest } from "next/server";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";
import { isZonalHeadDesignation } from "@/lib/routing";
import { requireVerifiedSession } from "@/lib/serverAuth";
import { getSupabaseServerAuthClient } from "@/lib/supabaseAdmin";

const MIN_PASSWORD_LENGTH = 8;

/**
 * POST /api/auth/password
 * Allows any authenticated user to change THEIR OWN password.
 * Also permits ZONAL_HEAD to reset another employee's password.
 * `p_actor_id` is ALWAYS derived from the verified HttpOnly cookie (never from body).
 */
export async function POST(request: NextRequest) {
  const auth = await requireVerifiedSession(request);
  if (!auth.ok) return auth.response;

  const rl = checkRateLimit({
    scope: "auth:password",
    ip: getClientIp(request),
    identifier: auth.session.id,
    limit: 8,
    windowSec: 60,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      {
        error: `Too many password attempts. Please wait ${rl.retryAfterSec}s and try again.`,
      },
      {
        status: 429,
        headers: { "Retry-After": String(rl.retryAfterSec) },
      }
    );
  }

  try {
    const body = (await request.json().catch(() => null)) as {
      empId?: unknown;
      newPassword?: unknown;
    } | null;

    const targetEmpId =
      typeof body?.empId === "string" && body.empId.trim()
        ? body.empId.trim()
        : auth.session.id;
    const newPassword =
      typeof body?.newPassword === "string" ? body.newPassword : "";

    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      return NextResponse.json(
        {
          error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`,
        },
        { status: 400 }
      );
    }

    const isSelf = targetEmpId === auth.session.id;
    const isZonalHead = isZonalHeadDesignation(auth.session.designation);

    if (!isSelf && !isZonalHead) {
      return NextResponse.json(
        { error: "Forbidden: You can only change your own password." },
        { status: 403 }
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
