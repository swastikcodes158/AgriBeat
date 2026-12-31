import { NextResponse, type NextRequest } from "next/server";
import { writeAuditLog } from "@/lib/auditLog";
import {
  isCompanySalesTargetsEnabled,
  salesTargetsDisabledResponse,
} from "@/lib/salesTargetsFeature";
import {
  requireAdminSession,
  requireVerifiedSession,
  resolveServerHierarchyPermissions,
} from "@/lib/serverAuth";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";
import {
  computeOrderWeightKg,
  normalizePackingSizes,
  roundKg,
} from "@/lib/weightUtils";
import type {
  Employee,
  Product,
  SalesOrder,
  SalesTarget,
  SalesTargetSummaryRow,
} from "@/types/database";

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

function computePct(numerator: number, denominator: number): number | null {
  if (!Number.isFinite(denominator) || denominator <= 0) return null;
  return round1((numerator / denominator) * 100);
}

function computeYoYPct(current: number, lastYear: number): number | null {
  if (!Number.isFinite(lastYear) || lastYear <= 0) return null;
  return round1(((current - lastYear) / lastYear) * 100);
}

function buildPeriodMatcher(periodLabel: string): {
  isCurrent: (isoDate: string) => boolean;
  isLastYear: (isoDate: string) => boolean;
  priorPeriodHint: string;
} {
  const ym = periodLabel.match(/^(\d{4})-(\d{2})$/);
  if (ym) {
    const year = Number(ym[1]);
    const month = ym[2];
    const currPrefix = `${year}-${month}`;
    const prevPrefix = `${year - 1}-${month}`;
    return {
      isCurrent: (d) => d.startsWith(currPrefix),
      isLastYear: (d) => d.startsWith(prevPrefix),
      priorPeriodHint: prevPrefix,
    };
  }

  const yrExact = periodLabel.match(/^(\d{4})$/);
  if (yrExact) {
    const year = Number(yrExact[1]);
    const currPrefix = `${year}-`;
    const prevPrefix = `${year - 1}-`;
    return {
      isCurrent: (d) => d.startsWith(currPrefix),
      isLastYear: (d) => d.startsWith(prevPrefix),
      priorPeriodHint: String(year - 1),
    };
  }

  const yrEmbedded = periodLabel.match(/\b(20\d{2})\b/);
  const year = yrEmbedded ? Number(yrEmbedded[1]) : new Date().getFullYear();
  const currPrefix = `${year}-`;
  const prevPrefix = `${year - 1}-`;
  return {
    isCurrent: (d) => d.startsWith(currPrefix),
    isLastYear: (d) => d.startsWith(prevPrefix),
    priorPeriodHint: String(year - 1),
  };
}

function isActiveEmployee(emp: Employee): boolean {
  const status = String(emp.access_status ?? "").toLowerCase();
  if (status === "terminated" || status === "rejected" || status === "blocked") {
    return false;
  }
  if ((emp as Employee & { is_active?: boolean | null }).is_active === false) {
    return false;
  }
  if (emp.terminated_at) return false;
  return true;
}

/**
 * GET /api/sales-targets?period_label=YYYY-MM
 * Gated by `companies.enable_sales_targets` (returns 404 when disabled).
 * Computes volume in KG (`total_kg` if present, else `qty * pack_weight_kg`, fallback `1 kg`).
 */
