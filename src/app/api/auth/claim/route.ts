import { NextResponse, type NextRequest } from "next/server";
import { COMPANY_CODE, DEMO_COMPANY_ID, EMPLOYEE_COLUMNS } from "@/lib/constants";
import { isSingleDeviceLockEnabled } from "@/lib/deviceLock";
import {
  clearSessionCookieOnResponse,
  extractEmployeeFromRpc,
  extractRpcErrorMessage,
  isSecureRequest,
  setSessionCookieOnResponse,
} from "@/lib/serverAuth";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";
import { normalizeMobileInput } from "@/lib/routing";
import { getSupabaseServerAuthClient } from "@/lib/supabaseAdmin";
import type { Employee } from "@/types/database";

const MIN_PASSWORD_LENGTH = 8;

export async function POST(request: NextRequest) {
  const secure = isSecureRequest(request);

  try {
    const body = (await request.json().catch(() => null)) as {
      empId?: unknown;
      activationCode?: unknown;
      realMobile?: unknown;
      newPassword?: unknown;
      deviceId?: unknown;
      deviceInfo?: unknown;
    } | null;

    const empId = typeof body?.empId === "string" ? body.empId.trim() : "";
    const activationCode =
      typeof body?.activationCode === "string" ? body.activationCode.trim() : "";
    const realMobile = normalizeMobileInput(
      typeof body?.realMobile === "string" ? body.realMobile : ""
    );
    const newPassword =
      typeof body?.newPassword === "string" ? body.newPassword.trim() : "";
    const deviceId =
      typeof body?.deviceId === "string" && body.deviceId.trim().length > 0
        ? body.deviceId.trim()
        : "";
    const deviceInfo =
      typeof body?.deviceInfo === "string" && body.deviceInfo.trim().length > 0
        ? body.deviceInfo.trim().slice(0, 120)
        : "Unknown Device";

    if (!empId) {
      return NextResponse.json(
        { error: "Please select your name from the list." },
        { status: 400 }
      );
    }

    const rl = checkRateLimit({
      scope: "auth:claim",
      ip: getClientIp(request),
      identifier: realMobile || empId,
      limit: 8,
      windowSec: 60,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        {
          error: `Too many activation attempts. Please wait ${rl.retryAfterSec}s and try again.`,
        },
        {
          status: 429,
          headers: { "Retry-After": String(rl.retryAfterSec) },
        }
      );
    }
    if (!activationCode) {
      return NextResponse.json(
        { error: "Please enter the Zone Activation Code." },
        { status: 400 }
      );
    }
    if (!/^[6-9]\d{9}$/.test(realMobile)) {
      return NextResponse.json(
        {
          error:
            "Enter a valid 10-digit mobile number starting with 6, 7, 8, or 9.",
        },
        { status: 400 }
      );
    }
    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      return NextResponse.json(
        {
          error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`,
        },
        { status: 400 }
      );
    }

    const supabase = getSupabaseServerAuthClient();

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

    const { data, error } = await supabase.rpc("claim_employee_profile", {
      p_emp_id: empId,
      p_activation_code: activationCode,
      p_real_mobile: realMobile,
      p_new_password: newPassword,
    });

    if (error) {
      return clearSessionCookieOnResponse(
        NextResponse.json(
          { error: error.message || "Failed to activate profile." },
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
          {
            error:
              "Activation failed. Please verify the activation code and try again.",
          },
          { status: 401 }
        ),
        secure
      );
    }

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

    if (status !== "active") {
      return clearSessionCookieOnResponse(
        NextResponse.json({
          employee: fullEmployee,
          company: companyData,
          active: false,
        }),
        secure
      );
    }

    if (isSingleDeviceLockEnabled() && deviceId) {
      await supabase.rpc("claim_employee_device_lock", {
        p_emp_id: fullEmployee.id,
        p_device_id: deviceId,
        p_device_info: deviceInfo,
      });
      fullEmployee = {
        ...fullEmployee,
        active_device_id: deviceId,
        active_device_info: deviceInfo,
      };
    }

    const response = NextResponse.json({
      employee: fullEmployee,
      company: companyData,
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
            err instanceof Error
              ? err.message
              : "Unexpected activation error.",
        },
        { status: 500 }
      ),
      secure
    );
  }
}
