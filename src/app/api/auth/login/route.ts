import { NextResponse, type NextRequest } from "next/server";
import { COMPANY_CODE, EMPLOYEE_COLUMNS } from "@/lib/constants";
import {
  clearSessionCookieOnResponse,
  extractEmployeeFromRpc,
  extractRpcErrorMessage,
  isSecureRequest,
  setSessionCookieOnResponse,
} from "@/lib/serverAuth";
import { isValidMobile, normalizeMobileInput } from "@/lib/routing";
import { getSupabaseServerAuthClient } from "@/lib/supabaseAdmin";
import type { Employee } from "@/types/database";

const MIN_PASSWORD_LENGTH = 8;

export async function POST(request: NextRequest) {
  const secure = isSecureRequest(request);

  try {
    const body = (await request.json().catch(() => null)) as {
      mobile?: unknown;
      password?: unknown;
    } | null;

    const cleanMobile = normalizeMobileInput(
      typeof body?.mobile === "string" ? body.mobile : ""
    );
    const cleanPassword =
      typeof body?.password === "string" ? body.password.trim() : "";

    if (!isValidMobile(cleanMobile)) {
      return NextResponse.json(
        { error: "Please enter a valid 10-digit mobile number." },
        { status: 400 }
      );
    }

    if (cleanPassword.length < MIN_PASSWORD_LENGTH) {
      return NextResponse.json(
        {
          error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`,
        },
        { status: 400 }
      );
    }

    const supabase = getSupabaseServerAuthClient();

    // Run expiry check server-side before evaluating login
    const expiryRes = await supabase.rpc("expire_temporary_employees");
    const rpcWarning = expiryRes.error
      ? `RPC expire_temporary_employees() failed: ${expiryRes.error.message}`
      : undefined;

    // Fetch company row
    const { data: companyData, error: companyErr } = await supabase
      .from("companies")
      .select("*")
      .eq("code", COMPANY_CODE)
      .maybeSingle();

    if (companyErr || !companyData) {
      return NextResponse.json(
        {
          error:
            companyErr?.message ||
            `Company with code '${COMPANY_CODE}' was not found.`,
        },
        { status: 500 }
      );
    }

    // Verify credentials strictly on the server via Supabase RPC
    const { data, error } = await supabase.rpc("login_with_mobile_password", {
      p_mobile: cleanMobile,
      p_password: cleanPassword,
    });

    if (error) {
      return clearSessionCookieOnResponse(
        NextResponse.json(
          { error: error.message || "RPC error while signing in." },
          { status: 401 }
        ),
        secure
      );
    }

    const rpcErr = extractRpcErrorMessage(data);
    if (rpcErr) {
      return clearSessionCookieOnResponse(
        NextResponse.json({ error: rpcErr }, { status: 401 }),
        secure
      );
    }

    const empPartial = extractEmployeeFromRpc(data);
    if (!empPartial?.id) {
      return clearSessionCookieOnResponse(
        NextResponse.json(
          { error: "Invalid mobile number or password." },
          { status: 401 }
        ),
        secure
      );
    }

    // Refresh full safe columns (never password_hash)
    let fullEmployee = empPartial as Employee;
    const { data: refreshed } = await supabase
      .from("employees")
      .select(EMPLOYEE_COLUMNS)
      .eq("id", empPartial.id)
      .maybeSingle();

    if (refreshed) {
      fullEmployee = refreshed as Employee;
    }

    const status = String(fullEmployee.access_status ?? "")
      .trim()
      .toLowerCase();

    // Check expiry timestamp safety
    const isExpiredByTime = Boolean(
      fullEmployee.access_expires_at &&
        !Number.isNaN(new Date(fullEmployee.access_expires_at).getTime()) &&
        new Date(fullEmployee.access_expires_at).getTime() < Date.now()
    );

    if (status !== "active" || isExpiredByTime) {
      const effectiveEmployee = isExpiredByTime
        ? { ...fullEmployee, access_status: "expired" }
        : fullEmployee;
      return clearSessionCookieOnResponse(
        NextResponse.json({
          employee: effectiveEmployee,
          company: companyData,
          rpcWarning,
          active: false,
        }),
        secure
      );
    }

    const response = NextResponse.json({
      employee: fullEmployee,
      company: companyData,
      rpcWarning,
      active: true,
    });

    await setSessionCookieOnResponse(
      response,
      {
        id: fullEmployee.id,
        company_id: fullEmployee.company_id || companyData.id,
        designation: fullEmployee.designation,
        access_status: "active",
      },
      secure
    );

    return response;
  } catch (err) {
    return clearSessionCookieOnResponse(
      NextResponse.json(
        {
          error:
            err instanceof Error ? err.message : "Unexpected login error.",
        },
        { status: 500 }
      ),
      secure
    );
  }
}
