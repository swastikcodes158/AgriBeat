import { NextResponse, type NextRequest } from "next/server";
import { cacheDel, cacheKeyProducts } from "@/lib/serverCache";
import { requireAdminSession } from "@/lib/serverAuth";
import { withServerSpan } from "@/lib/serverTracing";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";
import type { Product } from "@/types/database";

function isMissingTableError(msg: string | undefined): boolean {
  const m = String(msg ?? "").toLowerCase();
  return m.includes("does not exist") || m.includes("schema cache");
}

function normalizePackingTypes(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return Array.from(
    new Set(
      raw
        .map((item) => String(item ?? "").trim())
        .filter((s) => s.length > 0)
    )
  );
}

export async function GET(request: NextRequest) {
  const auth = await requireAdminSession(request, {
    requireHierarchyEditor: true,
  });
  if (!auth.ok) return auth.response;

  try {
    const supabase = getSupabaseAdminClient();
    const { data, error } = await supabase
      .from("products")
      .select("*")
      .eq("company_id", auth.session.company_id)
      .order("crop_name", { ascending: true })
      .order("name", { ascending: true });

    if (error) {
      if (isMissingTableError(error.message)) {
        return NextResponse.json({
          products: [],
          tablesAvailable: false,
          message:
            "Run supabase/products_catalog.sql in Supabase SQL Editor to enable the Product Catalog.",
        });
      }
      return NextResponse.json(
        { error: `Failed to load products: ${error.message}` },
        { status: 500 }
      );
    }

    const products: Product[] = ((data ?? []) as Product[]).map((p) => ({
      ...p,
      packing_types: normalizePackingTypes(p.packing_types),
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

export async function POST(request: NextRequest) {
  const auth = await requireAdminSession(request, {
    requireHierarchyEditor: true,
  });
  if (!auth.ok) return auth.response;

  return withServerSpan(
    {
      company_id: auth.session.company_id,
      route: "/api/admin/products",
      operation: "product.create",
      db_table: "products",
    },
    async (span) => {
  try {
    const body = (await request.json().catch(() => null)) as {
      name?: unknown;
      product_code?: unknown;
      crop_name?: unknown;
      packing_types?: unknown;
      is_active?: unknown;
    } | null;

    const name = typeof body?.name === "string" ? body.name.trim() : "";
    const cropName =
      typeof body?.crop_name === "string" ? body.crop_name.trim() : "";
    const packingTypes = normalizePackingTypes(body?.packing_types);

    if (name.length < 2) {
      return NextResponse.json(
        { error: "Product name is required (at least 2 characters)." },
        { status: 400 }
      );
    }
    if (cropName.length < 2) {
      return NextResponse.json(
        { error: "Crop name is required (e.g., Corn, Wheat, Soybean)." },
        { status: 400 }
      );
    }
    if (packingTypes.length === 0) {
      return NextResponse.json(
        { error: "Add at least one packing type (e.g., 4 kg Bag)." },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdminClient();
    const { data, error } = await supabase
      .from("products")
      .insert({
        company_id: auth.session.company_id,
        name,
        product_code:
          typeof body?.product_code === "string" && body.product_code.trim()
            ? body.product_code.trim()
            : null,
        crop_name: cropName,
        packing_types: packingTypes,
        is_active: body?.is_active !== false,
      })
      .select("*")
      .single();

    if (error || !data) {
      return NextResponse.json(
        {
          error: isMissingTableError(error?.message)
            ? "Run supabase/products_catalog.sql in Supabase SQL Editor first."
            : `Failed to create product: ${error?.message || "Unknown"}`,
        },
        { status: isMissingTableError(error?.message) ? 400 : 500 }
      );
    }

    await cacheDel(cacheKeyProducts(auth.session.company_id));
    span.setStatusCode(201);

    return NextResponse.json(
      {
        product: {
          ...(data as Product),
          packing_types: normalizePackingTypes((data as Product).packing_types),
        },
      },
      { status: 201 }
    );
  } catch (err) {
    span.setStatusCode(500);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Unexpected error creating product.",
      },
      { status: 500 }
    );
  }
    }
  );
}
