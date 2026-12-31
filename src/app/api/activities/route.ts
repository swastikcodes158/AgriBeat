import { NextResponse, type NextRequest } from "next/server";
import { getDownlineEmployeeIds } from "@/lib/adminAnalytics";
import { normalizeGpsStatus, verifyGpsOnServer } from "@/lib/gpsVerify";
import { generateIdempotencyKey } from "@/lib/idempotency";
import { requireVerifiedSession } from "@/lib/serverAuth";
import { startRequestLogger } from "@/lib/serverLogger";
import { withServerSpan } from "@/lib/serverTracing";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";
import type { Activity, Company, Employee, Json } from "@/types/database";

/**
 * GET /api/activities
 * Returns activities strictly scoped to the verified user's company & recursive downline.
 */
export async function GET(request: NextRequest) {
  const auth = await requireVerifiedSession(request);
  if (!auth.ok) return auth.response;

  const logger = startRequestLogger("/api/activities", auth.session.company_id);
  try {
    const supabase = getSupabaseAdminClient();
    const companyId = auth.session.company_id;

    const { data: emps } = await supabase
      .from("employees")
      .select("id, manager_id")
      .eq("company_id", companyId);
    const downline = getDownlineEmployeeIds(
      auth.session.id,
      (emps ?? []) as Employee[]
    );
    const allowedEmpIds = Array.from(downline);

    const { data, error } = await supabase
      .from("activities")
      .select("*")
      .eq("company_id", companyId)
      .in("emp_id", allowedEmpIds)
      .order("activity_date", { ascending: false })
      .limit(200);

    if (error) {
      logger.error(error.message, error.code ?? "ACTIVITIES_READ_ERR");
      return NextResponse.json(
        { error: `Failed to load activities: ${error.message}` },
        { status: error.code === "42501" ? 403 : 500 }
      );
    }

    return NextResponse.json({ activities: (data ?? []) as Activity[] });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to load activities.";
    logger.error(msg, "ACTIVITIES_GET_EXC");
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

/**
 * POST /api/activities
 * Tenant-safe, idempotent activity submission with server-side Haversine GPS
 * verification (`verified` | `out_of_range` | `low_accuracy` | `unverified`)
 * and photo proof attachment paths. NEVER trusts `company_id` from request body.
 */
export async function POST(request: NextRequest) {
  const auth = await requireVerifiedSession(request);
  if (!auth.ok) return auth.response;

  const companyId = auth.session.company_id;
  const empId = auth.session.id;
  const logger = startRequestLogger("/api/activities", companyId);

  return withServerSpan(
    {
      company_id: companyId,
      route: "/api/activities",
      operation: "activity.create",
      request_id: logger.requestId,
      db_table: "activities",
    },
    async (span) => {
      try {
        const body = (await request.json().catch(() => null)) as {
          idempotency_key?: unknown;
          village_id?: unknown;
          activity_type?: unknown;
          sub_type?: unknown;
          hybrid_name?: unknown;
          farmer_id?: unknown;
          retailer_id?: unknown;
          subject_mobile?: unknown;
          custom_responses_json?: unknown;
          gps_lat?: unknown;
          gps_lng?: unknown;
          gps_accuracy_meters?: unknown;
          photo_urls?: unknown;
          activity_date?: unknown;
          point_awarded?: unknown;
          next_year_planned_packets?: unknown;
        } | null;

        const activityType =
          typeof body?.activity_type === "string" ? body.activity_type.trim() : "";
        if (!activityType) {
          span.setStatusCode(400);
          return NextResponse.json(
            { error: "activity_type is required." },
            { status: 400 }
          );
        }

        const idempotencyKey =
          typeof body?.idempotency_key === "string" &&
          body.idempotency_key.trim().length >= 8
            ? body.idempotency_key.trim()
            : generateIdempotencyKey();

        const supabase = getSupabaseAdminClient();

        // 1. Idempotency dedupe check scoped strictly by (company_id, idempotency_key)
        const existingCheck = await supabase
          .from("activities")
          .select("*")
          .eq("company_id", companyId)
          .eq("idempotency_key", idempotencyKey)
          .maybeSingle();

        if (!existingCheck.error && existingCheck.data) {
          span.setStatusCode(200);
          logger.info("Deduplicated retried activity", { idempotency_key: idempotencyKey });
          return NextResponse.json({
            activity: existingCheck.data as Activity,
            deduplicated: true,
          });
        }

        // 2. Fetch company GPS policy & target village coordinates
        const villageId =
          typeof body?.village_id === "string" && body.village_id.trim()
            ? body.village_id.trim()
            : null;

        const [{ data: companyRow }, villageRowRes] = await Promise.all([
          supabase
            .from("companies")
            .select("*")
            .eq("id", companyId)
            .maybeSingle(),
          villageId
            ? supabase
                .from("villages_beat")
                .select("lat, lng")
                .eq("id", villageId)
                .eq("company_id", companyId)
                .maybeSingle()
            : Promise.resolve({ data: null }),
        ]);

        const companyCfg = (companyRow ?? null) as Company | null;
        const villageCoords = (villageRowRes?.data ?? null) as {
          lat?: number | null;
          lng?: number | null;
        } | null;

        // 3. Server-side Haversine GPS verification
        const gps = verifyGpsOnServer({
          lat: body?.gps_lat,
          lng: body?.gps_lng,
          accuracyMeters: body?.gps_accuracy_meters,
          villageLat: villageCoords?.lat,
          villageLng: villageCoords?.lng,
          maxRadiusMeters: companyCfg?.gps_max_radius_meters,
          maxAccuracyMeters: companyCfg?.gps_max_accuracy_meters,
        });

        const photoUrls = Array.isArray(body?.photo_urls)
          ? body.photo_urls
              .filter((p): p is string => typeof p === "string" && p.trim().length > 0)
              .slice(0, 6)
          : [];

        const activityDate =
          typeof body?.activity_date === "string" && body.activity_date.trim()
            ? body.activity_date.trim()
            : new Date().toISOString().slice(0, 10);

        const baseRow = {
          company_id: companyId,
          emp_id: empId,
          village_id: villageId,
          activity_type: activityType,
          sub_type:
            typeof body?.sub_type === "string" && body.sub_type.trim()
              ? body.sub_type.trim()
              : null,
          hybrid_name:
            typeof body?.hybrid_name === "string" && body.hybrid_name.trim()
              ? body.hybrid_name.trim()
              : null,
          farmer_id:
            typeof body?.farmer_id === "string" && body.farmer_id.trim()
              ? body.farmer_id.trim()
              : null,
          retailer_id:
            typeof body?.retailer_id === "string" && body.retailer_id.trim()
              ? body.retailer_id.trim()
              : null,
          subject_mobile:
            typeof body?.subject_mobile === "string" && body.subject_mobile.trim()
              ? body.subject_mobile.trim()
              : null,
          custom_responses_json: (body?.custom_responses_json ?? {}) as Json,
          gps_lat: gps.lat,
          gps_lng: gps.lng,
          gps_verified: gps.gpsVerified,
          point_awarded:
            typeof body?.point_awarded === "number" && body.point_awarded >= 0
              ? body.point_awarded
              : null,
          activity_date: activityDate,
        };

        const normalizedGpsStatus = normalizeGpsStatus(gps.gpsStatus);

        const customObj =
          body?.custom_responses_json &&
          typeof body.custom_responses_json === "object" &&
          !Array.isArray(body.custom_responses_json)
            ? (body.custom_responses_json as Record<string, unknown>)
            : null;

        const nextYearPlannedRaw =
          body?.next_year_planned_packets ??
          customObj?.next_year_planned_packets;
        const nextYearPlanned = Math.max(
          0,
          Math.round(Number(nextYearPlannedRaw) || 0)
        );
        const sownPackets = Math.max(
          0,
          Math.round(Number(customObj?.kh26_pkts) || 0)
        );
        const rawPacketSize = Number(customObj?.packet_size_kg);
        const packetSizeKg =
          Number.isFinite(rawPacketSize) && rawPacketSize > 0
            ? Math.round(rawPacketSize * 1000) / 1000
            : 1;
        const sownCropKg = Math.max(
          0,
          Math.round(
            ((Number(customObj?.sown_crop_kg) || sownPackets * packetSizeKg) || 0) *
              1000
          ) / 1000
        );
        const nextYearPlannedKg = Math.max(
          0,
          Math.round(
            ((Number(customObj?.next_year_planned_kg) ||
              nextYearPlanned * packetSizeKg) ||
              0) * 1000
          ) / 1000
        );

        const extendedRow = {
          ...baseRow,
          idempotency_key: idempotencyKey,
          gps_accuracy_meters: gps.accuracyMeters,
          gps_distance_meters: gps.distanceMeters,
          gps_status: normalizedGpsStatus,
          photo_urls: photoUrls,
          next_year_planned_packets: nextYearPlanned,
          sown_crop_kg: sownCropKg,
          next_year_planned_kg: nextYearPlannedKg,
        };

        const primary = await supabase
          .from("activities")
          .insert(extendedRow)
          .select("*")
          .single();

        if (!primary.error && primary.data) {
          span.setStatusCode(201);
          logger.info("Created activity", {
            gps_status: normalizedGpsStatus,
            photos: photoUrls.length,
          });
          return NextResponse.json(
            { activity: primary.data as Activity, gps, deduplicated: false },
            { status: 201 }
          );
        }

        // Duplicate race-condition check (PostgreSQL unique violation 23505)
        if (primary.error?.code === "23505") {
          const raceWinner = await supabase
            .from("activities")
            .select("*")
            .eq("company_id", companyId)
            .eq("idempotency_key", idempotencyKey)
            .maybeSingle();
          if (raceWinner.data) {
            span.setStatusCode(200);
            return NextResponse.json({
              activity: raceWinner.data as Activity,
              deduplicated: true,
            });
          }
        }

        // Fallback if optional Step 1 columns aren't migrated yet
        const errMsg = String(primary.error?.message ?? "").toLowerCase();
        if (
          primary.error?.code === "PGRST204" ||
          primary.error?.code === "42703" ||
          errMsg.includes("column")
        ) {
          const fallback = await supabase
            .from("activities")
            .insert(baseRow)
            .select("*")
            .single();
          if (!fallback.error && fallback.data) {
            span.setStatusCode(201);
            return NextResponse.json(
              { activity: fallback.data as Activity, gps, deduplicated: false },
              { status: 201 }
            );
          }
          span.setStatusCode(500);
          return NextResponse.json(
            { error: `Failed to save activity: ${fallback.error?.message}` },
            { status: 500 }
          );
        }

        span.setStatusCode(primary.error?.code === "42501" ? 403 : 500);
        return NextResponse.json(
          {
            error: `Failed to save activity: [${primary.error?.code ?? "ERR"}] ${primary.error?.message}`,
          },
          { status: primary.error?.code === "42501" ? 403 : 500 }
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Failed to save activity.";
        span.setStatusCode(500);
        logger.error(msg, "ACTIVITY_CREATE_EXC");
        return NextResponse.json({ error: msg }, { status: 500 });
      }
    }
  );
}
