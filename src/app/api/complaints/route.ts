import { NextResponse, type NextRequest } from "next/server";
import { getDownlineEmployeeIds } from "@/lib/adminAnalytics";
import { generateIdempotencyKey } from "@/lib/idempotency";
import {
  requireVerifiedSession,
  resolveAuthenticatedEmployeeId,
} from "@/lib/serverAuth";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";
import type { Employee, ProductComplaint } from "@/types/database";

export const VALID_COMPLAINT_SUBDIVISIONS = new Set([
  "germination",
  "vigour",
  "physical_purity",
  "crop_performance",
  "other",
]);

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
 * GET /api/complaints
 * Strictly tenant-scoped to `agribeat_session.company_id` and caller's reporting tree.
 */
export async function GET(request: NextRequest) {
  const auth = await requireVerifiedSession(request);
  if (!auth.ok) return auth.response;

  try {
    const supabase = getSupabaseAdminClient();
    const companyId = auth.session.company_id;
    const empId = auth.session.id;

    const { data: emps } = await supabase
      .from("employees")
      .select("id, manager_id, name, designation")
      .eq("company_id", companyId);
    const empList = (emps ?? []) as Employee[];
    const empMap = new Map(empList.map((e) => [e.id, e]));
    const downline = getDownlineEmployeeIds(empId, empList);
    const allowedEmpIds = Array.from(downline);

    const { data, error } = await supabase
      .from("product_complaints")
      .select("*")
      .eq("company_id", companyId)
      .in("emp_id", allowedEmpIds)
      .order("created_at", { ascending: false })
      .limit(200);

    if (error) {
      if (isMissingTableError(error)) {
        return NextResponse.json({
          complaints: [],
          tablesAvailable: false,
          message:
            "Run supabase/wave4_travel_complaints_visibility.sql to enable Product Complaints.",
        });
      }
      return NextResponse.json(
        { error: `Failed to load complaints: [${error.code ?? "ERR"}] ${error.message}` },
        { status: error.code === "42501" ? 403 : 500 }
      );
    }

    const complaints = ((data ?? []) as ProductComplaint[]).map((c) => ({
      ...c,
      employee_name: empMap.get(c.emp_id)?.name ?? null,
      employee_role: empMap.get(c.emp_id)?.designation ?? null,
      photo_urls: Array.isArray(c.photo_urls) ? c.photo_urls : [],
    }));

    return NextResponse.json({ complaints, tablesAvailable: true });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Unexpected error loading product complaints.",
      },
      { status: 500 }
    );
  }
}

/**
 * POST /api/complaints
 * Enforces the 5 subdivisions (`germination`, `vigour`, `physical_purity`,
 * `crop_performance`, `other` with required `other_reason`) and idempotency key.
 */
