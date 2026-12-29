import { NextResponse, type NextRequest } from "next/server";
import { writeAuditLog } from "@/lib/auditLog";
import { cacheDel, cacheKeyVillages } from "@/lib/serverCache";
import {
  requireVerifiedSession,
  resolveServerHierarchyPermissions,
} from "@/lib/serverAuth";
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

function isMissingColumnError(
  err: { code?: string; message?: string } | null,
  col: string
): boolean {
  if (!err) return false;
  const code = String(err.code ?? "").toUpperCase();
  const msg = String(err.message ?? "").toLowerCase();
  return (
    (code === "42703" || code === "PGRST204") && msg.includes(col.toLowerCase())
  );
}

/**
 * PATCH /api/villages/[id]
 * Updates village details, potentials, custom_potentials, and GPS coordinates.
 * Enforces `company_id = session.company_id`, validates coordinates, and logs to `audit_logs`.
 */
export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireVerifiedSession(request);
  if (!auth.ok) return auth.response;

  try {
    const { id: villageId } = await context.params;
    if (!villageId) {
      return NextResponse.json({ error: "Village id is required." }, { status: 400 });
    }

    const companyId = auth.session.company_id;
    const empId = auth.session.id;
    const supabase = getSupabaseAdminClient();

    const { data: beforeRow, error: findErr } = await supabase
      .from("villages_beat")
      .select("*")
      .eq("id", villageId)
      .eq("company_id", companyId)
      .single();

    if (findErr || !beforeRow) {
      return NextResponse.json(
        { error: "Village not found in your company." },
        { status: 404 }
      );
    }

    const existing = beforeRow as VillageBeat;
    const perms = await resolveServerHierarchyPermissions(auth.session);
    const isOwner = existing.assigned_emp_id === empId;
    if (!perms.canEditHierarchy && !perms.isCompanyRootAdmin && !isOwner) {
      return NextResponse.json(
        { error: "Forbidden: You can only edit villages assigned to you." },
        { status: 403 }
      );
    }

    const body = (await request.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;

    const district =
      body?.district !== undefined
        ? String(body.district ?? "").trim()
        : existing.district;
    const tehsil =
      body?.tehsil !== undefined
        ? String(body.tehsil ?? "").trim()
        : String(existing.tehsil ?? existing.taluka ?? "").trim();
    const villageName =
      body?.village_name !== undefined
        ? String(body.village_name ?? "").trim()
        : existing.village_name;

    if (district.length < 2 || villageName.length < 2) {
      return NextResponse.json(
        { error: "district and village_name are required." },
        { status: 400 }
      );
    }

    const latCheck = parseCoordinate(
      body?.lat !== undefined ? body.lat : body?.latitude,
      -90,
      90,
      "Latitude"
    );
    if (!latCheck.ok) {
      return NextResponse.json({ error: latCheck.error }, { status: 400 });
    }
    const lngCheck = parseCoordinate(
      body?.lng !== undefined ? body.lng : body?.longitude,
      -180,
      180,
      "Longitude"
    );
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

    const customPotentials =
      body?.custom_potentials !== undefined
        ? normalizeCustomPotentials(body.custom_potentials)
        : normalizeCustomPotentials(existing.custom_potentials);

    const updatePayload: Partial<VillageBeat> = {
      district,
      taluka: tehsil || existing.taluka || "",
      tehsil: tehsil || null,
      village_name: villageName,
      lat: body?.lat !== undefined || body?.latitude !== undefined ? latCheck.value : existing.lat,
      lng: body?.lng !== undefined || body?.longitude !== undefined ? lngCheck.value : existing.lng,
      center_lat:
        body?.lat !== undefined || body?.latitude !== undefined
          ? latCheck.value
          : existing.center_lat ?? existing.lat,
      center_lng:
        body?.lng !== undefined || body?.longitude !== undefined
          ? lngCheck.value
          : existing.center_lng ?? existing.lng,
      corn_potential_kg: cornCheck.value,
      bajra_potential_kg: bajraCheck.value,
      others_potential_kg: othersCheck.value,
      custom_potentials: customPotentials,
    };

    const optionalCols: Array<keyof VillageBeat> = [
      "tehsil",
      "center_lat",
      "center_lng",
      "corn_potential_kg",
      "bajra_potential_kg",
      "others_potential_kg",
      "custom_potentials",
    ];

    let updated: VillageBeat | null = null;
    let updateErr: { code?: string; message?: string } | null = null;

    for (let attempt = 0; attempt <= optionalCols.length; attempt++) {
      const res = await supabase
        .from("villages_beat")
        .update(updatePayload)
        .eq("id", villageId)
        .eq("company_id", companyId)
        .select("*")
        .single();
      updated = res.data as VillageBeat | null;
      updateErr = res.error;
      if (!updateErr) break;

      const missingCol = optionalCols.find(
        (col) => col in updatePayload && isMissingColumnError(updateErr, col)
      );
      if (!missingCol) break;
      delete updatePayload[missingCol];
    }

    if (updateErr || !updated) {
      return NextResponse.json(
        { error: `Failed to update village: ${updateErr?.message || "Unknown error"}` },
        { status: updateErr?.code === "42501" ? 403 : 500 }
      );
    }

    await cacheDel(cacheKeyVillages(companyId));
    await writeAuditLog({
      companyId,
      actorEmployeeId: empId,
      action: "village.updated",
      entityType: "village",
      entityId: villageId,
      beforeJson: {
        district: existing.district,
        tehsil: existing.tehsil ?? existing.taluka,
        village_name: existing.village_name,
        lat: existing.lat,
        lng: existing.lng,
        corn_potential_kg: existing.corn_potential_kg ?? null,
        bajra_potential_kg: existing.bajra_potential_kg ?? null,
        others_potential_kg: existing.others_potential_kg ?? null,
        custom_potentials: existing.custom_potentials ?? [],
      },
      afterJson: {
        district: updated.district,
        tehsil: updated.tehsil ?? updated.taluka,
        village_name: updated.village_name,
        lat: updated.lat,
        lng: updated.lng,
        corn_potential_kg: updated.corn_potential_kg ?? cornCheck.value,
        bajra_potential_kg: updated.bajra_potential_kg ?? bajraCheck.value,
        others_potential_kg: updated.others_potential_kg ?? othersCheck.value,
        custom_potentials: updated.custom_potentials ?? customPotentials,
      },
      request,
    });

    return NextResponse.json({ village: updated });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to update village.",
      },
      { status: 500 }
    );
  }
}
