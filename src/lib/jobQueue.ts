import { buildStockPointShareText } from "@/lib/salesOrdersApi";
import { logStructured } from "@/lib/serverLogger";
import { withServerSpan } from "@/lib/serverTracing";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";
import type { SalesOrder } from "@/types/database";

export type BackgroundJobType = "excel_export" | "stock_point_notification";
export type BackgroundJobStatus =
  | "queued"
  | "processing"
  | "completed"
  | "failed";

export interface BackgroundJobRecord {
  id: string;
  company_id: string;
  job_type: BackgroundJobType | string;
  status: BackgroundJobStatus;
  payload_json: Record<string, unknown>;
  result_json: Record<string, unknown> | null;
  error_message: string | null;
  created_by: string | null;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
}

// Bounded in-memory job store fallback when `public.background_jobs` isn't migrated yet
const MAX_MEM_JOBS = 200;
const memoryJobs = new Map<string, BackgroundJobRecord>();

function saveMemoryJob(job: BackgroundJobRecord): void {
  if (memoryJobs.size >= MAX_MEM_JOBS && !memoryJobs.has(job.id)) {
    const oldest = memoryJobs.keys().next().value;
    if (oldest) memoryJobs.delete(oldest);
  }
  memoryJobs.set(job.id, job);
}

async function runJobWorker(job: BackgroundJobRecord, persisted: boolean) {
  await withServerSpan(
    {
      company_id: job.company_id,
      route: "jobQueue",
      operation: `job.${job.job_type}`,
      job_id: job.id,
      db_table:
        job.job_type === "stock_point_notification"
          ? "stock_point_notifications"
          : "background_jobs",
    },
    async (span) => {
  const startedAt = new Date().toISOString();
  const startMs = Date.now();
  const supabase = getSupabaseAdminClient();

  const updateJob = async (patch: Partial<BackgroundJobRecord>) => {
    const merged = { ...job, ...patch };
    Object.assign(job, patch);
    saveMemoryJob(merged);
    if (persisted) {
      await supabase
        .from("background_jobs")
        .update(patch)
        .eq("id", job.id)
        .eq("company_id", job.company_id);
    }
  };

  try {
    await updateJob({ status: "processing", started_at: startedAt });

    if (job.job_type === "stock_point_notification") {
      const orderId = String(job.payload_json.sales_order_id ?? "").trim();
      const companyName = String(job.payload_json.company_name ?? "AgriBeat");
      if (!orderId) {
        throw new Error("Missing sales_order_id in notification job payload.");
      }
      const { data: orderRow, error: orderErr } = await supabase
        .from("sales_orders")
        .select("*")
        .eq("id", orderId)
        .eq("company_id", job.company_id)
        .single();
      if (orderErr || !orderRow) {
        throw new Error(orderErr?.message || "Order not found for notification fan-out.");
      }
      const orderObj = orderRow as SalesOrder;
      const summary = buildStockPointShareText(orderObj, companyName);
      const { data: existing } = await supabase
        .from("stock_point_notifications")
        .select("id")
        .eq("company_id", job.company_id)
        .eq("sales_order_id", orderObj.id)
        .limit(1);

      let notifId: string | null = existing?.[0]?.id ?? null;
      if (!notifId) {
        const { data: created, error: notifErr } = await supabase
          .from("stock_point_notifications")
          .insert({
            company_id: job.company_id,
            sales_order_id: orderObj.id,
            order_number: orderObj.order_number,
            stock_point_name: orderObj.stock_point_name,
            stock_point_contact: orderObj.stock_point_contact,
            distributor_name: orderObj.distributor_name,
            total_packets: orderObj.total_packets,
            total_amount: orderObj.total_amount,
            summary_text: summary,
            status: "SENT",
            notified_by: job.created_by,
            notified_at: new Date().toISOString(),
          })
          .select("id")
          .single();
        if (notifErr) throw new Error(notifErr.message);
        notifId = created?.id ?? null;
      }

      await updateJob({
        status: "completed",
        completed_at: new Date().toISOString(),
        result_json: {
          sales_order_id: orderObj.id,
          order_number: orderObj.order_number,
          notification_id: notifId,
          stock_point_name: orderObj.stock_point_name,
        },
      });
    } else if (job.job_type === "excel_export") {
      // Heavy rollup summary generated asynchronously off request path
      const [actRes, farmRes, retRes, ordRes] = await Promise.all([
        supabase
          .from("activities")
          .select("id", { count: "exact", head: true })
          .eq("company_id", job.company_id),
        supabase
          .from("farmers")
          .select("id", { count: "exact", head: true })
          .eq("company_id", job.company_id),
        supabase
          .from("retailers")
          .select("id", { count: "exact", head: true })
          .eq("company_id", job.company_id),
        supabase
          .from("sales_orders")
          .select("id", { count: "exact", head: true })
          .eq("company_id", job.company_id),
      ]);

      await updateJob({
        status: "completed",
        completed_at: new Date().toISOString(),
        result_json: {
          activities_count: actRes.count ?? 0,
          farmers_count: farmRes.count ?? 0,
          retailers_count: retRes.count ?? 0,
          sales_orders_count: ordRes.count ?? 0,
          generated_at: new Date().toISOString(),
        },
      });
    } else {
      throw new Error(`Unsupported job_type: ${job.job_type}`);
    }

    logStructured({
      level: "info",
      route: "jobQueue",
      company_id: job.company_id,
      job_id: job.id,
      duration_ms: Date.now() - startMs,
      message: `Job ${job.job_type} completed`,
    });
  } catch (err) {
    const errMsg =
      err instanceof Error ? err.message : "Background job failed.";
    await updateJob({
      status: "failed",
      completed_at: new Date().toISOString(),
      error_message: errMsg.slice(0, 500),
    });
    span.setStatusCode(500);
    logStructured({
      level: "error",
      route: "jobQueue",
      company_id: job.company_id,
      job_id: job.id,
      duration_ms: Date.now() - startMs,
      error_code: "JOB_FAILED",
      message: errMsg,
    });
  }
    }
  );
}

