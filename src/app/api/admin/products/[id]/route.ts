import { NextResponse, type NextRequest } from "next/server";
import { writeAuditLog } from "@/lib/auditLog";
import { cacheDel, cacheKeyProducts } from "@/lib/serverCache";
import { requireAdminSession } from "@/lib/serverAuth";
import { withServerSpan } from "@/lib/serverTracing";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";
import { normalizePackingSizes } from "@/lib/weightUtils";
import type { PackingSizeOption, Product } from "@/types/database";

function normalizePrice(raw: unknown): number {
  return Math.max(0, Math.round((Number(raw ?? 0) || 0) * 100) / 100);
}

function normalizeProduct(p: Product): Product {
  const packingSizes: PackingSizeOption[] = normalizePackingSizes(
    p.packing_sizes,
    p.packing_types
  );
  return {
    ...p,
    price_per_kg: normalizePrice(p.price_per_kg),
    pack_weight_kg: packingSizes[0]?.size_kg ?? p.pack_weight_kg ?? null,
    packing_sizes: packingSizes,
    packing_types: packingSizes.map((ps) => ps.label),
  };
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
          price_per_kg?: unknown;
          packing_sizes?: unknown;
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
        if (body?.price_per_kg !== undefined) {
          if (body.price_per_kg === null || body.price_per_kg === "") {
            updates.price_per_kg = 0;
          } else {
            const num = Number(body.price_per_kg);
            if (!Number.isFinite(num) || num < 0) {
              return NextResponse.json(
                { error: "Price per KG must be a valid non-negative number (>= 0)." },
                { status: 400 }
              );
            }
            updates.price_per_kg = Math.round(num * 100) / 100;
          }
        }
        if (body?.packing_sizes !== undefined || body?.packing_types !== undefined) {
          const sizes = normalizePackingSizes(
            body?.packing_sizes,
            body?.packing_types
          );
          if (sizes.length === 0) {
            return NextResponse.json(
              { error: "Add at least one valid packing size (> 0 kg)." },
              { status: 400 }
            );
          }
          updates.packing_sizes = sizes;
          updates.packing_types = sizes.map((ps) => ps.label);
          updates.pack_weight_kg = sizes[0]?.size_kg ?? null;
        }
        if (typeof body?.is_active === "boolean") {
          updates.is_active = body.is_active;
        }

        const supabase = getSupabaseAdminClient();
        const { data: existingRow } = await supabase
          .from("products")
          .select("*")
          .eq("id", productId)
          .eq("company_id", auth.session.company_id)
          .maybeSingle();

        const before = (existingRow ?? null) as Product | null;

        let { data, error } = await supabase
          .from("products")
          .update(updates)
          .eq("id", productId)
          .eq("company_id", auth.session.company_id)
          .select("*")
          .single();

        // Fallback if optional packing_sizes / pack_weight_kg columns aren't migrated yet
        if (
          error &&
          (error.code === "42703" || error.code === "PGRST204") &&
          /packing_sizes|pack_weight_kg/i.test(String(error.message ?? ""))
        ) {
          const fallbackUpdates: Partial<Product> = { ...updates };
          delete fallbackUpdates.packing_sizes;
          delete fallbackUpdates.pack_weight_kg;
          const retry = await supabase
            .from("products")
            .update(fallbackUpdates)
            .eq("id", productId)
            .eq("company_id", auth.session.company_id)
            .select("*")
            .single();
          data = retry.data;
          error = retry.error;
        }

        if (error || !data) {
          return NextResponse.json(
            {
              error:
                error?.code === "42703"
                  ? `Database column missing (${error.message}). Run supabase/products_price_per_kg.sql and supabase/products_packing_sizes_kg.sql in Supabase SQL Editor.`
                  : `Failed to update product: ${error?.message || "Not found"}`,
            },
            { status: error?.code === "42703" ? 400 : 500 }
          );
        }

        const updated = normalizeProduct({
          ...(data as Product),
          packing_sizes: updates.packing_sizes ?? (data as Product).packing_sizes,
        });

        await cacheDel(cacheKeyProducts(auth.session.company_id));

        const oldPrice = before ? normalizePrice(before.price_per_kg) : null;
        const newPrice = normalizePrice(updated.price_per_kg);
        const priceChanged = oldPrice !== null && oldPrice !== newPrice;

        await writeAuditLog({
          companyId: auth.session.company_id,
          actorEmployeeId: auth.session.id,
          action: priceChanged ? "product.price_updated" : "product.updated",
          entityType: "product",
          entityId: updated.id,
          beforeJson: before
            ? {
                name: before.name,
                crop_name: before.crop_name,
                price_per_kg: oldPrice,
                packing_sizes: before.packing_sizes ?? null,
                is_active: before.is_active,
              }
            : undefined,
          afterJson: {
            name: updated.name,
            crop_name: updated.crop_name,
            price_per_kg: newPrice,
            packing_sizes: updated.packing_sizes ?? null,
            is_active: updated.is_active,
          },
          request,
        });

        span.setStatusCode(200);
        return NextResponse.json({ product: updated });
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
