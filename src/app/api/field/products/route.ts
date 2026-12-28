import { NextResponse, type NextRequest } from "next/server";
import { requireVerifiedSession } from "@/lib/serverAuth";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";
import type { Product } from "@/types/database";

function isMissingTableError(msg: string | undefined): boolean {
  const m = String(msg ?? "").toLowerCase();
  return m.includes("does not exist") || m.includes("schema cache");
}

/**
 * GET /api/field/products
 * Returns ONLY active products for the logged-in employee's tenant (`company_id`).
 */
export async function GET(request: NextRequest) {
  const auth = await requireVerifiedSession(request);
  if (!auth.ok) return auth.response;

  try {
    const supabase = getSupabaseAdminClient();
    const { data, error } = await supabase
      .from("products")
      .select("*")
      .eq("company_id", auth.session.company_id)
      .eq("is_active", true)
      .order("crop_name", { ascending: true })
      .order("name", { ascending: true });

    if (error) {
      if (isMissingTableError(error.message)) {
        return NextResponse.json({
          products: [],
          tablesAvailable: false,
          message:
            "Run supabase/products_catalog.sql in Supabase SQL Editor to enable Products.",
        });
      }
      return NextResponse.json(
        { error: `Failed to load products: ${error.message}` },
        { status: 500 }
      );
    }

    const products: Product[] = ((data ?? []) as Product[]).map((p) => ({
      ...p,
      packing_types: Array.isArray(p.packing_types)
        ? p.packing_types.map((s) => String(s ?? "").trim()).filter(Boolean)
        : [],
    }));

    return NextResponse.json({ products, tablesAvailable: true });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Unexpected error loading products.",
      },
      { status: 500 }
    );
  }
}