export async function enqueueBackgroundJob(input: {
  companyId: string;
  createdBy: string | null;
  jobType: BackgroundJobType;
  payload: Record<string, unknown>;
}): Promise<BackgroundJobRecord> {
  const nowIso = new Date().toISOString();
  const fallbackId =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `job-${Date.now()}-${Math.floor(Math.random() * 10000)}`;

  let job: BackgroundJobRecord = {
    id: fallbackId,
    company_id: input.companyId,
    job_type: input.jobType,
    status: "queued",
    payload_json: input.payload,
    result_json: null,
    error_message: null,
    created_by: input.createdBy,
    created_at: nowIso,
    started_at: null,
    completed_at: null,
  };

  let persisted = false;
  try {
    const supabase = getSupabaseAdminClient();
    const { data, error } = await supabase
      .from("background_jobs")
      .insert({
        company_id: input.companyId,
        job_type: input.jobType,
        status: "queued",
        payload_json: input.payload,
        created_by: input.createdBy,
      })
      .select("*")
      .single();
    if (!error && data) {
      job = data as unknown as BackgroundJobRecord;
      persisted = true;
    }
  } catch {
    // Fallback to bounded in-memory queue if migration hasn't run yet
  }

  saveMemoryJob(job);
  setTimeout(() => {
    void runJobWorker(job, persisted);
  }, 0);

  return job;
}

export async function getBackgroundJobStatus(
  companyId: string,
  jobId: string
): Promise<BackgroundJobRecord | null> {
  const mem = memoryJobs.get(jobId);
  if (mem && mem.company_id === companyId) return mem;

  try {
    const supabase = getSupabaseAdminClient();
    const { data, error } = await supabase
      .from("background_jobs")
      .select("*")
      .eq("id", jobId)
      .eq("company_id", companyId)
      .maybeSingle();
    if (!error && data) return data as unknown as BackgroundJobRecord;
  } catch {
    // ignore if table not migrated
  }
  return null;
}

export async function listRecentBackgroundJobs(
  companyId: string,
  limit = 20
): Promise<BackgroundJobRecord[]> {
  try {
    const supabase = getSupabaseAdminClient();
    const { data, error } = await supabase
      .from("background_jobs")
      .select("*")
      .eq("company_id", companyId)
      .order("created_at", { ascending: false })
      .limit(limit);
    if (!error && data) {
      return data as unknown as BackgroundJobRecord[];
    }
  } catch {
    // ignore if table not migrated
  }
  return Array.from(memoryJobs.values())
    .filter((j) => j.company_id === companyId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, limit);
}
