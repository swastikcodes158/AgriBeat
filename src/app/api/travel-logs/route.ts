import { NextResponse, type NextRequest } from "next/server";
import { getDownlineEmployeeIds } from "@/lib/adminAnalytics";
import { generateIdempotencyKey } from "@/lib/idempotency";
import {
  requireVerifiedSession,
  resolveAuthenticatedEmployeeId,
} from "@/lib/serverAuth";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";
import type { Employee, TravelLog } from "@/types/database";

function isMissingTableError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  const code = String(err.code ?? "").toUpperCase();
  return code === "42P01" || code === "PGRST205";
}

function isMissingColumnError(
  err: { code?: string; message?: string } | null,
  colName: string
): boolean {
  if (!err) return false;
  const code = String(err.code ?? "").toUpperCase();
  const msg = String(err.message ?? "").toLowerCase();
  return (
    (code === "42703" || code === "PGRST204") &&
    msg.includes(colName.toLowerCase())
  );
}

/**
 * GET /api/travel-logs
 * Strictly tenant-scoped using verified `agribeat_session` cookie.
 * Supports `?scope=team` for managers/admins to inspect reporting-tree travel logs.
 */
export async function GET(request: NextRequest) {
  const auth = await requireVerifiedSession(request);
  if (!auth.ok) return auth.response;

  try {
    const supabase = getSupabaseAdminClient();
    const companyId = auth.session.company_id;
    const empId = auth.session.id;
    const scope = request.nextUrl.searchParams.get("scope");

    let allowedIds = [empId];
    if (scope === "team") {
      const { data: emps } = await supabase
        .from("employees")
        .select("id, manager_id, name, designation, last_odometer_reading, total_logged_km")
        .eq("company_id", companyId);
      const downline = getDownlineEmployeeIds(
        empId,
        (emps ?? []) as Employee[]
      );
      allowedIds = Array.from(downline);
    }

    const { data, error } = await supabase
      .from("travel_logs")
      .select("*")
      .eq("company_id", companyId)
      .in("emp_id", allowedIds)
      .order("started_at", { ascending: false })
      .limit(100);

    if (error) {
      if (isMissingTableError(error)) {
        return NextResponse.json({
          logs: [],
          todayOpenLog: null,
          tablesAvailable: false,
          message:
            "Run supabase/wave4_travel_complaints_visibility.sql to enable Odometer Travel Logs.",
        });
      }
      return NextResponse.json(
        { error: `Failed to load travel logs: [${error.code ?? "ERR"}] ${error.message}` },
        { status: error.code === "42501" ? 403 : 500 }
      );
    }

    const logs = (data ?? []) as TravelLog[];
    const todayStr = new Date().toISOString().slice(0, 10);
    const todayOpenLog =
      logs.find(
        (l) =>
          (l.emp_id === empId || l.employee_id === empId) &&
          l.log_date === todayStr &&
          l.status === "open"
      ) ?? null;
    const todayCompletedLog =
      !todayOpenLog
        ? (logs.find(
            (l) =>
              (l.emp_id === empId || l.employee_id === empId) &&
              l.log_date === todayStr &&
              (l.status === "closed" || l.status === "completed")
          ) ?? null)
        : null;

    // Enrich employee names for team view
    if (scope === "team" && logs.length > 0) {
      const { data: empRows } = await supabase
        .from("employees")
        .select("id, name, designation")
        .eq("company_id", companyId)
        .in("id", allowedIds);
      const empMap = new Map(
        ((empRows ?? []) as Employee[]).map((e) => [e.id, e])
      );
      return NextResponse.json({
        logs: logs.map((l) => ({
          ...l,
          employee_name: empMap.get(l.emp_id)?.name ?? null,
          employee_role: empMap.get(l.emp_id)?.designation ?? null,
        })),
        todayOpenLog,
        todayCompletedLog,
        tablesAvailable: true,
      });
    }

    return NextResponse.json({
      logs,
      todayOpenLog,
      todayCompletedLog,
      tablesAvailable: true,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Unexpected error loading travel logs.",
      },
      { status: 500 }
    );
  }
}

/**
 * POST /api/travel-logs (Day Start / Log In)
 * Creates an open `travel_logs` row for today with `start_odometer >= 0`.
 * Idempotent by `(company_id, start_idempotency_key)`.
 */
