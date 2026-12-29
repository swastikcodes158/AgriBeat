import { NextResponse, type NextRequest } from "next/server";
import { requireVerifiedSession } from "@/lib/serverAuth";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";

const BUCKET_NAME = "activity-proofs";
const SIGNED_URL_TTL_SECONDS = 300; // 5 minutes short-lived URL

/**
 * POST /api/uploads/signed-url
 * Generates a short-lived signed URL for a private proof photo.
 * Strictly enforces tenant isolation: path must start with `${session.company_id}/`.
 */
export async function POST(request: NextRequest) {
  const auth = await requireVerifiedSession(request);
  if (!auth.ok) return auth.response;

  try {
    const body = (await request.json().catch(() => null)) as {
      path?: unknown;
    } | null;

    const rawPath = typeof body?.path === "string" ? body.path.trim() : "";
    if (!rawPath) {
      return NextResponse.json(
        { error: "Storage path is required." },
        { status: 400 }
      );
    }

    const expectedPrefix = `${auth.session.company_id}/`;
    if (
      !rawPath.startsWith(expectedPrefix) ||
      rawPath.includes("..") ||
      rawPath.startsWith("http")
    ) {
      return NextResponse.json(
        { error: "Forbidden: Invalid or cross-tenant media path." },
        { status: 403 }
      );
    }

    const supabase = getSupabaseAdminClient();
    const { data, error } = await supabase.storage
      .from(BUCKET_NAME)
      .createSignedUrl(rawPath, SIGNED_URL_TTL_SECONDS);

    if (error || !data?.signedUrl) {
      return NextResponse.json(
        { error: `Failed to sign proof URL: ${error?.message || "Not found"}` },
        { status: 404 }
      );
    }

    return NextResponse.json({
      signedUrl: data.signedUrl,
      expiresIn: SIGNED_URL_TTL_SECONDS,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to generate signed URL.",
      },
      { status: 500 }
    );
  }
}
