/**
 * Zero-dependency client-side photo proof compression for budget Android phones.
 * Uses a safe fallback chain:
 *   1. createImageBitmap(file) -> <canvas> JPEG compress
 *   2. FileReader (data URL) + HTMLImageElement -> <canvas> JPEG compress
 *   3. Direct upload fallback for valid JPEG/PNG/WebP <= 2 MB; clear error otherwise.
 */

const DIRECT_ALLOWED_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);
const MAX_DIRECT_BYTES = 2 * 1024 * 1024;

function drawSourceToJpegBlob(
  source: CanvasImageSource,
  width: number,
  height: number,
  maxDimension: number,
  quality: number
): Promise<Blob | null> {
  const safeW = Math.max(1, width || 1);
  const safeH = Math.max(1, height || 1);
  const scale = Math.min(1, maxDimension / Math.max(safeW, safeH));
  const targetW = Math.max(1, Math.round(safeW * scale));
  const targetH = Math.max(1, Math.round(safeH * scale));

  const canvas = document.createElement("canvas");
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext("2d");
  if (!ctx) return Promise.resolve(null);

  ctx.drawImage(source, 0, 0, targetW, targetH);
  return new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), "image/jpeg", quality)
  );
}

function readAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("FileReader returned non-string result."));
    };
    reader.onerror = () => reject(new Error("Could not read image file."));
    reader.readAsDataURL(file);
  });
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("HTMLImageElement decode failed."));
    img.src = src;
  });
}

export async function compressPhotoProof(
  file: File,
  options: { maxDimension?: number; quality?: number } = {}
): Promise<Blob> {
  const maxDimension = options.maxDimension ?? 1280;
  const quality = options.quality ?? 0.72;

  if (typeof window === "undefined" || typeof document === "undefined") {
    return file;
  }

  // Attempt 1: createImageBitmap
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      try {
        const blob = await drawSourceToJpegBlob(
          bitmap,
          bitmap.width,
          bitmap.height,
          maxDimension,
          quality
        );
        if (blob) return blob;
      } finally {
        bitmap.close();
      }
    } catch {
      // Proceed to Attempt 2
    }
  }

  // Attempt 2: FileReader -> HTMLImageElement
  try {
    const dataUrl = await readAsDataUrl(file);
    const img = await loadHtmlImage(dataUrl);
    const blob = await drawSourceToJpegBlob(
      img,
      img.naturalWidth,
      img.naturalHeight,
      maxDimension,
      quality
    );
    if (blob) return blob;
  } catch {
    // Proceed to Attempt 3
  }

  // Attempt 3: Direct fallback for supported JPEG/PNG/WebP within 2 MB limit
  const mime = String(file.type ?? "").toLowerCase();
  if (DIRECT_ALLOWED_TYPES.has(mime) && file.size > 0 && file.size <= MAX_DIRECT_BYTES) {
    return file;
  }

  const label = file.name || "selected image";
  const formatLabel = mime || "unknown format";
  if (mime.includes("heic") || mime.includes("heif")) {
    throw new Error(
      `Unsupported image format "${formatLabel}" for "${label}". Please convert to JPEG, PNG, or WebP.`
    );
  }
  throw new Error(
    `Could not decode "${label}" (${formatLabel}). Please select a valid JPEG, PNG, or WebP photo (max 2 MB if uncompressed).`
  );
}
