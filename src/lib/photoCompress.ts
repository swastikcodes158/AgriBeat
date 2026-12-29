/**
 * Zero-dependency client-side photo proof compression for budget Android phones.
 * Resizes images so the longest edge is <= `maxDimension` (default 1280px)
 * and encodes as JPEG (`quality = 0.72`, typically 80–180 KB).
 */
export async function compressPhotoProof(
  file: File,
  options: { maxDimension?: number; quality?: number } = {}
): Promise<Blob> {
  const maxDimension = options.maxDimension ?? 1280;
  const quality = options.quality ?? 0.72;

  if (typeof window === "undefined" || typeof document === "undefined") {
    return file;
  }

  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not decode selected image."));
      el.src = bitmapUrl;
    });

    const scale = Math.min(
      1,
      maxDimension / Math.max(img.naturalWidth || 1, img.naturalHeight || 1)
    );
    const targetW = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
    const targetH = Math.max(1, Math.round((img.naturalHeight || 1) * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;

    ctx.drawImage(img, 0, 0, targetW, targetH);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), "image/jpeg", quality)
    );
    return blob ?? file;
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}