export async function POST(request: NextRequest) {
  const auth = await requireVerifiedSession(request);
  if (!auth.ok) return auth.response;

  try {
    const body = (await request.json().catch(() => null)) as {
      start_odometer?: unknown;
      start_photo_url?: unknown;
      idempotency_key?: unknown;
      log_date?: unknown;
    } | null;

    const startOdo = Number(body?.start_odometer);
    if (!Number.isFinite(startOdo) || startOdo < 0) {
      return NextResponse.json(
        { error: "start_odometer must be a number >= 0." },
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
    const idempotencyKey =
      typeof body?.idempotency_key === "string" &&
      body.idempotency_key.trim().length >= 8
        ? body.idempotency_key.trim()
        : generateIdempotencyKey();
    const logDate =
      typeof body?.log_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.log_date)
        ? body.log_date
        : new Date().toISOString().slice(0, 10);

    const supabase = getSupabaseAdminClient();

    // Idempotency dedupe check by key
    const existing = await supabase
      .from("travel_logs")
      .select("*")
      .eq("company_id", companyId)
      .eq("start_idempotency_key", idempotencyKey)
      .maybeSingle();

    if (!existing.error && existing.data) {
      return NextResponse.json({
        log: existing.data as TravelLog,
        deduplicated: true,
      });
    }

    // Prevent [23505] duplicate key on (company_id, employee_id, log_date)
    const findExistingForToday = async (): Promise<TravelLog | null> => {
      const byEmpId = await supabase
        .from("travel_logs")
        .select("*")
        .eq("company_id", companyId)
        .eq("emp_id", empId)
        .eq("log_date", logDate)
        .maybeSingle();
      if (!byEmpId.error && byEmpId.data) return byEmpId.data as TravelLog;

      const byLegacy = await supabase
        .from("travel_logs")
        .select("*")
        .eq("company_id", companyId)
        .eq("employee_id", empId)
        .eq("log_date", logDate)
        .maybeSingle();
      if (!byLegacy.error && byLegacy.data) return byLegacy.data as TravelLog;
      return null;
    };

    const existingToday = await findExistingForToday();
    if (existingToday) {
      const isClosed =
        existingToday.status === "closed" ||
        existingToday.status === "completed";
      if (!isClosed) {
        return NextResponse.json({
          log: existingToday,
          deduplicated: true,
          alreadyCheckedIn: true,
        });
      }
      return NextResponse.json({
        log: existingToday,
        deduplicated: true,
        alreadyCompleted: true,
      });
    }

    const insertPayload = {
      company_id: companyId,
      emp_id: empId,
      employee_id: empId,
      log_date: logDate,
      start_odometer: Math.round(startOdo * 10) / 10,
      start_photo_url:
        typeof body?.start_photo_url === "string" && body.start_photo_url.trim()
          ? body.start_photo_url.trim()
          : null,
      start_idempotency_key: idempotencyKey,
      status: "open",
      checkout_applied: false,
    };

    let { data, error } = await supabase
      .from("travel_logs")
      .insert(insertPayload)
      .select("*")
      .single();

    if (error && isMissingColumnError(error, "employee_id")) {
      const { employee_id: _unused, ...withoutLegacyCol } = insertPayload;
      void _unused;
      const retry = await supabase
        .from("travel_logs")
        .insert(withoutLegacyCol)
        .select("*")
        .single();
      data = retry.data;
      error = retry.error;
    }

    // Handle concurrent race [23505] gracefully by returning the existing row for today
    if (error && String(error.code ?? "") === "23505") {
      const winner = await findExistingForToday();
      if (winner) {
        return NextResponse.json({
          log: winner,
          deduplicated: true,
          alreadyCheckedIn: winner.status === "open",
          alreadyCompleted:
            winner.status === "closed" || winner.status === "completed",
        });
      }
    }

    if (error) {
      if (isMissingTableError(error)) {
        return NextResponse.json(
          {
            error:
              "Table public.travel_logs not initialized yet. Run supabase/wave4_travel_complaints_visibility.sql first.",
          },
          { status: 400 }
        );
      }
      return NextResponse.json(
        { error: `Failed to start travel log: [${error.code ?? "ERR"}] ${error.message}` },
        { status: error.code === "42501" ? 403 : 500 }
      );
    }

    return NextResponse.json(
      { log: data as TravelLog, deduplicated: false },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Unexpected error starting travel log.",
      },
      { status: 500 }
    );
  }
}
