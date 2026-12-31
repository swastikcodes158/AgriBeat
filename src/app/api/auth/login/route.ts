import { NextResponse, type NextRequest } from "next/server";
import { COMPANY_CODE, DEMO_COMPANY_ID, EMPLOYEE_COLUMNS } from "@/lib/constants";
import { isSingleDeviceLockEnabled } from "@/lib/deviceLock";
import {
  DEVICE_ID_COOKIE_NAME,
  DEVICE_ID_HEADER_NAME,
  shouldEnforceSingleDeviceForCompany,
} from "@/lib/deviceLockPolicy";
import {
  clearSessionCookieOnResponse,
  extractEmployeeFromRpc,
  extractRpcErrorMessage,
  isSecureRequest,
  setSessionCookieOnResponse,
} from "@/lib/serverAuth";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";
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
      deviceId?: unknown;
      deviceInfo?: unknown;
    } | null;

    const cleanMobile = normalizeMobileInput(
      typeof body?.mobile === "string" ? body.mobile : ""
    );
    const cleanPassword =
      typeof body?.password === "string" ? body.password.trim() : "";
    const bodyDeviceId =
      typeof body?.deviceId === "string" && body.deviceId.trim().length > 0
        ? body.deviceId.trim()
        : "";
    const headerDeviceId = request.headers.get(DEVICE_ID_HEADER_NAME)?.trim() ?? "";
    const cookieDeviceId = request.cookies.get(DEVICE_ID_COOKIE_NAME)?.value?.trim() ?? "";
    const deviceId = headerDeviceId || cookieDeviceId || bodyDeviceId;
    const deviceInfo =
      typeof body?.deviceInfo === "string" && body.deviceInfo.trim().length > 0
        ? body.deviceInfo.trim().slice(0, 120)
        : "Unknown Device";

    if (!isValidMobile(cleanMobile)) {
      return NextResponse.json(
        { error: "Please enter a valid 10-digit mobile number." },
        { status: 400 }
      );
    }

    const rl = checkRateLimit({
      scope: "auth:login",
      ip: getClientIp(request),
      identifier: cleanMobile,
      limit: 10,
      windowSec: 60,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        {
          error: `Too many login attempts. Please wait ${rl.retryAfterSec}s before trying again.`,
        },
        {
          status: 429,
          headers: { "Retry-After": String(rl.retryAfterSec) },
        }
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

    const rpcWarning: string | undefined = undefined;

    // Fetch active company row (neutral demo tenant UUID -> code -> first available tenant)
    let companyData = (
      await supabase
        .from("companies")
        .select("*")
        .eq("id", DEMO_COMPANY_ID)
        .maybeSingle()
    ).data;
    if (!companyData) {
      companyData = (
        await supabase
          .from("companies")
          .select("*")
          .eq("code", COMPANY_CODE)
          .maybeSingle()
      ).data;
    }
    if (!companyData) {
      const firstRes = await supabase
        .from("companies")
        .select("*")
        .limit(1)
        .maybeSingle();
      companyData = firstRes.data;
      if (firstRes.error || !companyData) {
        return NextResponse.json(
          {
            error:
              firstRes.error?.message ||
              "No company tenant was found in public.companies.",
          },
          { status: 500 }
        );
      }
    }

    // Verify credentials strictly on the server via Supabase RPC
    const { data, error } = await supabase.rpc("login_with_mobile_password", {
      p_mobile: cleanMobile,
      p_password: cleanPassword,
    });

    if (error) {
      const errMsg = String(error.message ?? "");
      // Never leak or block login if a legacy DB login_with_mobile_password body calls missing expire_temporary_employees()
      if (errMsg.toLowerCase().includes("expire_temporary_employees")) {
        return clearSessionCookieOnResponse(
          NextResponse.json(
            {
              error:
                "Database function login_with_mobile_password() still references the removed expire_temporary_employees() function. Run supabase/fix_remove_expire_rpc_call.sql in Supabase SQL Editor and retry.",
            },
            { status: 500 }
          ),
          secure
        );
      }
      return clearSessionCookieOnResponse(
        NextResponse.json(
          { error: errMsg || "RPC error while signing in." },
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

    // Refresh full safe columns (never password_hash), including permanent-account flags
    let fullEmployee = empPartial as Employee;
    const { data: refreshed } = await supabase
      .from("employees")
      .select(EMPLOYEE_COLUMNS)
      .eq("id", empPartial.id)
      .maybeSingle();

    if (refreshed) {
      fullEmployee = refreshed as Employee;
    }

    // Validate tenant scoping (`company_id`) and permanent-account `is_active` flag
    const resolvedCompanyId = String(
      fullEmployee.company_id || companyData.id || ""
    ).trim();
    if (!resolvedCompanyId) {
      return clearSessionCookieOnResponse(
        NextResponse.json(
          { error: "Unauthorized: Missing company_id for employee account." },
          { status: 401 }
        ),
        secure
      );
    }

    const { data: secRow } = await supabase
      .from("employees")
      .select("is_active, session_revoked_at")
      .eq("id", fullEmployee.id)
      .eq("company_id", resolvedCompanyId)
      .maybeSingle();

    if (secRow && (secRow as { is_active?: boolean | null }).is_active === false) {
      return clearSessionCookieOnResponse(
        NextResponse.json(
          { error: "Account has been deactivated." },
          { status: 401 }
        ),
        secure
      );
    }

    const status = String(fullEmployee.access_status ?? "")
      .trim()
      .toLowerCase();

    if (status !== "active") {
      return clearSessionCookieOnResponse(
        NextResponse.json({
          employee: fullEmployee,
          company: companyData,
          rpcWarning,
          active: false,
        }),
        secure
      );
    }

    // Per-Company Single-Device Lock:
    // Checks `companies.enforce_single_device` (default true for new companies)
    // and honors local dev/demo override flag cleanly.
    const enforceLock =
      isSingleDeviceLockEnabled() &&
      shouldEnforceSingleDeviceForCompany(companyData);
    if (enforceLock && deviceId) {
      const boundId = String(
        fullEmployee.bound_device_id || fullEmployee.active_device_id || ""
      ).trim();
      if (boundId && boundId !== deviceId) {
        return clearSessionCookieOnResponse(
          NextResponse.json(
            {
              error: `This account is already bound to another device (${fullEmployee.active_device_info || "Another Device"}). Ask your Admin to reset your device lock.`,
              code: "DEVICE_LOCKED",
              deviceInfo: fullEmployee.active_device_info || "Another Device",
            },
            { status: 403 }
          ),
          secure
        );
      }

      const lockRes = await supabase.rpc("claim_employee_device_lock", {
        p_emp_id: fullEmployee.id,
        p_device_id: deviceId,
        p_device_info: deviceInfo,
      });

      if (!lockRes.error && lockRes.data) {
        const raw = Array.isArray(lockRes.data)
          ? lockRes.data[0]
          : lockRes.data;
        if (raw && typeof raw === "object") {
          const lockObj = raw as Record<string, unknown>;
          const allowed = lockObj.allowed;
          const reason = String(lockObj.reason ?? "").trim();
          const lockedDeviceInfo = String(
            lockObj.device_info ?? lockObj.active_device_info ?? "Another Device"
          ).trim();

          if (
            allowed === false &&
            (reason === "ALREADY_LOGGED_IN_OTHER_DEVICE" || !reason)
          ) {
            return clearSessionCookieOnResponse(
              NextResponse.json(
                {
                  error: `This account is currently logged in on another phone (${lockedDeviceInfo}). To log in here, please log out from the previous device first (or contact your Admin to reset your device lock).`,
                  code: "ALREADY_LOGGED_IN_OTHER_DEVICE",
                  deviceInfo: lockedDeviceInfo,
                },
                { status: 409 }
              ),
              secure
            );
          }

          if (allowed === false) {
            return clearSessionCookieOnResponse(
              NextResponse.json(
                {
                  error:
                    reason ||
                    "Unable to claim device lock for this account. Contact your Admin.",
                },
                { status: 409 }
              ),
              secure
            );
          }
        }
      } else if (lockRes.error) {
        const msg = lockRes.error.message.toLowerCase();
        const isMissingFn =
          msg.includes("could not find the function") ||
          msg.includes("does not exist");
        if (!isMissingFn) {
          return clearSessionCookieOnResponse(
            NextResponse.json(
              { error: `Device lock check failed: ${lockRes.error.message}` },
              { status: 500 }
            ),
            secure
          );
        }
      }

      fullEmployee = {
        ...fullEmployee,
        bound_device_id: deviceId,
        active_device_id: deviceId,
        active_device_info: deviceInfo,
      };
    }

    const response = NextResponse.json({
      employee: fullEmployee,
      company: companyData,
      rpcWarning,
      active: true,
    });

    if (deviceId) {
      response.cookies.set(DEVICE_ID_COOKIE_NAME, deviceId, {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        maxAge: 60 * 60 * 24 * 365,
        secure,
      });
    }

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
