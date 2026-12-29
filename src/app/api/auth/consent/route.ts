import { NextResponse, type NextRequest } from "next/server";
import { writeAuditLog } from "@/lib/auditLog";
import { requireVerifiedSession } from "@/lib/serverAuth";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";

export const CURRENT_CONSENT_VERSION = "2026.1";

/**
 * POST /api/auth/consent
 * Records DPDP consent acceptance (`consent_accepted_at` & `consent_version`)
 * for the authenticated employee in `agribeat_session`.
 */
export async function POST(request: NextRequest) {
  const auth = await requireVerifiedSession(request);
  if (!auth.ok) return auth.response;

  try {
    const body = (await request.json().catch(() => null)) as {
      accepted?: unknown;
      consent_version?: unknown;
    } | null;

    if (body?.accepted !== true) {
      return NextResponse.json(
        { error: "Please check the consent box to proceed." },
        { status: 400 }
      );
    }

    const version =
      typeof body?.consent_version === "string" && body.consent_version.trim()
        ? body.consent_version.trim().slice(0, 32)
        : CURRENT_CONSENT_VERSION;

    const nowIso = new Date().toISOString();
    const supabase = getSupabaseAdminClient();

    const { error } = await supabase
      .from("employees")
      .update({
        consent_accepted_at: nowIso,
        consent_version: version,
      })
      .eq("id", auth.session.id)
      .eq("company_id", auth.session.company_id);

    if (error) {
      const code = String(error.code ?? "").toUpperCase();
      if (code === "42703" || code === "PGRST204") {
        // Gracefully accept in-session until Step 2 SQL migration is applied
        return NextResponse.json({
          ok: true,
          consent_accepted_at: nowIso,
          consent_version: version,
          migrationPending: true,
        });
      }
      return NextResponse.json(
        { error: `Failed to save consent: ${error.message}` },
        { status: 500 }
      );
    }

    await writeAuditLog({
      companyId: auth.session.company_id,
      actorEmployeeId: auth.session.id,
      action: "consent.accepted",
      entityType: "employee",
      entityId: auth.session.id,
      afterJson: { consent_accepted_at: nowIso, consent_version: version },
      request,
    });

    return NextResponse.json({
      ok: true,
      consent_accepted_at: nowIso,
      consent_version: version,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Unexpected consent error.",
      },
      { status: 500 }
    );
  }
}
