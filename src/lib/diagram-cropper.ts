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

interface InkBand {
  y0: number;
  y1: number;
  height: number;
}

/** Finds contiguous vertical bands of non-white ink separated by clean white gaps. */
function findHorizontalInkBands(
  data: Uint8ClampedArray,
  w: number,
  sx: number,
  ex: number,
  sy: number,
  ey: number,
  minGapPx: number
): InkBand[] {
  const bands: InkBand[] = [];
  let inBand = false;
  let bandStart = sy;
  let whiteRun = 0;
  let lastInkY = sy;

  for (let y = sy; y < ey; y++) {
    const has = rowHasInk(data, w, sx, ex, y);
    if (has) {
      if (!inBand) {
        inBand = true;
        bandStart = y;
      }
      whiteRun = 0;
      lastInkY = y;
    } else if (inBand) {
      whiteRun++;
      if (whiteRun >= minGapPx) {
        bands.push({ y0: bandStart, y1: lastInkY + 1, height: lastInkY + 1 - bandStart });
        inBand = false;
        whiteRun = 0;
      }
    }
  }
  if (inBand) {
    bands.push({ y0: bandStart, y1: lastInkY + 1, height: lastInkY + 1 - bandStart });
  }
  return bands;
}

/**
 * Strips detached thin/single-line text bands (like "orrect truth table of the given logic circuit.")
 * from the very top or bottom of a diagram region when separated by a clean white gap from a much
 * taller main figure body.
 */
function stripDetachedTextBands(
  data: Uint8ClampedArray,
  w: number,
  sx: number,
  ex: number,
  sy: number,
  ey: number
): { sy: number; ey: number } {
  const totalH = ey - sy;
  if (totalH < 80) return { sy, ey };

  const minGapPx = Math.max(7, Math.round(totalH * 0.03));
  const bands = findHorizontalInkBands(data, w, sx, ex, sy, ey, minGapPx);
  if (bands.length < 2) return { sy, ey };

  // Find the tallest band (assumed to be the actual diagram/circuit/graph)
  let mainIdx = 0;
  for (let i = 1; i < bands.length; i++) {
    if (bands[i].height > bands[mainIdx].height) mainIdx = i;
  }
  const mainBand = bands[mainIdx];
  if (mainBand.height < totalH * 0.32) return { sy, ey };

  let nextSy = sy;
  let nextEy = ey;

  // Drop stray top band(s) above main figure if each looks like a line of text/sliver
  // (e.g. a cropped serif question line ~15-65px tall, separated cleanly from the figure below)
  const maxTextBandH = Math.max(24, Math.min(90, Math.round(totalH * 0.3)));
  let startBandIdx = 0;
  while (startBandIdx < mainIdx) {
    const b = bands[startBandIdx];
    const gapToNext = bands[startBandIdx + 1].y0 - b.y1;
    const isTextLike = b.height <= maxTextBandH && b.height < mainBand.height * 0.6 && gapToNext >= minGapPx;
    if (isTextLike) {
      startBandIdx++;
    } else {
      break;
    }
  }
  if (startBandIdx > 0) {
    nextSy = bands[startBandIdx].y0;
  }

  // Drop stray bottom band(s) below main figure (e.g. leaked option header / caption sliver)
  let endBandIdx = bands.length - 1;
  while (endBandIdx > mainIdx) {
    const b = bands[endBandIdx];
    const gapToPrev = b.y0 - bands[endBandIdx - 1].y1;
    const isTextLike = b.height <= maxTextBandH && b.height < mainBand.height * 0.6 && gapToPrev >= minGapPx;
    if (isTextLike) {
      endBandIdx--;
    } else {
      break;
    }
  }
  if (endBandIdx < bands.length - 1) {
    nextEy = bands[endBandIdx].y1;
  }

  return { sy: nextSy, ey: nextEy };
}

