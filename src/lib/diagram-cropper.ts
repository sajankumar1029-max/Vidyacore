"use client";

/**
 * Crops a normalized [ymin, xmin, ymax, xmax] (0..1000) diagram/figure region
 * out of a rendered question image as a crisp lossless PNG Blob.
 */
export async function cropDiagramFromImageUrl(
  imageUrl: string,
  box: [number, number, number, number],
  paddingRatio = 0.02
): Promise<Blob | null> {
  if (!imageUrl) return null;
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = "anonymous";
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("Could not load question image for diagram crop."));
    el.src = imageUrl;
  });

  const w = img.naturalWidth;
  const h = img.naturalHeight;
  if (w < 10 || h < 10) return null;

  const [ymin, xmin, ymax, xmax] = box;
  const padX = Math.round(w * paddingRatio);
  const padY = Math.round(h * paddingRatio);

  const sx = Math.max(0, Math.floor((xmin / 1000) * w) - padX);
  const sy = Math.max(0, Math.floor((ymin / 1000) * h) - padY);
  const ex = Math.min(w, Math.ceil((xmax / 1000) * w) + padX);
  const ey = Math.min(h, Math.ceil((ymax / 1000) * h) + padY);
  const sw = Math.max(16, ex - sx);
  const sh = Math.max(16, ey - sy);

  const canvas = document.createElement("canvas");
  canvas.width = sw;
  canvas.height = sh;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, sw, sh);
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);

  return new Promise<Blob | null>((resolve) => {
    canvas.toBlob((blob) => {
      canvas.width = 1;
      canvas.height = 1;
      resolve(blob);
    }, "image/png");
  });
}
