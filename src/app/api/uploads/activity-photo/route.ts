import { NextResponse, type NextRequest } from "next/server";
import { generateIdempotencyKey } from "@/lib/idempotency";
import { requireVerifiedSession } from "@/lib/serverAuth";
import { startRequestLogger } from "@/lib/serverLogger";
import { getSupabaseAdminClient } from "@/lib/supabaseAdmin";

const MAX_FILE_BYTES = 2 * 1024 * 1024; // 2 MB
const ALLOWED_TYPES = new Map<string, string>([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
]);
const BUCKET_NAME = "activity-proofs";

/**
 * POST /api/uploads/activity-photo
 * Authenticated, tenant-scoped multipart image upload stored in private
 * Supabase Storage bucket `activity-proofs`.
 */
export async function POST(request: NextRequest) {
  const auth = await requireVerifiedSession(request);
  if (!auth.ok) return auth.response;

  const companyId = auth.session.company_id;
  const empId = auth.session.id;
  const logger = startRequestLogger("/api/uploads/activity-photo", companyId);

  try {
    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof Blob)) {
      return NextResponse.json(
        { error: "Missing image file field 'file'." },
        { status: 400 }
      );
    }

    const ext = ALLOWED_TYPES.get(file.type);
    if (!ext) {
      return NextResponse.json(
        { error: "Only JPEG, PNG, or WebP images are allowed." },
        { status: 400 }
      );
    }

    if (file.size <= 0 || file.size > MAX_FILE_BYTES) {
      return NextResponse.json(
        { error: "Image must be between 1 byte and 2 MB." },
        { status: 400 }
      );
    }

    const storagePath = `${companyId}/${empId}/${generateIdempotencyKey()}.${ext}`;
    const bytes = new Uint8Array(await file.arrayBuffer());

    const supabase = getSupabaseAdminClient();
    const { error: uploadErr } = await supabase.storage
      .from(BUCKET_NAME)
      .upload(storagePath, bytes, {
        contentType: file.type,
        upsert: false,
      });

    if (uploadErr) {
      logger.error(uploadErr.message, "PHOTO_UPLOAD_ERR");
      return NextResponse.json(
        {
          error: `Photo upload failed: ${uploadErr.message}. Ensure bucket '${BUCKET_NAME}' exists (run supabase/step1_technical_readiness.sql).`,
        },
        { status: 500 }
      );
    }

    const signed = await supabase.storage
      .from(BUCKET_NAME)
      .createSignedUrl(storagePath, 60 * 60 * 24 * 7);

    logger.info("Uploaded activity photo proof", { size_bytes: file.size });
    return NextResponse.json(
      {
        path: storagePath,
        signedUrl: signed.data?.signedUrl ?? null,
      },
      { status: 201 }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to upload photo.";
    logger.error(msg, "PHOTO_UPLOAD_EXC");
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
