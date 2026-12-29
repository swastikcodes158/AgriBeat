import { NextResponse, type NextRequest } from "next/server";
import { cacheDel, cacheKeyProducts } from "@/lib/serverCache";
import { requireAdminSession } from "@/lib/serverAuth";
import { withServerSpan } from "@/lib/serverTracing";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";
import type { Product } from "@/types/database";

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

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminSession(request, {
    requireHierarchyEditor: true,
  });
  if (!auth.ok) return auth.response;

  return withServerSpan(
    {
      company_id: auth.session.company_id,
      route: "/api/admin/products/[id]",
      operation: "product.update",
      db_table: "products",
    },
    async (span) => {
  try {
    const { id: productId } = await context.params;
    const body = (await request.json().catch(() => null)) as {
      name?: unknown;
      product_code?: unknown;
      crop_name?: unknown;
      packing_types?: unknown;
      is_active?: unknown;
    } | null;

    if (!productId) {
      return NextResponse.json(
        { error: "Product id is required." },
        { status: 400 }
      );
    }

    const updates: Partial<Product> = {};
    if (typeof body?.name === "string") {
      const clean = body.name.trim();
      if (clean.length < 2) {
        return NextResponse.json(
          { error: "Product name must be at least 2 characters." },
          { status: 400 }
        );
      }
      updates.name = clean;
    }
    if (body?.product_code !== undefined) {
      updates.product_code =
        typeof body.product_code === "string" && body.product_code.trim()
          ? body.product_code.trim()
          : null;
    }
    if (typeof body?.crop_name === "string") {
      const cleanCrop = body.crop_name.trim();
      if (cleanCrop.length < 2) {
        return NextResponse.json(
          { error: "Crop name must be at least 2 characters." },
          { status: 400 }
        );
      }
      updates.crop_name = cleanCrop;
    }
    if (body?.packing_types !== undefined) {
      const list = normalizePackingTypes(body.packing_types);
      if (list.length === 0) {
        return NextResponse.json(
          { error: "Add at least one packing type." },
          { status: 400 }
        );
      }
      updates.packing_types = list;
    }
    if (typeof body?.is_active === "boolean") {
      updates.is_active = body.is_active;
    }

    const supabase = getSupabaseAdminClient();
    const { data, error } = await supabase
      .from("products")
      .update(updates)
      .eq("id", productId)
      .eq("company_id", auth.session.company_id)
      .select("*")
      .single();

    if (error || !data) {
      return NextResponse.json(
        { error: `Failed to update product: ${error?.message || "Not found"}` },
        { status: 500 }
      );
    }

    await cacheDel(cacheKeyProducts(auth.session.company_id));
    span.setStatusCode(200);

    return NextResponse.json({
      product: {
        ...(data as Product),
        packing_types: normalizePackingTypes((data as Product).packing_types),
      },
    });
  } catch (err) {
    span.setStatusCode(500);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Unexpected error updating product.",
      },
      { status: 500 }
    );
  }
    }
  );
}
