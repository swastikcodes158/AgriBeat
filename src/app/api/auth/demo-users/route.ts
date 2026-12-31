import { NextResponse } from "next/server";
import {
  DEMO_ACCOUNTS,
  DEMO_COMPANY_CODE,
  DEMO_COMPANY_ID,
  DEMO_COMPANY_NAME,
} from "@/lib/constants";
import type { Company, Employee } from "@/types/database";

/**
 * Returns the clean neutral demo accounts when NEXT_PUBLIC_ENABLE_DEMO === "true":
 *   1. Aarav Mehta (Demo Admin) — 9000000001 -> /admin
 *   2. Rohan Verma (Demo TBM/SO) — 9000000002 -> /field
 *   3. Priya Sharma (Demo TBM 2) — 9000000003 -> /field
 */
export async function GET() {
  if (process.env.NEXT_PUBLIC_ENABLE_DEMO !== "true") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const company: Company = {
    id: DEMO_COMPANY_ID,
    code: DEMO_COMPANY_CODE,
    name: DEMO_COMPANY_NAME,
  };

  const employees: Employee[] = DEMO_ACCOUNTS.map((acct) => ({
    id: acct.id,
    company_id: DEMO_COMPANY_ID,
    emp_code:
      acct.id === "demo-admin"
        ? "AB-ADM-01"
        : acct.id === "demo-field"
          ? "AB-TBM-02"
          : "AB-TBM-03",
    name: acct.name,
    mobile: acct.mobile,
    designation: acct.designation,
    region_name: "Demo Zone",
    access_status: "active",
    employment_type: "permanent",
    access_expires_at: null,
    approved_by: null,
    total_points: 0,
    is_claimed: true,
    profile_name_confirmed: true,
  }));

  return NextResponse.json({ company, employees });
}
