import { NextResponse, type NextRequest } from "next/server";
import { generateIdempotencyKey } from "@/lib/idempotency";
import {
  requireVerifiedSession,
  resolveAuthenticatedEmployeeId,
} from "@/lib/serverAuth";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";
import type { Employee, TravelLog } from "@/types/database";

const HIGH_DELTA_WARNING_KM = 350;

/**
 * POST /api/travel-logs/[id]/checkout (Day End / Log Out)
 * Closes the open travel log, validates `end_odometer >= start_odometer`,
 * warns on unusually high distance deltas, and updates employee odometer rollups
 * idempotently (retries can NEVER double-count `distance_km`).
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireVerifiedSession(request);
  if (!auth.ok) return auth.response;

  try {
    const { id: logId } = await context.params;
    const body = (await request.json().catch(() => null)) as {
      end_odometer?: unknown;
      end_photo_url?: unknown;
      end_lat?: unknown;
      end_lng?: unknown;
      idempotency_key?: unknown;
    } | null;

    const endOdo = Number(body?.end_odometer);
    if (!Number.isFinite(endOdo) || endOdo < 0) {
      return NextResponse.json(
        { error: "end_odometer must be a number >= 0." },
        { status: 400 }
      );
    }

    const companyId = auth.session.company_id;
    const empId = await resolveAuthenticatedEmployeeId(
      auth.session,
      auth.employee
    );
    if (!empId) {
      return NextResponse.json(
        {
          error:
            "Unauthorized: Could not resolve a valid employee_id for this session.",
        },
        { status: 401 }
      );
    }
    const endKey =
      typeof body?.idempotency_key === "string" &&
      body.idempotency_key.trim().length >= 8
        ? body.idempotency_key.trim()
        : generateIdempotencyKey();

    const supabase = getSupabaseAdminClient();
    const { data: existingRow, error: findErr } = await supabase
      .from("travel_logs")
      .select("*")
      .eq("id", logId)
      .eq("company_id", companyId)
      .eq("emp_id", empId)
      .single();

    if (findErr || !existingRow) {
      return NextResponse.json(
        { error: "Travel log not found for this account." },
        { status: 404 }
      );
    }

    const currentLog = existingRow as TravelLog;

    // Idempotent replay check: if already closed/completed, return without double-counting
    if (
      currentLog.status === "closed" ||
      currentLog.status === "completed" ||
      currentLog.checkout_applied
    ) {
      return NextResponse.json({
        log: currentLog,
        deduplicated: true,
        highDistanceWarning:
          Number(currentLog.distance_km ?? 0) > HIGH_DELTA_WARNING_KM,
      });
    }

    const startOdo = Number(currentLog.start_odometer ?? 0);
    if (endOdo < startOdo) {
      return NextResponse.json(
        {
          error: `End odometer (${endOdo}) cannot be less than start odometer (${startOdo}).`,
        },
        { status: 400 }
      );
    }

    const computedDistanceKm = Math.round((endOdo - startOdo) * 10) / 10;
    const nowIso = new Date().toISOString();

    const endLat =
      body?.end_lat !== undefined && body?.end_lat !== null && Number.isFinite(Number(body.end_lat))
        ? Number(body.end_lat)
        : null;
    const endLng =
      body?.end_lng !== undefined && body?.end_lng !== null && Number.isFinite(Number(body.end_lng))
        ? Number(body.end_lng)
        : null;

    // Never include `distance_km` in `.update()` — Postgres computes it as a generated column.
    const updatePayload: Partial<TravelLog> = {
      end_odometer: Math.round(endOdo * 10) / 10,
      end_photo_url:
        typeof body?.end_photo_url === "string" && body.end_photo_url.trim()
          ? body.end_photo_url.trim()
          : null,
      end_lat: endLat,
      end_lng: endLng,
      check_out_at: nowIso,
      ended_at: nowIso,
      end_idempotency_key: endKey,
      status: "completed",
      checkout_applied: true,
    };

    const optionalCols: Array<"end_lat" | "end_lng" | "check_out_at"> = [
      "end_lat",
      "end_lng",
      "check_out_at",
    ];
    let closedRow: TravelLog | null = null;
    let closeErr: { code?: string; message?: string } | null = null;

    for (let attempt = 0; attempt <= optionalCols.length + 1; attempt++) {
      const res = await supabase
        .from("travel_logs")
        .update(updatePayload)
        .eq("id", logId)
        .eq("company_id", companyId)
        .eq("emp_id", empId)
        .eq("checkout_applied", false)
        .select("*")
        .single();
      closedRow = res.data as TravelLog | null;
      closeErr = res.error;
      if (!closeErr) break;

      const code = String(closeErr.code ?? "").toUpperCase();
      const msg = String(closeErr.message ?? "").toLowerCase();

      if (code === "23514" && msg.includes("status") && updatePayload.status === "completed") {
        updatePayload.status = "closed";
        continue;
      }

      const missingCol = optionalCols.find(
        (col) =>
          col in updatePayload &&
          (code === "42703" || code === "PGRST204") &&
          msg.includes(col.toLowerCase())
      );
      if (!missingCol) break;
      delete updatePayload[missingCol];
    }

    if (closeErr || !closedRow) {
      return NextResponse.json(
        { error: `Failed to close travel log: ${closeErr?.message || "Conflict"}` },
        { status: 409 }
      );
    }

    const returnedDistanceRaw = Number(closedRow.distance_km);
    const finalDistanceKm =
      closedRow.distance_km !== null &&
      closedRow.distance_km !== undefined &&
      Number.isFinite(returnedDistanceRaw)
        ? Math.round(returnedDistanceRaw * 10) / 10
        : computedDistanceKm;

    // Update employee rollup fields once (guaranteed idempotent by checkout_applied guard)
    const { data: empRow } = await supabase
      .from("employees")
      .select("total_logged_km")
      .eq("id", empId)
      .eq("company_id", companyId)
      .maybeSingle();

    const prevTotal = Number((empRow as Partial<Employee> | null)?.total_logged_km ?? 0);
    await supabase
      .from("employees")
      .update({
        last_odometer_reading: Math.round(endOdo * 10) / 10,
        last_odometer_at: nowIso,
        total_logged_km: Math.round((prevTotal + finalDistanceKm) * 10) / 10,
      })
      .eq("id", empId)
      .eq("company_id", companyId);

    return NextResponse.json({
      log: {
        ...closedRow,
        distance_km: finalDistanceKm,
      },
      deduplicated: false,
      highDistanceWarning: finalDistanceKm > HIGH_DELTA_WARNING_KM,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Unexpected error closing travel log.",
      },
      { status: 500 }
    );
  }
}