/**
 * 1-tap auto-cleanup for an already-saved diagram image: removes detached leaked text
 * line(s) from the top/bottom and normalizes white padding cleanly.
 */
export async function stripTextBandsFromImageUrl(imageUrl: string): Promise<Blob | null> {
  if (!imageUrl) return null;
  const img = await loadImageElement(imageUrl);
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  if (w < 20 || h < 20) return null;

  let sx = 0;
  let sy = 0;
  let ex = w;
  let ey = h;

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

      while (sy < ey - 20 && !rowHasInk(data, w, sx, ex, sy)) sy++;
      while (ey > sy + 20 && !rowHasInk(data, w, sx, ex, ey - 1)) ey--;

      const stripped = stripDetachedTextBands(data, w, sx, ex, sy, ey);
      sy = stripped.sy;
      ey = stripped.ey;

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
    return null;
  }

  return renderSliceToPng(img, sx, sy, Math.max(16, ex - sx), Math.max(16, ey - sy));
}

/**
 * Crops a normalized [ymin, xmin, ymax, xmax] (0..1000) diagram/figure region
 * out of a rendered question image as a crisp lossless PNG Blob.
 *
 * Automatically:
 * 1. Uses tight vertical pre-padding so the box never jumps up into the question text line.
 * 2. Expands outward up to 6% on sides where a diagram wire/stroke is actually sliced.
 * 3. Strips detached top/bottom text lines (e.g. "orrect truth table...") separated by a white gap.
 * 4. Adds clean uniform white padding so labels (A, B, Y, axes) never hug the frame.
 */
export async function cropDiagramFromImageUrl(
  imageUrl: string,
  box: [number, number, number, number],
  paddingRatio = 0.018
): Promise<Blob | null> {
  if (!imageUrl) return null;
  const img = await loadImageElement(imageUrl);
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  if (w < 10 || h < 10) return null;

  const [ymin, xmin, ymax, xmax] = box;
  const rawPadX = Math.round(w * paddingRatio);
  // Keep vertical pre-pad very tight (0.6%) so we don't accidentally touch the question text line above!
  const rawPadY = Math.round(h * 0.006);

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

      // 1. Expand edges outward ONLY if diagram lines/gates/labels/structures are sliced right at the cut border.
      // Bottom allows up to 45% expansion so a sliced 2nd row of chemical structures (IV, V, VI) is captured completely!
      const maxExpandBottom = Math.min(Math.round(h * 0.45), Math.max(0, h - ey));
      const maxExpandX = Math.min(Math.round(w * 0.08), 90);
      const cleanGap = 8;

      // Expand bottom (e.g. bottom wire of logic gates, x-axis tick labels "1 2 3 4 5", "V (m³)", row-2 compounds (IV)-(VI))
      if (ey < h && rowHasInk(data, w, sx, ex, Math.min(h - 1, ey - 1))) {
        let whiteRun = 0;
        const limit = Math.min(h - 1, ey + maxExpandBottom);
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
      // Expand top ONLY if ink is genuinely touching the exact cut line (never jump over a gap into text!)
      if (sy > 0 && rowHasInk(data, w, sx, ex, sy) && rowHasInk(data, w, sx, ex, Math.max(0, sy - 1))) {
        let whiteRun = 0;
        const limit = Math.max(0, sy - Math.min(Math.round(h * 0.04), 45));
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
      if (sx > 0 && colHasInk(data, w, sx, sy, ey) && colHasInk(data, w, Math.max(0, sx - 1), sy, ey)) {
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
      if (ex < w && colHasInk(data, w, Math.min(w - 1, ex - 1), sy, ey) && colHasInk(data, w, Math.min(w - 1, ex), sy, ey)) {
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

      // 2. Strip any detached leaked question text line(s) at top/bottom!
      const stripped = stripDetachedTextBands(data, w, sx, ex, sy, ey);
      sy = stripped.sy;
      ey = stripped.ey;

      // 3. Tight white-margin normalize with clean 12px breathing room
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
