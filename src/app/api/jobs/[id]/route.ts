import { NextResponse, type NextRequest } from "next/server";
import { getBackgroundJobStatus } from "@/lib/jobQueue";
import { requireAdminSession } from "@/lib/serverAuth";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminSession(request);
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!id) {
    return NextResponse.json({ error: "Job id is required." }, { status: 400 });
  }

  const job = await getBackgroundJobStatus(auth.session.company_id, id);
  if (!job) {
    return NextResponse.json({ error: "Job not found." }, { status: 404 });
  }

  return NextResponse.json({ job });
}