export async function GET(request: NextRequest) {
  const auth = await requireVerifiedSession(request);
  if (!auth.ok) return auth.response;

  const companyId = auth.session.company_id;
  if (!(await isCompanySalesTargetsEnabled(companyId))) {
    return salesTargetsDisabledResponse();
  }

  try {
    const defaultPeriod = new Date().toISOString().slice(0, 7);
    const periodLabel =
      request.nextUrl.searchParams.get("period_label")?.trim() || defaultPeriod;

    const perms = await resolveServerHierarchyPermissions(auth.session);
    const isAdmin = perms.canEditHierarchy || perms.isCompanyRootAdmin;
    const supabase = getSupabaseAdminClient();

    const [
      { data: empRows, error: empErr },
      { data: targetRows, error: tErr },
      { data: allPeriodRows },
      { data: orderRows },
      { data: productRows },
    ] = await Promise.all([
      supabase
        .from("employees")
        .select("*")
        .eq("company_id", companyId)
        .order("name", { ascending: true }),
      supabase
        .from("sales_targets")
        .select("*")
        .eq("company_id", companyId)
        .eq("period_label", periodLabel),
      supabase
        .from("sales_targets")
        .select("period_label")
        .eq("company_id", companyId),
      supabase
        .from("sales_orders")
        .select("*")
        .eq("company_id", companyId)
        .range(0, 9999),
      supabase
        .from("products")
        .select("*")
        .eq("company_id", companyId),
    ]);

    if (empErr) {
      return NextResponse.json(
        { error: `Failed to load employees: ${empErr.message}` },
        { status: 500 }
      );
    }

    if (tErr) {
      return NextResponse.json(
        {
          error: `Failed to load sales targets: ${tErr.message}. Run supabase/sales_and_targets.sql first.`,
        },
        { status: tErr.code === "42P01" || tErr.code === "42703" ? 400 : 500 }
      );
    }

    const productMap = new Map<string, Partial<Product>>();
    for (const p of (productRows ?? []) as Product[]) {
      productMap.set(p.id, {
        ...p,
        packing_sizes: normalizePackingSizes(p.packing_sizes, p.packing_types),
      });
    }

    const matcher = buildPeriodMatcher(periodLabel);

    const currByEmp = new Map<string, { kg: number; value: number }>();
    const lyByEmp = new Map<string, { kg: number; value: number }>();

    for (const o of (orderRows ?? []) as Partial<SalesOrder>[]) {
      if (!o.created_by) continue;
      if (String(o.status ?? "").toUpperCase() === "REJECTED") continue;
      const createdAt = String(o.created_at ?? "");
      if (!createdAt) continue;

      const weightKg = computeOrderWeightKg(o, productMap);
      const value = Math.max(0, round2(Number(o.total_amount ?? 0) || 0));

      if (matcher.isCurrent(createdAt)) {
        const prev = currByEmp.get(o.created_by) ?? { kg: 0, value: 0 };
        currByEmp.set(o.created_by, {
          kg: roundKg(prev.kg + weightKg),
          value: round2(prev.value + value),
        });
      } else if (matcher.isLastYear(createdAt)) {
        const prev = lyByEmp.get(o.created_by) ?? { kg: 0, value: 0 };
        lyByEmp.set(o.created_by, {
          kg: roundKg(prev.kg + weightKg),
          value: round2(prev.value + value),
        });
      }
    }

    const targetsByEmp = new Map<string, SalesTarget>();
    for (const t of (targetRows ?? []) as SalesTarget[]) {
      targetsByEmp.set(t.emp_id, t);
    }

    const visibleEmployees = ((empRows ?? []) as Employee[]).filter((emp) => {
      if (!isAdmin) return emp.id === auth.session.id;
      return isActiveEmployee(emp);
    });

    const rows: SalesTargetSummaryRow[] = visibleEmployees.map((emp) => {
      const target = targetsByEmp.get(emp.id);
      const curr = currByEmp.get(emp.id) ?? { kg: 0, value: 0 };
      const lyOrders = lyByEmp.get(emp.id) ?? { kg: 0, value: 0 };

      // DB columns `last_year_packets` & `target_packets` store the KG figures cleanly (no destructive rename)
      const baselineKg = Math.max(
        0,
        roundKg(Number(target?.last_year_packets ?? 0) || 0)
      );
      const baselineValue = Math.max(
        0,
        round2(Number(target?.last_year_value ?? 0) || 0)
      );
      const lyTotalKg = roundKg(lyOrders.kg + baselineKg);
      const lyTotalValue = round2(lyOrders.value + baselineValue);

      const targetKg = Math.max(
        0,
        roundKg(Number(target?.target_packets ?? 0) || 0)
      );
      const targetValue = Math.max(
        0,
        round2(Number(target?.target_value ?? 0) || 0)
      );

      const achKgPct = computePct(curr.kg, targetKg);
      const achValPct = computePct(curr.value, targetValue);
      const yoyKgPct = computeYoYPct(curr.kg, lyTotalKg);
      const yoyValPct = computeYoYPct(curr.value, lyTotalValue);

      return {
        emp_id: emp.id,
        employee_name: emp.name || "Employee",
        designation: emp.designation || "",
        territory_name: emp.territory_name || "",
        region_name: emp.region_name || "",
        period_label: periodLabel,
        target_id: target?.id ?? null,
        last_year_orders_packets: lyOrders.kg,
        last_year_orders_kg: lyOrders.kg,
        last_year_orders_value: lyOrders.value,
        last_year_baseline_packets: baselineKg,
        last_year_baseline_kg: baselineKg,
        last_year_baseline_value: baselineValue,
        last_year_total_packets: lyTotalKg,
        last_year_total_kg: lyTotalKg,
        last_year_total_value: lyTotalValue,
        current_packets: curr.kg,
        current_kg: curr.kg,
        current_value: curr.value,
        target_packets: targetKg,
        target_kg: targetKg,
        target_value: targetValue,
        achievement_packets_pct: achKgPct,
        achievement_kg_pct: achKgPct,
        achievement_value_pct: achValPct,
        yoy_packets_pct: yoyKgPct,
        yoy_kg_pct: yoyKgPct,
        yoy_value_pct: yoyValPct,
        updated_at: target?.updated_at ?? null,
      };
    });

    const periodSet = new Set<string>([defaultPeriod, periodLabel]);
    for (const p of (allPeriodRows ?? []) as Array<{ period_label?: string }>) {
      if (p.period_label?.trim()) periodSet.add(p.period_label.trim());
    }
    const periods = Array.from(periodSet).sort((a, b) => b.localeCompare(a));

    return NextResponse.json({
      period_label: periodLabel,
      prior_period_hint: matcher.priorPeriodHint,
      periods,
      rows,
      self:
        rows.find((r) => r.emp_id === auth.session.id) ?? {
          emp_id: auth.session.id,
          employee_name: "Employee",
          designation: auth.session.designation || "",
          territory_name: "",
          region_name: "",
          period_label: periodLabel,
          target_id: null,
          last_year_orders_packets: 0,
          last_year_orders_kg: 0,
          last_year_orders_value: 0,
          last_year_baseline_packets: 0,
          last_year_baseline_kg: 0,
          last_year_baseline_value: 0,
          last_year_total_packets: 0,
          last_year_total_kg: 0,
          last_year_total_value: 0,
          current_packets: 0,
          current_kg: 0,
          current_value: 0,
          target_packets: 0,
          target_kg: 0,
          target_value: 0,
          achievement_packets_pct: null,
          achievement_kg_pct: null,
          achievement_value_pct: null,
          yoy_packets_pct: null,
          yoy_kg_pct: null,
          yoy_value_pct: null,
          updated_at: null,
        },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to load sales targets.",
      },
      { status: 500 }
    );
  }
}

