import { NextResponse, type NextRequest } from "next/server";
import { writeAuditLog } from "@/lib/auditLog";
import { cacheDel, cacheKeyProducts } from "@/lib/serverCache";
import { requireAdminSession } from "@/lib/serverAuth";
import { withServerSpan } from "@/lib/serverTracing";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";
import { normalizePackingSizes } from "@/lib/weightUtils";
import type { PackingSizeOption, Product } from "@/types/database";

function isMissingTableError(msg: string | undefined): boolean {
  const m = String(msg ?? "").toLowerCase();
  return m.includes("does not exist") || m.includes("schema cache");
}

function parsePricePerKg(
  raw: unknown
): { ok: true; value: number } | { ok: false; error: string } {
  if (raw === undefined || raw === null || raw === "") {
    return { ok: true, value: 0 };
  }
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) {
    return {
      ok: false,
      error: "Price per KG must be a valid non-negative number (>= 0).",
    };
  }
  return { ok: true, value: Math.round(num * 100) / 100 };
}

function normalizeProduct(p: Product): Product {
  const packingSizes: PackingSizeOption[] = normalizePackingSizes(
    p.packing_sizes,
    p.packing_types
  );
  const packingTypes = packingSizes.map((ps) => ps.label);
  return {
    ...p,
    price_per_kg: Math.max(
      0,
      Math.round((Number(p.price_per_kg ?? 0) || 0) * 100) / 100
    ),
    pack_weight_kg: packingSizes[0]?.size_kg ?? p.pack_weight_kg ?? null,
    packing_sizes: packingSizes,
    packing_types: packingTypes,
  };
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

    const products: Product[] = ((data ?? []) as Product[]).map(normalizeProduct);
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
          price_per_kg?: unknown;
          packing_sizes?: unknown;
          packing_types?: unknown;
          is_active?: unknown;
        } | null;

        const name = typeof body?.name === "string" ? body.name.trim() : "";
        const cropName =
          typeof body?.crop_name === "string" ? body.crop_name.trim() : "";
        const packingSizes = normalizePackingSizes(
          body?.packing_sizes,
          body?.packing_types
        );
        const packingTypes = packingSizes.map((ps) => ps.label);
        const priceRes = parsePricePerKg(body?.price_per_kg);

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
        if (packingSizes.length === 0) {
          return NextResponse.json(
            { error: "Add at least one packing size (> 0 kg)." },
            { status: 400 }
          );
        }
        if (!priceRes.ok) {
          return NextResponse.json({ error: priceRes.error }, { status: 400 });
        }

        const supabase = getSupabaseAdminClient();
        const baseInsert = {
          company_id: auth.session.company_id,
          name,
          product_code:
            typeof body?.product_code === "string" && body.product_code.trim()
              ? body.product_code.trim()
              : null,
          crop_name: cropName,
          price_per_kg: priceRes.value,
          packing_types: packingTypes,
          is_active: body?.is_active !== false,
        };

        let { data, error } = await supabase
          .from("products")
          .insert({
            ...baseInsert,
            packing_sizes: packingSizes,
            pack_weight_kg: packingSizes[0]?.size_kg ?? null,
          })
          .select("*")
          .single();

        // Fallback if packing_sizes / pack_weight_kg columns aren't migrated yet
        if (
          error &&
          (error.code === "42703" || error.code === "PGRST204") &&
          /packing_sizes|pack_weight_kg/i.test(String(error.message ?? ""))
        ) {
          const retry = await supabase
            .from("products")
            .insert(baseInsert)
            .select("*")
            .single();
          data = retry.data;
          error = retry.error;
        }

        if (error || !data) {
          return NextResponse.json(
            {
              error: isMissingTableError(error?.message)
                ? "Run supabase/products_catalog.sql in Supabase SQL Editor first."
                : error?.code === "42703"
                  ? `Database column missing (${error.message}). Run supabase/products_price_per_kg.sql and supabase/products_packing_sizes_kg.sql in Supabase SQL Editor.`
                  : `Failed to create product: ${error?.message || "Unknown"}`,
            },
            { status: isMissingTableError(error?.message) || error?.code === "42703" ? 400 : 500 }
          );
        }

        const created = normalizeProduct({
          ...(data as Product),
          packing_sizes: packingSizes,
        });
        await cacheDel(cacheKeyProducts(auth.session.company_id));
        await writeAuditLog({
          companyId: auth.session.company_id,
          actorEmployeeId: auth.session.id,
          action: "product.created",
          entityType: "product",
          entityId: created.id,
          afterJson: {
            name: created.name,
            product_code: created.product_code,
            crop_name: created.crop_name,
            price_per_kg: created.price_per_kg,
            packing_sizes: packingSizes,
            is_active: created.is_active,
          },
          request,
        });
        span.setStatusCode(201);

        return NextResponse.json({ product: created }, { status: 201 });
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
