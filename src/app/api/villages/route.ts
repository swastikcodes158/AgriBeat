import { NextResponse, type NextRequest } from "next/server";
import { writeAuditLog } from "@/lib/auditLog";
import { cacheDel, cacheKeyVillages } from "@/lib/serverCache";
import { requireVerifiedSession } from "@/lib/serverAuth";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";
import { normalizeCustomPotentials } from "@/lib/villagePotentials";
import type { VillageBeat } from "@/types/database";

function parseCoordinate(
  val: unknown,
  min: number,
  max: number,
  label: string
): { ok: true; value: number | null } | { ok: false; error: string } {
  if (val === undefined || val === null || val === "") {
    return { ok: true, value: null };
  }
  const num = Number(val);
  if (!Number.isFinite(num) || num < min || num > max) {
    return { ok: false, error: `${label} must be between ${min} and ${max}.` };
  }
  return { ok: true, value: Number(num.toFixed(6)) };
}

function parseNonNegativeKg(
  val: unknown,
  label: string
): { ok: true; value: number } | { ok: false; error: string } {
  if (val === undefined || val === null || val === "") {
    return { ok: true, value: 0 };
  }
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) {
    return { ok: false, error: `${label} must be a non-negative number.` };
  }
  return { ok: true, value: Math.round(num * 100) / 100 };
}

function isMissingColumnError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  const code = String(err.code ?? "").toUpperCase();
  return code === "42703" || code === "PGRST204";
}

/**
 * POST /api/villages
 * Creates a village in `public.villages_beat` scoped strictly to `session.company_id`.
 */
export async function POST(request: NextRequest) {
  const auth = await requireVerifiedSession(request);
  if (!auth.ok) return auth.response;

  try {
    const body = (await request.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;

    const district = String(body?.district ?? "").trim();
    const tehsil = String(body?.tehsil ?? "").trim();
    const villageName = String(body?.village_name ?? "").trim();
    const scope =
      body?.scope === "retailer" ? "retailer" : "farmer";

    if (district.length < 2 || tehsil.length < 2 || villageName.length < 2) {
      return NextResponse.json(
        { error: "district, tehsil, and village_name are required." },
        { status: 400 }
      );
    }

    const latCheck = parseCoordinate(body?.lat ?? body?.latitude, -90, 90, "Latitude");
    if (!latCheck.ok) {
      return NextResponse.json({ error: latCheck.error }, { status: 400 });
    }
    const lngCheck = parseCoordinate(body?.lng ?? body?.longitude, -180, 180, "Longitude");
    if (!lngCheck.ok) {
      return NextResponse.json({ error: lngCheck.error }, { status: 400 });
    }

    const cornCheck = parseNonNegativeKg(body?.corn_potential_kg, "Corn potential");
    if (!cornCheck.ok) {
      return NextResponse.json({ error: cornCheck.error }, { status: 400 });
    }
    const bajraCheck = parseNonNegativeKg(body?.bajra_potential_kg, "Bajra potential");
    if (!bajraCheck.ok) {
      return NextResponse.json({ error: bajraCheck.error }, { status: 400 });
    }
    const othersCheck = parseNonNegativeKg(body?.others_potential_kg, "Others potential");
    if (!othersCheck.ok) {
      return NextResponse.json({ error: othersCheck.error }, { status: 400 });
    }

    const customPotentials = normalizeCustomPotentials(body?.custom_potentials);
    const companyId = auth.session.company_id;
    const empId = auth.session.id;

    const supabase = getSupabaseAdminClient();
    const baseInsert = {
      company_id: companyId,
      region_name: String(auth.employee.region_name || "DEFAULT").trim(),
      district,
      taluka: tehsil,
      tehsil,
      village_name: villageName,
      lat: latCheck.value,
      lng: lngCheck.value,
      center_lat: latCheck.value,
      center_lng: lngCheck.value,
      scope,
      assigned_emp_id: empId,
    };

    const fullInsert = {
      ...baseInsert,
      corn_potential_kg: cornCheck.value,
      bajra_potential_kg: bajraCheck.value,
      others_potential_kg: othersCheck.value,
      custom_potentials: customPotentials,
    };

    let res = await supabase
      .from("villages_beat")
      .insert(fullInsert)
      .select("*")
      .single();

    if (res.error && isMissingColumnError(res.error)) {
      res = await supabase
        .from("villages_beat")
        .insert({
          company_id: companyId,
          region_name: baseInsert.region_name,
          district,
          taluka: tehsil,
          village_name: villageName,
          lat: latCheck.value,
          lng: lngCheck.value,
          assigned_emp_id: empId,
        })
        .select("*")
        .single();
    }

    if (res.error || !res.data) {
      return NextResponse.json(
        { error: `Failed to create village: ${res.error?.message || "Unknown error"}` },
        { status: res.error?.code === "42501" ? 403 : 500 }
      );
    }

    const created = res.data as VillageBeat;
    await cacheDel(cacheKeyVillages(companyId));
    await writeAuditLog({
      companyId,
      actorEmployeeId: empId,
      action: "village.created",
      entityType: "village",
      entityId: created.id,
      afterJson: {
        district,
        tehsil,
        village_name: villageName,
        corn_potential_kg: cornCheck.value,
        bajra_potential_kg: bajraCheck.value,
        others_potential_kg: othersCheck.value,
        custom_potentials: customPotentials,
        lat: latCheck.value,
        lng: lngCheck.value,
        scope,
      },
      request,
    });

    return NextResponse.json({ village: created }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to create village.",
      },
      { status: 500 }
    );
  }
}