/**
 * POST /api/sales-targets (Admin-only upsert per employee & period_label)
 * Accepts `target_kg` (or legacy `target_packets`) and `last_year_kg` (or legacy `last_year_packets`),
 * plus `target_value` and `last_year_value`. Writes an audit log entry via `writeAuditLog()`.
 */
export async function POST(request: NextRequest) {
  const auth = await requireAdminSession(request, {
    requireHierarchyEditor: true,
  });
  if (!auth.ok) return auth.response;

  const companyId = auth.session.company_id;
  if (!(await isCompanySalesTargetsEnabled(companyId))) {
    return salesTargetsDisabledResponse();
  }

  try {
    const body = (await request.json().catch(() => null)) as {
      emp_id?: unknown;
      period_label?: unknown;
      target_kg?: unknown;
      target_packets?: unknown;
      target_value?: unknown;
      last_year_kg?: unknown;
      last_year_packets?: unknown;
      last_year_value?: unknown;
    } | null;

    const empId = String(body?.emp_id ?? "").trim();
    const periodLabel =
      String(body?.period_label ?? "").trim() ||
      new Date().toISOString().slice(0, 7);

    if (!empId) {
      return NextResponse.json(
        { error: "emp_id is required." },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdminClient();

    const { data: empRow, error: empCheckErr } = await supabase
      .from("employees")
      .select("id, name")
      .eq("id", empId)
      .eq("company_id", companyId)
      .maybeSingle();

    if (empCheckErr || !empRow) {
      return NextResponse.json(
        { error: "Employee not found in this company." },
        { status: 404 }
      );
    }

    const { data: existingRow } = await supabase
      .from("sales_targets")
      .select("*")
      .eq("company_id", companyId)
      .eq("emp_id", empId)
      .eq("period_label", periodLabel)
      .maybeSingle();

    const prev = (existingRow ?? null) as SalesTarget | null;

    const rawTargetKg =
      body?.target_kg !== undefined ? body.target_kg : body?.target_packets;
    const rawLastYearKg =
      body?.last_year_kg !== undefined
        ? body.last_year_kg
        : body?.last_year_packets;

    const targetKg =
      rawTargetKg !== undefined
        ? Math.max(0, Math.round(Number(rawTargetKg) || 0))
        : Math.max(0, Math.round(Number(prev?.target_packets ?? 0) || 0));
    const targetValue =
      body?.target_value !== undefined
        ? Math.max(0, round2(Number(body.target_value) || 0))
        : Math.max(0, round2(Number(prev?.target_value ?? 0) || 0));
    const lastYearKg =
      rawLastYearKg !== undefined
        ? Math.max(0, Math.round(Number(rawLastYearKg) || 0))
        : Math.max(0, Math.round(Number(prev?.last_year_packets ?? 0) || 0));
    const lastYearValue =
      body?.last_year_value !== undefined
        ? Math.max(0, round2(Number(body.last_year_value) || 0))
        : Math.max(0, round2(Number(prev?.last_year_value ?? 0) || 0));

    const payload = {
      company_id: companyId,
      emp_id: empId,
      period_label: periodLabel,
      target_packets: targetKg,
      target_value: targetValue,
      last_year_packets: lastYearKg,
      last_year_value: lastYearValue,
      created_by: auth.session.id,
      updated_at: new Date().toISOString(),
    };

    const { data: saved, error: saveErr } = await supabase
      .from("sales_targets")
      .upsert(payload, { onConflict: "company_id,emp_id,period_label" })
      .select("*")
      .single();

    if (saveErr || !saved) {
      return NextResponse.json(
        {
          error: `Failed to save sales target: ${saveErr?.message || "Unknown"}. Run supabase/sales_and_targets.sql first.`,
        },
        { status: saveErr?.code === "42P01" || saveErr?.code === "42703" ? 400 : 500 }
      );
    }

    const savedRow = saved as SalesTarget;
    await writeAuditLog({
      companyId,
      actorEmployeeId: auth.session.id,
      action: prev ? "sales_target.updated" : "sales_target.created",
      entityType: "sales_target",
      entityId: savedRow.id,
      beforeJson: prev
        ? {
            emp_id: prev.emp_id,
            period_label: prev.period_label,
            target_kg: prev.target_packets,
            target_value: prev.target_value,
            last_year_kg: prev.last_year_packets,
            last_year_value: prev.last_year_value,
          }
        : undefined,
      afterJson: {
        emp_id: empId,
        employee_name: (empRow as { name?: string }).name ?? null,
        period_label: periodLabel,
        target_kg: targetKg,
        target_value: targetValue,
        last_year_kg: lastYearKg,
        last_year_value: lastYearValue,
      },
      request,
    });

    return NextResponse.json({ target: savedRow });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to save sales target.",
      },
      { status: 500 }
    );
  }
}
