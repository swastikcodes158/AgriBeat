import { NextResponse, type NextRequest } from "next/server";
import {
  canAccessAdminDashboard,
  isZonalHeadDesignation,
} from "@/lib/routing";
import {
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_SECONDS,
  signSessionToken,
  verifySessionToken,
  type SessionCookiePayload,
} from "@/lib/sessionCookie";
import { getSupabaseServerAuthClient } from "@/lib/supabaseAdmin";
import type { Employee } from "@/types/database";

export function isSecureRequest(request: NextRequest): boolean {
  const proto = request.headers.get("x-forwarded-proto");
  if (proto) {
    return proto.split(",")[0].trim().toLowerCase() === "https";
  }
  return request.url.startsWith("https://");
}

export function clearSessionCookieOnResponse(
  response: NextResponse,
  secure: boolean
): NextResponse {
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
    secure,
  });
  return response;
}

export async function setSessionCookieOnResponse(
  response: NextResponse,
  payload: Omit<SessionCookiePayload, "exp">,
  secure: boolean
): Promise<NextResponse> {
  const token = await signSessionToken(payload);
  response.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
    secure,
  });
  return response;
}

export function extractEmployeeFromRpc(data: unknown): Partial<Employee> | null {
  if (!data) return null;
  if (Array.isArray(data)) {
    return extractEmployeeFromRpc(data[0]);
  }
  if (typeof data !== "object") return null;

  const obj = data as Record<string, unknown>;
  if (obj.valid === false || obj.active === false) {
    return null;
  }
  if (obj.employee && typeof obj.employee === "object") {
    return obj.employee as Partial<Employee>;
  }
  if ("id" in obj || "access_status" in obj || "designation" in obj) {
    return obj as Partial<Employee>;
  }
  return null;
}

export function extractRpcErrorMessage(data: unknown): string | null {
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const obj = data as Record<string, unknown>;
  if (typeof obj.error === "string" && obj.error.trim().length > 0) {
    return obj.error.trim();
  }
  return null;
}

/**
 * Verifies BOTH the signed HttpOnly cookie AND live employee status in Supabase.
 * Safe to call from both Route Handlers and Server Components.
 */
export async function verifyLiveEmployeeFromToken(
  token: string | null | undefined
): Promise<
  | { ok: true; session: SessionCookiePayload; employee: Partial<Employee> }
  | { ok: false; status: 401 | 403; reason: string }
> {
  const parsed = await verifySessionToken(token);
  if (!parsed) {
    return {
      ok: false,
      status: 401,
      reason: "Unauthorized: Missing or invalid session cookie.",
    };
  }

  try {
    const supabase = getSupabaseServerAuthClient();
    const { data, error } = await supabase.rpc("verify_employee_session", {
      p_emp_id: parsed.id,
    });

    if (error) {
      return {
        ok: false,
        status: 401,
        reason: "Unauthorized: Session verification failed.",
      };
    }

    const rpcErr = extractRpcErrorMessage(data);
    if (rpcErr) {
      return {
        ok: false,
        status: 403,
        reason: rpcErr,
      };
    }

    const emp = extractEmployeeFromRpc(data);
    const liveStatus = String(emp?.access_status ?? "").trim().toLowerCase();
    if (!emp || liveStatus !== "active") {
      return {
        ok: false,
        status: 403,
        reason: "Forbidden: Account is no longer active.",
      };
    }

    const verifiedSession: SessionCookiePayload = {
      id: typeof emp.id === "string" && emp.id.trim() ? emp.id.trim() : parsed.id,
      company_id:
        typeof emp.company_id === "string" && emp.company_id.trim()
          ? emp.company_id.trim()
          : parsed.company_id,
      designation:
        typeof emp.designation === "string" && emp.designation.trim()
          ? emp.designation.trim()
          : parsed.designation,
      access_status: "active",
      exp: parsed.exp,
    };

    return { ok: true, session: verifiedSession, employee: emp };
  } catch {
    return {
      ok: false,
      status: 401,
      reason: "Unauthorized: Could not validate session.",
    };
  }
}

export async function requireVerifiedSession(
  request: NextRequest
): Promise<
  | { ok: true; session: SessionCookiePayload; employee: Partial<Employee> }
  | { ok: false; response: NextResponse }
> {
  const secure = isSecureRequest(request);
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const result = await verifyLiveEmployeeFromToken(token);
  if (!result.ok) {
    return {
      ok: false,
      response: clearSessionCookieOnResponse(
        NextResponse.json({ error: result.reason }, { status: result.status }),
        secure
      ),
    };
  }
  return result;
}

export async function requireAdminSession(
  request: NextRequest,
  options: { requireZonalHead?: boolean } = {}
): Promise<
  | { ok: true; session: SessionCookiePayload; employee: Partial<Employee> }
  | { ok: false; response: NextResponse }
> {
  const verified = await requireVerifiedSession(request);
  if (!verified.ok) return verified;

  const { designation } = verified.session;
  const allowed = options.requireZonalHead
    ? isZonalHeadDesignation(designation)
    : canAccessAdminDashboard(designation);

  if (!allowed) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: options.requireZonalHead
            ? "Forbidden: Zonal Head privileges required."
            : "Forbidden: Admin privileges required.",
        },
        { status: 403 }
      ),
    };
  }

  return verified;
}
