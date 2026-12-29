import { NextResponse, type NextRequest } from "next/server";
import {
  CACHE_TTL_PRODUCTS_SEC,
  cacheKeyProducts,
  cacheReadThrough,
} from "@/lib/serverCache";
import { requireVerifiedSession } from "@/lib/serverAuth";
import { startRequestLogger } from "@/lib/serverLogger";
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

  const logger = startRequestLogger("/api/field/products", auth.session.company_id);

  try {
    const companyId = auth.session.company_id;
    const { data: result, hit } = await cacheReadThrough<{
      products: Product[];
      tablesAvailable: boolean;
      message?: string;
    }>(cacheKeyProducts(companyId), CACHE_TTL_PRODUCTS_SEC, async () => {
      const supabase = getSupabaseAdminClient();
      const { data, error } = await supabase
        .from("products")
        .select("*")
        .eq("company_id", companyId)
        .eq("is_active", true)
        .order("crop_name", { ascending: true })
        .order("name", { ascending: true });

      if (error) {
        if (isMissingTableError(error.message)) {
          return {
            products: [],
            tablesAvailable: false,
            message:
              "Run supabase/products_catalog.sql in Supabase SQL Editor to enable Products.",
          };
        }
        throw new Error(`Failed to load products: ${error.message}`);
      }

      const products: Product[] = ((data ?? []) as Product[]).map((p) => ({
        ...p,
        packing_types: Array.isArray(p.packing_types)
          ? p.packing_types.map((s) => String(s ?? "").trim()).filter(Boolean)
          : [],
      }));

      return { products, tablesAvailable: true };
    });

    logger.info("Served active products", { cache_hit: hit, count: result.products.length });
    return NextResponse.json(result, {
      headers: { "X-Cache": hit ? "HIT" : "MISS" },
    });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Unexpected error loading products.";
    logger.error(msg, "PRODUCTS_READ_ERROR");
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
