import { NextResponse, type NextRequest } from "next/server";
import {
  clearSessionCookieOnResponse,
  isSecureRequest,
  requireVerifiedSession,
  setSessionCookieOnResponse,
} from "@/lib/serverAuth";

/**
 * POST /api/auth/session
 * SECURITY: Never accepts an arbitrary client-supplied employee id.
 * Requires an ALREADY valid signed `agribeat_session` cookie and refreshes it from Supabase.
 * New logins must authenticate via POST /api/auth/login or POST /api/auth/claim.
 */
export async function POST(request: NextRequest) {
  const secure = isSecureRequest(request);
  const verified = await requireVerifiedSession(request);
  if (!verified.ok) {
    return verified.response;
  }

  try {
    const response = NextResponse.json({
      ok: true,
      session: {
        id: verified.session.id,
        company_id: verified.session.company_id,
        designation: verified.session.designation,
        access_status: verified.session.access_status,
      },
    });

    await setSessionCookieOnResponse(
      response,
      {
        id: verified.session.id,
        company_id: verified.session.company_id,
        designation: verified.session.designation,
        access_status: verified.session.access_status,
      },
      secure
    );

    return response;
  } catch (err) {
    return clearSessionCookieOnResponse(
      NextResponse.json(
        {
          error:
            err instanceof Error
              ? err.message
              : "Unexpected error refreshing session.",
        },
        { status: 500 }
      ),
      secure
    );
  }
}

export async function DELETE(request: NextRequest) {
  const secure = isSecureRequest(request);
  return clearSessionCookieOnResponse(NextResponse.json({ ok: true }), secure);
}
