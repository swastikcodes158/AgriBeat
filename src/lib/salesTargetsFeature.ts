import { NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";

/**
 * Reads `companies.enable_sales_targets` for the given tenant.
 * Fails closed to `false` if column is missing or query errors.
 */
export async function isCompanySalesTargetsEnabled(
  companyId: string
): Promise<boolean> {
  try {
    const supabase = getSupabaseAdminClient();
    const { data, error } = await supabase
      .from("companies")
      .select("enable_sales_targets")
      .eq("id", companyId)
      .maybeSingle();
    if (error || !data) return false;
    return (
      (data as { enable_sales_targets?: boolean | null })
        .enable_sales_targets === true
    );
  } catch {
    return false;
  }
}

export function salesTargetsDisabledResponse() {
  return NextResponse.json(
    {
      error: "Sales & Targets module is disabled for this company.",
      disabled: true,
    },
    { status: 404 }
  );
}
