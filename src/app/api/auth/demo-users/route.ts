import { NextResponse } from "next/server";
import { COMPANY_CODE } from "@/lib/constants";
import {
  getSupabaseAdminClient,
  isServiceRoleConfigured,
} from "@/lib/supabaseAdmin";
import type { Company, Employee } from "@/types/database";

const SAFE_DEMO_FIELDS = [
  "id",
  "company_id",
  "emp_code",
  "name",
  "mobile",
  "designation",
  "region_name",
  "access_status",
  "employment_type",
  "access_expires_at",
  "approved_by",
  "total_points",
  "manager_id",
  "territory_name",
  "terminated_at",
  "is_claimed",
] as const;

function sanitizeEmployee(raw: Record<string, unknown>): Employee {
  const safe: Record<string, unknown> = {};
  for (const key of SAFE_DEMO_FIELDS) {
    if (key in raw) {
      safe[key] = raw[key];
    }
  }
  return safe as unknown as Employee;
}

/**
 * Returns live demo employees scoped strictly by company_id when NEXT_PUBLIC_ENABLE_DEMO === "true".
 * Uses SUPABASE_SERVICE_ROLE_KEY on the server so RLS never blanks out the switcher during testing,
 * while strictly omitting password hashes and private fields.
 */
export async function GET() {
  if (process.env.NEXT_PUBLIC_ENABLE_DEMO !== "true") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  if (!isServiceRoleConfigured()) {
    return NextResponse.json(
      {
        error:
          "SUPABASE_SERVICE_ROLE_KEY is not configured on the server; falling back to client query.",
      },
      { status: 503 }
    );
  }

  try {
    const supabase = getSupabaseAdminClient();
    const { data: companyData, error: companyErr } = await supabase
      .from("companies")
      .select("*")
      .eq("code", COMPANY_CODE)
      .maybeSingle();

    if (companyErr) {
      return NextResponse.json(
        { error: `Company lookup failed: ${companyErr.message}` },
        { status: 500 }
      );
    }
    if (!companyData) {
      return NextResponse.json(
        { error: `Company '${COMPANY_CODE}' was not found.` },
        { status: 404 }
      );
    }

    const { data, error } = await supabase
      .from("employees")
      .select("*")
      .eq("company_id", companyData.id)
      .order("name", { ascending: true });

    if (error) {
      return NextResponse.json(
        { error: `Failed to load employees: ${error.message}` },
        { status: 500 }
      );
    }

    const rows = ((data ?? []) as unknown as Array<Record<string, unknown>>)
      .filter((row) => {
        const status = String(row.access_status ?? "").trim().toLowerCase();
        const terminatedAt = row.terminated_at;
        if (status === "terminated") return false;
        if (terminatedAt && String(terminatedAt).trim().length > 0) return false;
        return true;
      })
      .map(sanitizeEmployee);

    return NextResponse.json({
      company: companyData as Company,
      employees: rows,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Unexpected error loading demo employees.",
      },
      { status: 500 }
    );
  }
}