export async function POST(request: NextRequest) {
  const auth = await requireVerifiedSession(request);
  if (!auth.ok) return auth.response;

  try {
    const body = (await request.json().catch(() => null)) as {
      complaint_category?: unknown;
      subdivision?: unknown;
      category?: unknown;
      complaint_subdivision?: unknown;
      other_reason?: unknown;
      product_id?: unknown;
      product_name?: unknown;
      batch_number?: unknown;
      farmer_id?: unknown;
      farmer_name?: unknown;
      distributor_id?: unknown;
      distributor_name?: unknown;
      remarks?: unknown;
      photo_urls?: unknown;
      idempotency_key?: unknown;
      packets_purchased?: unknown;
      packets_with_complaint?: unknown;
    } | null;

    const rawCategory =
      body?.complaint_category ??
      body?.subdivision ??
      body?.category ??
      body?.complaint_subdivision;
    const complaintCategory = String(rawCategory ?? "")
      .trim()
      .toLowerCase()
      .replace(/\s+/g, "_");
    if (!VALID_COMPLAINT_SUBDIVISIONS.has(complaintCategory)) {
      return NextResponse.json(
        { error: "Invalid complaint_category" },
        { status: 400 }
      );
    }

    const otherReason =
      typeof body?.other_reason === "string" ? body.other_reason.trim() : "";
    if (complaintCategory === "other" && otherReason.length < 3) {
      return NextResponse.json(
        { error: "Please specify other_reason when complaint_category is other." },
        { status: 400 }
      );
    }

    const productName =
      typeof body?.product_name === "string" ? body.product_name.trim() : "";
    const batchNumber =
      typeof body?.batch_number === "string" ? body.batch_number.trim() : "";
    const farmerName =
      typeof body?.farmer_name === "string" ? body.farmer_name.trim() : "";
    if (!productName || !batchNumber) {
      return NextResponse.json(
        { error: "Product name and batch number are required." },
        { status: 400 }
      );
    }
    if (farmerName.length < 2) {
      return NextResponse.json(
        { error: "Farmer name is required." },
        { status: 400 }
      );
    }

    const rawPurchased = Number(body?.packets_purchased);
    const rawComplaintPkts = Number(body?.packets_with_complaint);
    if (
      body?.packets_purchased === undefined ||
      body?.packets_purchased === null ||
      body?.packets_purchased === "" ||
      !Number.isFinite(rawPurchased) ||
      rawPurchased < 0
    ) {
      return NextResponse.json(
        { error: "Number of Packets Purchased is required and must be >= 0." },
        { status: 400 }
      );
    }
    if (
      body?.packets_with_complaint === undefined ||
      body?.packets_with_complaint === null ||
      body?.packets_with_complaint === "" ||
      !Number.isFinite(rawComplaintPkts) ||
      rawComplaintPkts < 0
    ) {
      return NextResponse.json(
        { error: "Number of Packets Having Complaint is required and must be >= 0." },
        { status: 400 }
      );
    }
    const packetsPurchased = Math.round(rawPurchased);
    const packetsWithComplaint = Math.round(rawComplaintPkts);
    if (packetsWithComplaint > packetsPurchased) {
      return NextResponse.json(
        { error: "Complaint packets cannot exceed purchased packets." },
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

    const supabase = getSupabaseAdminClient();

    // Idempotency dedupe check
    const existing = await supabase
      .from("product_complaints")
      .select("*")
      .eq("company_id", companyId)
      .eq("idempotency_key", idempotencyKey)
      .maybeSingle();

    if (!existing.error && existing.data) {
      return NextResponse.json({
        complaint: existing.data as ProductComplaint,
        deduplicated: true,
      });
    }

    const photoUrls = Array.isArray(body?.photo_urls)
      ? body.photo_urls
          .filter((p): p is string => typeof p === "string" && p.trim().length > 0)
          .slice(0, 10)
      : [];

    const insertPayload: Record<string, unknown> = {
      company_id: companyId,
      emp_id: empId,
      employee_id: empId,
      subdivision: complaintCategory,
      complaint_category: complaintCategory,
      complaint_subdivision: complaintCategory,
      other_reason: complaintCategory === "other" ? otherReason : null,
      product_id:
        typeof body?.product_id === "string" && body.product_id.trim()
          ? body.product_id.trim()
          : null,
      product_name: productName,
      batch_number: batchNumber,
      farmer_id:
        typeof body?.farmer_id === "string" && body.farmer_id.trim()
          ? body.farmer_id.trim()
          : null,
      farmer_name: farmerName,
      distributor_id:
        typeof body?.distributor_id === "string" && body.distributor_id.trim()
          ? body.distributor_id.trim()
          : null,
      distributor_name:
        typeof body?.distributor_name === "string" &&
        body.distributor_name.trim()
          ? body.distributor_name.trim()
          : null,
      remarks:
        typeof body?.remarks === "string" && body.remarks.trim()
          ? body.remarks.trim()
          : null,
      photo_urls: photoUrls,
      packets_purchased: packetsPurchased,
      packets_with_complaint: packetsWithComplaint,
      status: "open",
      idempotency_key: idempotencyKey,
    };

    const optionalAliasCols = [
      "employee_id",
      "complaint_subdivision",
      "complaint_category",
      "packets_purchased",
      "packets_with_complaint",
    ];
    let data: ProductComplaint | null = null;
    let error: { code?: string; message?: string } | null = null;

    for (let attempt = 0; attempt <= optionalAliasCols.length; attempt++) {
      const res = await supabase
        .from("product_complaints")
        .insert(insertPayload)
        .select("*")
        .single();
      data = res.data as ProductComplaint | null;
      error = res.error;
      if (!error) break;

      const missingCol = optionalAliasCols.find(
        (col) => col in insertPayload && isMissingColumnError(error, col)
      );
      if (!missingCol) break;
      delete insertPayload[missingCol];
    }

    if (error) {
      if (isMissingTableError(error)) {
        return NextResponse.json(
          {
            error:
              "Table public.product_complaints not initialized yet. Run supabase/wave4_travel_complaints_visibility.sql first.",
          },
          { status: 400 }
        );
      }
      return NextResponse.json(
        { error: `Failed to save complaint: [${error.code ?? "ERR"}] ${error.message}` },
        { status: error.code === "42501" ? 403 : 500 }
      );
    }

    return NextResponse.json(
      { complaint: data as ProductComplaint, deduplicated: false },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Unexpected error saving product complaint.",
      },
      { status: 500 }
    );
  }
}
