"use client";

/**
 * Helper to check whether a pixel at (x, y) contains visible non-white ink.
 */
function isInkPixel(
  data: Uint8ClampedArray,
  w: number,
  x: number,
  y: number,
  threshold = 238
): boolean {
  const i = (y * w + x) * 4;
  return data[i + 3] > 28 && (data[i] < threshold || data[i + 1] < threshold || data[i + 2] < threshold);
}

function rowHasInk(data: Uint8ClampedArray, w: number, x0: number, x1: number, y: number): boolean {
  const step = Math.max(1, Math.floor((x1 - x0) / 240));
  for (let x = x0; x < x1; x += step) {
    if (isInkPixel(data, w, x, y)) return true;
  }
  return false;
}

function colHasInk(data: Uint8ClampedArray, w: number, x: number, y0: number, y1: number): boolean {
  const step = Math.max(1, Math.floor((y1 - y0) / 240));
  for (let y = y0; y < y1; y += step) {
    if (isInkPixel(data, w, x, y)) return true;
  }
  return false;
}

/**
 * Loads an image from a URL into an HTMLImageElement.
 */
function loadImageElement(imageUrl: string): Promise<HTMLImageElement> {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = "anonymous";
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("Could not load question image for diagram crop."));
    el.src = imageUrl;
  });
}

function renderSliceToPng(
  img: HTMLImageElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number
): Promise<Blob | null> {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(16, sw);
  canvas.height = Math.max(16, sh);
  const ctx = canvas.getContext("2d");
  if (!ctx) return Promise.resolve(null);
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  return new Promise<Blob | null>((resolve) => {
    canvas.toBlob((blob) => {
      canvas.width = 1;
      canvas.height = 1;
      resolve(blob);
    }, "image/png");
  });
}

/**
 * Exact manual crop using normalized [ymin, xmin, ymax, xmax] (0..1000) coordinates,
 * without heuristic expansion/trimming. Used by the teacher's Adjust Crop sliders.
 */
export async function cropExactBoxFromImageUrl(
  imageUrl: string,
  box: [number, number, number, number]
): Promise<Blob | null> {
  if (!imageUrl) return null;
  const img = await loadImageElement(imageUrl);
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  if (w < 10 || h < 10) return null;

  const [ymin, xmin, ymax, xmax] = box;
  const sx = Math.max(0, Math.min(w - 16, Math.floor((xmin / 1000) * w)));
  const sy = Math.max(0, Math.min(h - 16, Math.floor((ymin / 1000) * h)));
  const ex = Math.max(sx + 16, Math.min(w, Math.ceil((xmax / 1000) * w)));
  const ey = Math.max(sy + 16, Math.min(h, Math.ceil((ymax / 1000) * h)));
  return renderSliceToPng(img, sx, sy, ex - sx, ey - sy);
}

/**
 * Crops a normalized [ymin, xmin, ymax, xmax] (0..1000) diagram/figure region
 * out of a rendered question image as a crisp lossless PNG Blob.
 *
 * Automatically:
 * 1. Expands outward up to 7% on any side where a diagram wire/stroke is sliced at the cut edge.
 * 2. Trims thin stray text-descender slivers (<= 14px) separated from the main figure by a white gap.
 * 3. Adds clean uniform white padding so labels (A, B, Y, axes) never hug the frame.
 */
