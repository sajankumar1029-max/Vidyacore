"use client";

/**
 * Shared client-side PDF.js v6 loader and high-fidelity lossless renderer.
 *
 * Ensures CMaps (Adobe/CID/CJK/custom), standard Symbol/Dingbats/Serif/Sans fonts,
 * WASM decoders (OpenJPEG, JBIG2, QCMS), ICC color profiles, system fonts, and XFA
 * are all properly configured so mathematical symbols, matrices, integrals, vectors,
 * Devanagari/Hindi glyphs, and embedded diagrams render identically to the printed PDF.
 */

// Safe ceiling for iPad Safari canvas memory (~11.5M px) while keeping razor-sharp output
const MAX_CANVAS_AREA = 11_500_000;
const TARGET_PAGE_WIDTH_PX = 2150;
// Keep individual uploads comfortably below Vercel's 4.5 MB serverless body limit
const MAX_LOSSLESS_PNG_BYTES = 3_500_000;

export async function loadPdfDocument(data: Uint8Array) {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

  const loadingTask = pdfjs.getDocument({
    data,
    cMapUrl: "/pdfjs/cmaps/",
    cMapPacked: true,
    standardFontDataUrl: "/pdfjs/standard_fonts/",
    wasmUrl: "/pdfjs/wasm/",
    iccUrl: "/pdfjs/iccs/",
    useSystemFonts: true,
    enableXfa: true,
    verbosity: pdfjs.VerbosityLevel.ERRORS,
  });

  const doc = await loadingTask.promise;
  return {
    pdfjs,
    doc,
    destroy: () => loadingTask.destroy().catch(() => {}),
  };
}

/**
 * Computes a high-DPI render scale targeting ~2150px wide so thin fraction bars,
 * minus signs, superscripts/subscripts, dots, and Hindi matras stay razor sharp,
 * while clamping safely inside iPad Safari's canvas area limit.
 */
export function getPdfRenderScale(baseWidth: number, baseHeight: number): number {
  const safeW = Math.max(1, baseWidth);
  const safeH = Math.max(1, baseHeight);
  let scale = Math.min(3.2, Math.max(1.8, TARGET_PAGE_WIDTH_PX / safeW));
  const area = safeW * safeH * scale * scale;
  if (area > MAX_CANVAS_AREA) {
    scale = Math.max(1.2, Math.sqrt(MAX_CANVAS_AREA / (safeW * safeH)));
  }
  return scale;
}

function encodeCanvas(
  canvas: HTMLCanvasElement,
  mimeType: "image/png" | "image/webp",
  quality?: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

/**
 * Encodes a rendered PDF page or question crop as LOSSLESS PNG so thin math lines,
 * equations, and text never blur or distort. Falls back to high-quality WebP (0.94)
 * only when a dense full-page scan produces a PNG larger than 3.5 MB.
 */
export async function canvasToCrispBlob(
  canvas: HTMLCanvasElement
): Promise<{ blob: Blob; ext: "png" | "webp"; previewDataUrl: string }> {
  const pngBlob = await encodeCanvas(canvas, "image/png");
  if (pngBlob && pngBlob.size > 0 && pngBlob.size <= MAX_LOSSLESS_PNG_BYTES) {
    return {
      blob: pngBlob,
      ext: "png",
      previewDataUrl: URL.createObjectURL(pngBlob),
    };
  }

  const webpBlob = await encodeCanvas(canvas, "image/webp", 0.94);
  if (webpBlob && webpBlob.type === "image/webp" && webpBlob.size > 0) {
    // Prefer WebP only if it actually helps stay under the upload limit
    if (!pngBlob || webpBlob.size <= MAX_LOSSLESS_PNG_BYTES || webpBlob.size < pngBlob.size) {
      return {
        blob: webpBlob,
        ext: "webp",
        previewDataUrl: URL.createObjectURL(webpBlob),
      };
    }
  }

  if (pngBlob && pngBlob.size > 0) {
    return {
      blob: pngBlob,
      ext: "png",
      previewDataUrl: URL.createObjectURL(pngBlob),
    };
  }

  throw new Error("Failed to encode PDF page image.");
}

const SAFE_ORIG_PDF_RE = /^[a-zA-Z0-9._-]+\.pdf$/;

/**
 * Safely parses an optional original PDF reference stored in a question imageUrl's
 * query string (`?orig=<uuid>.pdf&page=<N>`). Returns null if absent or invalid.
 */
export function parseOriginalPdfFromUrl(
  url: string
): { origPdfUrl: string; origPdfPageUrl: string; page: number } | null {
  if (!url || url.startsWith("data:") || url.startsWith("blob:")) return null;
  const qIdx = url.indexOf("?");
  if (qIdx === -1) return null;
  const search = url.slice(qIdx + 1).split("#")[0];
  const params = new URLSearchParams(search);
  const orig = params.get("orig") || "";
  if (!SAFE_ORIG_PDF_RE.test(orig)) return null;
  const rawPage = Number(params.get("page") || "1");
  const page = Number.isInteger(rawPage) && rawPage >= 1 && rawPage <= 500 ? rawPage : 1;
  const origPdfUrl = `/api/files/questions/${encodeURIComponent(orig)}`;
  return {
    origPdfUrl,
    origPdfPageUrl: `${origPdfUrl}#page=${page}`,
    page,
  };
}

/**
 * Appends `?orig=<storedName>&page=<pageNumber>` to an uploaded question/page URL
 * so teachers and students can always toggle to the untouched native vector PDF.
 */
export function attachOriginalPdfRef(
  imageUrl: string,
  origStoredName: string | null | undefined,
  pageNumber: number
): string {
  if (
    !origStoredName ||
    !SAFE_ORIG_PDF_RE.test(origStoredName) ||
    !imageUrl ||
    imageUrl.startsWith("data:") ||
    imageUrl.startsWith("blob:")
  ) {
    return imageUrl;
  }
  const sep = imageUrl.includes("?") ? "&" : "?";
  const page = Math.max(1, Math.min(500, Math.floor(pageNumber || 1)));
  return `${imageUrl}${sep}orig=${encodeURIComponent(origStoredName)}&page=${page}`;
}
