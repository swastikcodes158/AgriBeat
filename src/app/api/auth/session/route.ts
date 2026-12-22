import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import {
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_SECONDS,
  signSessionToken,
} from "@/lib/sessionCookie";
import type { Database, Employee } from "@/types/database";

function isSecureRequest(request: NextRequest): boolean {
  const proto = request.headers.get("x-forwarded-proto");
  if (proto) {
    return proto.split(",")[0].trim().toLowerCase() === "https";
  }
  return request.url.startsWith("https://");
}

function clearCookie(response: NextResponse, secure: boolean): NextResponse {
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
    secure,
  });
  return response;
}

function extractVerifiedEmployee(data: unknown): Partial<Employee> | null {
  if (!data) return null;
  if (Array.isArray(data)) {
    return extractVerifiedEmployee(data[0]);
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

function extractRpcError(data: unknown): string | null {
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const obj = data as Record<string, unknown>;
  if (typeof obj.error === "string" && obj.error.trim().length > 0) {
    return obj.error.trim();
  }
  return null;
}

export async function POST(request: NextRequest) {
  const secure = isSecureRequest(request);

  try {
    const body = (await request.json().catch(() => null)) as {
      id?: unknown;
      company_id?: unknown;
      designation?: unknown;
      access_status?: unknown;
    } | null;

    const id = typeof body?.id === "string" ? body.id.trim() : "";
    if (!id) {
      return clearCookie(
        NextResponse.json(
          { error: "Employee id is required to establish a session." },
          { status: 400 }
        ),
        secure
      );
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "";
    const supabaseAnonKey =
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? "";

    if (!supabaseUrl || !supabaseAnonKey) {
      return NextResponse.json(
        { error: "Supabase environment variables are not configured." },
        { status: 500 }
      );
    }

    const supabase = createClient<Database>(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    const { data, error } = await supabase.rpc("verify_employee_session", {
      p_emp_id: id,
    });

    if (error) {
      return clearCookie(
        NextResponse.json(
          { error: error.message || "Failed to verify employee session." },
          { status: 401 }
        ),
        secure
      );
    }

    const rpcErr = extractRpcError(data);
    if (rpcErr) {
      return clearCookie(
        NextResponse.json({ error: rpcErr }, { status: 403 }),
        secure
      );
    }

    const verified = extractVerifiedEmployee(data);
    const accessStatus = String(
      verified?.access_status ?? ""
    )
      .trim()
      .toLowerCase();

    if (!verified || accessStatus !== "active") {
      return clearCookie(
        NextResponse.json(
          { error: "Employee session is not active." },
          { status: 403 }
        ),
        secure
      );
    }

    // Use verified database values rather than trusting client-supplied role/status
    const verifiedPayload = {
      id: typeof verified.id === "string" && verified.id.trim() ? verified.id.trim() : id,
      company_id:
        typeof verified.company_id === "string" && verified.company_id.trim()
          ? verified.company_id.trim()
          : typeof body?.company_id === "string"
            ? body.company_id.trim()
            : "",
      designation:
        typeof verified.designation === "string" && verified.designation.trim()
          ? verified.designation.trim()
          : typeof body?.designation === "string"
            ? body.designation.trim()
            : "",
      access_status: "active",
    };

    const token = await signSessionToken(verifiedPayload);
    const response = NextResponse.json({
      ok: true,
      session: verifiedPayload,
    });

    response.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_MAX_AGE_SECONDS,
      secure,
    });

    return response;
  } catch (err) {
    return clearCookie(
      NextResponse.json(
        {
          error:
            err instanceof Error
              ? err.message
              : "Unexpected error creating session.",
        },
        { status: 500 }
      ),
      secure
    );
  }
}

export async function DELETE(request: NextRequest) {
  const secure = isSecureRequest(request);
  const response = NextResponse.json({ ok: true });
  return clearCookie(response, secure);
}