export async function cropDiagramFromImageUrl(
  imageUrl: string,
  box: [number, number, number, number],
  paddingRatio = 0.025
): Promise<Blob | null> {
  if (!imageUrl) return null;
  const img = await loadImageElement(imageUrl);
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  if (w < 10 || h < 10) return null;

  const [ymin, xmin, ymax, xmax] = box;
  const rawPadX = Math.round(w * paddingRatio);
  const rawPadY = Math.round(h * paddingRatio);

  let sx = Math.max(0, Math.floor((xmin / 1000) * w) - rawPadX);
  let sy = Math.max(0, Math.floor((ymin / 1000) * h) - rawPadY);
  let ex = Math.min(w, Math.ceil((xmax / 1000) * w) + rawPadX);
  let ey = Math.min(h, Math.ceil((ymax / 1000) * h) + rawPadY);

  try {
    const work = document.createElement("canvas");
    work.width = w;
    work.height = h;
    const wctx = work.getContext("2d", { willReadFrequently: true });
    if (wctx) {
      wctx.fillStyle = "#FFFFFF";
      wctx.fillRect(0, 0, w, h);
      wctx.drawImage(img, 0, 0);
      const data = wctx.getImageData(0, 0, w, h).data;

      // 1. Expand edges outward if diagram lines/gates/labels were sliced off at the border
      const maxExpandY = Math.min(Math.round(h * 0.08), 90);
      const maxExpandX = Math.min(Math.round(w * 0.07), 80);
      const cleanGap = 5;

      // Expand bottom (most common clipping case, e.g. bottom wire of logic gates)
      if (ey < h && rowHasInk(data, w, sx, ex, Math.min(h - 1, ey))) {
        let whiteRun = 0;
        const limit = Math.min(h - 1, ey + maxExpandY);
        for (let y = ey; y <= limit; y++) {
          if (rowHasInk(data, w, sx, ex, y)) {
            whiteRun = 0;
            ey = y + 1;
          } else {
            whiteRun++;
            if (whiteRun >= cleanGap) break;
          }
        }
      }
      // Expand top
      if (sy > 0 && rowHasInk(data, w, sx, ex, Math.max(0, sy - 1))) {
        let whiteRun = 0;
        const limit = Math.max(0, sy - maxExpandY);
        for (let y = sy - 1; y >= limit; y--) {
          if (rowHasInk(data, w, sx, ex, y)) {
            whiteRun = 0;
            sy = y;
          } else {
            whiteRun++;
            if (whiteRun >= cleanGap) break;
          }
        }
      }
      // Expand left
      if (sx > 0 && colHasInk(data, w, Math.max(0, sx - 1), sy, ey)) {
        let whiteRun = 0;
        const limit = Math.max(0, sx - maxExpandX);
        for (let x = sx - 1; x >= limit; x--) {
          if (colHasInk(data, w, x, sy, ey)) {
            whiteRun = 0;
            sx = x;
          } else {
            whiteRun++;
            if (whiteRun >= cleanGap) break;
          }
        }
      }
      // Expand right
      if (ex < w && colHasInk(data, w, Math.min(w - 1, ex), sy, ey)) {
        let whiteRun = 0;
        const limit = Math.min(w - 1, ex + maxExpandX);
        for (let x = ex; x <= limit; x++) {
          if (colHasInk(data, w, x, sy, ey)) {
            whiteRun = 0;
            ex = x + 1;
          } else {
            whiteRun++;
            if (whiteRun >= cleanGap) break;
          }
        }
      }

      // 2. Trim thin stray text-descender slivers at top/bottom separated by a clear white gap
      const curH = ey - sy;
      const maxSliver = Math.min(Math.round(curH * 0.08), 18);
      const minGap = Math.max(6, Math.round(curH * 0.03));

      // Top sliver trim (e.g. clipped bottoms of "circuit." letters)
      let firstInkEnd = -1;
      for (let y = sy; y < Math.min(ey, sy + maxSliver); y++) {
        if (rowHasInk(data, w, sx, ex, y)) firstInkEnd = y;
      }
      if (firstInkEnd >= sy) {
        let gapLen = 0;
        for (let y = firstInkEnd + 1; y < Math.min(ey, firstInkEnd + 1 + minGap + 6); y++) {
          if (!rowHasInk(data, w, sx, ex, y)) gapLen++;
          else break;
        }
        if (gapLen >= minGap && firstInkEnd + 1 + gapLen < ey - 24) {
          sy = firstInkEnd + gapLen;
        }
      }

      // Bottom sliver trim
      let lastInkStart = -1;
      for (let y = ey - 1; y >= Math.max(sy, ey - maxSliver); y--) {
        if (rowHasInk(data, w, sx, ex, y)) lastInkStart = y;
      }
      if (lastInkStart >= 0 && lastInkStart <= ey - 1) {
        let gapLen = 0;
        for (let y = lastInkStart - 1; y >= Math.max(sy, lastInkStart - 1 - minGap - 6); y--) {
          if (!rowHasInk(data, w, sx, ex, y)) gapLen++;
          else break;
        }
        if (gapLen >= minGap && lastInkStart - gapLen > sy + 24) {
          ey = lastInkStart - gapLen;
        }
      }

      // 3. Tight white-margin normalize with clean 10px breathing room
      while (sy < ey - 20 && !rowHasInk(data, w, sx, ex, sy)) sy++;
      while (ey > sy + 20 && !rowHasInk(data, w, sx, ex, ey - 1)) ey--;
      while (sx < ex - 20 && !colHasInk(data, w, sx, sy, ey)) sx++;
      while (ex > sx + 20 && !colHasInk(data, w, ex - 1, sy, ey)) ex--;

      const finalPad = 12;
      sx = Math.max(0, sx - finalPad);
      sy = Math.max(0, sy - finalPad);
      ex = Math.min(w, ex + finalPad);
      ey = Math.min(h, ey + finalPad);

      work.width = 1;
      work.height = 1;
    }
  } catch {
    // Fallback to raw padded coordinates safely
  }

  return renderSliceToPng(img, sx, sy, Math.max(16, ex - sx), Math.max(16, ey - sy));
}
