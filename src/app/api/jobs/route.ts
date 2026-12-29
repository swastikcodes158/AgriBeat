import { NextResponse, type NextRequest } from "next/server";
import {
  enqueueBackgroundJob,
  listRecentBackgroundJobs,
  type BackgroundJobType,
} from "@/lib/jobQueue";
import { requireAdminSession } from "@/lib/serverAuth";
import { startRequestLogger } from "@/lib/serverLogger";

export async function GET(request: NextRequest) {
  const auth = await requireAdminSession(request);
  if (!auth.ok) return auth.response;

  const logger = startRequestLogger("/api/jobs", auth.session.company_id);
  const jobs = await listRecentBackgroundJobs(auth.session.company_id, 20);
  logger.info("Listed recent background jobs", { count: jobs.length });
  return NextResponse.json({ jobs });
}

export async function POST(request: NextRequest) {
  const auth = await requireAdminSession(request);
  if (!auth.ok) return auth.response;

  const logger = startRequestLogger("/api/jobs", auth.session.company_id);
  try {
    const body = (await request.json().catch(() => null)) as {
      job_type?: unknown;
      payload?: unknown;
    } | null;

    const jobType =
      body?.job_type === "excel_export" ||
      body?.job_type === "stock_point_notification"
        ? (body.job_type as BackgroundJobType)
        : null;

    if (!jobType) {
      return NextResponse.json(
        { error: "Invalid job_type. Expected excel_export or stock_point_notification." },
        { status: 400 }
      );
    }

    const payload =
      body?.payload && typeof body.payload === "object" && !Array.isArray(body.payload)
        ? (body.payload as Record<string, unknown>)
        : {};

    const job = await enqueueBackgroundJob({
      companyId: auth.session.company_id,
      createdBy: auth.session.id,
      jobType,
      payload,
    });

    logger.info("Enqueued background job", { job_id: job.id, job_type: jobType });
    return NextResponse.json(
      { job_id: job.id, status: job.status, job },
      { status: 202 }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to enqueue job.";
    logger.error(msg, "JOB_ENQUEUE_ERROR");
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
