"use client";

/**
 * Helper to check whether a pixel at (x, y) contains visible non-white ink.
 */
function isInkPixel(
  data: Uint8ClampedArray,
  w: number,
  x: number,
  y: number,
  threshold = 220
): boolean {
  const i = (y * w + x) * 4;
  return data[i + 3] > 28 && (data[i] < threshold || data[i + 1] < threshold || data[i + 2] < threshold);
}

/**
 * Removes faint colored coaching-PDF watermarks (light blue/cyan logos, pale yellow stars,
 * pink/green stamps) and light-gray background watermarks to pure #FFFFFF while keeping:
 * - ALL black/charcoal lines, text, thin chemical bonds, '+' charges, rings & arrows crisp
 * - Smooth anti-aliased edge pixels touching dark strokes
 * - Bold saturated colored curves (e.g. dark red, blue, or green graph lines)
 */
export function removeWatermarkBackgroundInPlace(
  data: Uint8ClampedArray,
  w: number,
  h: number
): void {
  const total = w * h;
  if (total === 0) return;

  // Pass 1: mark definite real ink (dark strokes OR bold saturated colored graph lines)
  const strongInk = new Uint8Array(total);
  for (let p = 0; p < total; p++) {
    const i = p * 4;
    const a = data[i + 3];
    if (a <= 40) continue;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const maxC = r > g ? (r > b ? r : b) : (g > b ? g : b);
    const minC = r < g ? (r < b ? r : b) : (g < b ? g : b);
    const chroma = maxC - minC;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    if (lum < 142 || (chroma >= 42 && minC < 125)) {
      strongInk[p] = 1;
    }
  }

  const nearStrongInk = (x: number, y: number, radius = 2): boolean => {
    const y0 = y - radius > 0 ? y - radius : 0;
    const y1 = y + radius < h ? y + radius : h - 1;
    const x0 = x - radius > 0 ? x - radius : 0;
    const x1 = x + radius < w ? x + radius : w - 1;
    for (let ny = y0; ny <= y1; ny++) {
      const rowOff = ny * w;
      for (let nx = x0; nx <= x1; nx++) {
        if (strongInk[rowOff + nx]) return true;
      }
    }
    return false;
  };

  // Pass 2: whiten pastel/tinted watermarks, faint gray watermarks, and off-white paper tint
  for (let y = 0; y < h; y++) {
    const rowOff = y * w;
    for (let x = 0; x < w; x++) {
      const p = rowOff + x;
      const i = p * 4;
      const a = data[i + 3];
      if (a < 20) {
        data[i] = 255;
        data[i + 1] = 255;
        data[i + 2] = 255;
        data[i + 3] = 255;
        continue;
      }
      if (strongInk[p]) continue;

      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const maxC = r > g ? (r > b ? r : b) : (g > b ? g : b);
      const minC = r < g ? (r < b ? r : b) : (g < b ? g : b);
      const chroma = maxC - minC;
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;

      // Near-white paper background
      if (lum >= 242 && chroma <= 20) {
        data[i] = 255;
        data[i + 1] = 255;
        data[i + 2] = 255;
        data[i + 3] = 255;
        continue;
      }

      // Faint tinted/pastel watermark (cyan/blue coaching logo, pale yellow stars, pink/green stamps)
      const isPastelWatermark =
        (minC >= 140 && lum >= 175 && chroma >= 12) ||
        (minC >= 120 && lum >= 192 && chroma >= 15) ||
        (maxC >= 225 && minC >= 155 && lum >= 205 && chroma >= 8) ||
        (r >= 220 && g >= 210 && b >= 145 && lum >= 212);

      if (isPastelWatermark) {
        if (lum < 210 && nearStrongInk(x, y, 2)) {
          // Neutralize colored halo on anti-aliased edge of a black stroke crossing a watermark
          const v = Math.min(248, Math.max(145, Math.round(lum + (lum - 140) * 0.55)));
          data[i] = v;
          data[i + 1] = v;
          data[i + 2] = v;
          data[i + 3] = 255;
        } else {
          data[i] = 255;
          data[i + 1] = 255;
          data[i + 2] = 255;
          data[i + 3] = 255;
        }
        continue;
      }

      // Faint neutral gray watermark or paper grain not touching any real stroke
      if ((chroma < 12 && lum >= 175) || lum >= 232) {
        if (!nearStrongInk(x, y, 2)) {
          data[i] = 255;
          data[i + 1] = 255;
          data[i + 2] = 255;
          data[i + 3] = 255;
        }
      }
    }
  }
}

/** Applies watermark/background removal directly onto a 2D canvas context. */
export function cleanCanvasBackground(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number
): void {
  if (w < 4 || h < 4) return;
  try {
    const imgData = ctx.getImageData(0, 0, w, h);
    removeWatermarkBackgroundInPlace(imgData.data, w, h);
    ctx.putImageData(imgData, 0, 0);
  } catch {
    // Ignore CORS-tainted canvases safely
  }
}

function rowHasInk(data: Uint8ClampedArray, w: number, x0: number, x1: number, y: number): boolean {
  const step = Math.max(1, Math.floor((x1 - x0) / 240));
  for (let x = x0; x < x1; x += step) {
    if (isInkPixel(data, w, x, y)) return true;
  }
  return false;
}

function rowInkFraction(data: Uint8ClampedArray, w: number, x0: number, x1: number, y: number): number {
  const step = Math.max(1, Math.floor((x1 - x0) / 200));
  let hits = 0;
  let total = 0;
  for (let x = x0; x < x1; x += step) {
    total++;
    if (isInkPixel(data, w, x, y, 190)) hits++;
  }
  return total > 0 ? hits / total : 0;
}

function colHasInk(data: Uint8ClampedArray, w: number, x: number, y0: number, y1: number): boolean {
  const step = Math.max(1, Math.floor((y1 - y0) / 240));
  for (let y = y0; y < y1; y += step) {
    if (isInkPixel(data, w, x, y)) return true;
  }
  return false;
}

/** Measures horizontal coverage (0..1) of ink across a band so tiny '+' charges are never treated as text lines. */
function bandInkSpanRatio(
  data: Uint8ClampedArray,
  w: number,
  sx: number,
  ex: number,
  y0: number,
  y1: number
): number {
  const bw = ex - sx;
  if (bw <= 0) return 0;
  const stepX = Math.max(1, Math.floor(bw / 240));
  const stepY = Math.max(1, Math.floor((y1 - y0) / 24));
  let firstX = -1;
  let lastX = -1;
  for (let x = sx; x < ex; x += stepX) {
    let found = false;
    for (let y = y0; y < y1; y += stepY) {
      if (isInkPixel(data, w, x, y, 200)) {
        found = true;
        break;
      }
    }
    if (found) {
      if (firstX === -1) firstX = x;
      lastX = x;
    }
  }
  if (firstX === -1) return 0;
  return (lastX - firstX) / bw;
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
  sh: number,
  cleanBackground = true
): Promise<Blob | null> {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(16, sw);
  canvas.height = Math.max(16, sh);
  const ctx = canvas.getContext("2d", { willReadFrequently: cleanBackground });
  if (!ctx) return Promise.resolve(null);
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  if (cleanBackground) {
    cleanCanvasBackground(ctx, canvas.width, canvas.height);
  }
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
 * Automatically removes faint watermark/colored backgrounds when cleanBackground is true.
 */
export async function cropExactBoxFromImageUrl(
  imageUrl: string,
  box: [number, number, number, number],
  cleanBackground = true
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
  return renderSliceToPng(img, sx, sy, ex - sx, ey - sy, cleanBackground);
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
 * Strips detached thin/single-line text bands (including sliced question sentences at the very top
 * like "Which one among the following carbocations has the longest half-life?") separated by a
 * clean white gap from the taller main figure body.
 * Never strips narrow symbols like a floating '+' charge or axis arrow tip.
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
  if (totalH < 70) return { sy, ey };

  const minGapPx = Math.max(5, Math.round(totalH * 0.02));
  const bands = findHorizontalInkBands(data, w, sx, ex, sy, ey, minGapPx);
  if (bands.length < 2) return { sy, ey };

  // Find the tallest band (assumed to be the actual diagram/circuit/graph/structures)
  let mainIdx = 0;
  for (let i = 1; i < bands.length; i++) {
    if (bands[i].height > bands[mainIdx].height) mainIdx = i;
  }
  const mainBand = bands[mainIdx];
  if (mainBand.height < totalH * 0.28) return { sy, ey };

  let nextSy = sy;
  let nextEy = ey;

  const maxTextBandH = Math.max(28, Math.min(92, Math.round(totalH * 0.3)));
  const strongGapPx = Math.max(7, Math.round(totalH * 0.028));

  // Drop stray/clipped top band(s) above main figure
  let startBandIdx = 0;
  while (startBandIdx < mainIdx) {
    const b = bands[startBandIdx];
    const gapToNext = bands[startBandIdx + 1].y0 - b.y1;
    const span = bandInkSpanRatio(data, w, sx, ex, b.y0, b.y1);
    const touchesTopEdge = b.y0 <= sy + 6;
    const isClippedTopLine =
      touchesTopEdge &&
      b.height <= Math.min(72, Math.round(totalH * 0.22)) &&
      b.height < mainBand.height * 0.55 &&
      gapToNext >= minGapPx &&
      span >= 0.22;
    const isDetachedTextLine =
      b.height <= maxTextBandH &&
      b.height < mainBand.height * 0.6 &&
      gapToNext >= strongGapPx &&
      span >= 0.16;
    if (isClippedTopLine || isDetachedTextLine) {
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
    const span = bandInkSpanRatio(data, w, sx, ex, b.y0, b.y1);
    const isTextLike =
      b.height <= maxTextBandH &&
      b.height < mainBand.height * 0.6 &&
      gapToPrev >= strongGapPx &&
      span >= 0.18;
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
 * 1-tap auto-cleanup for an already-saved diagram image: removes faint colored/gray watermark
 * backgrounds to pure #FFFFFF, strips detached/clipped leaked text line(s) from the top/bottom,
 * and normalizes white padding cleanly.
 */
export async function stripTextBandsFromImageUrl(
  imageUrl: string,
  cleanBackground = true
): Promise<Blob | null> {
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
      const imgData = wctx.getImageData(0, 0, w, h);
      const data = imgData.data;

      if (cleanBackground) {
        removeWatermarkBackgroundInPlace(data, w, h);
      }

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

      // Render directly from cleaned buffer so background stays pure white
      const out = document.createElement("canvas");
      const outW = Math.max(16, ex - sx);
      const outH = Math.max(16, ey - sy);
      out.width = outW;
      out.height = outH;
      const octx = out.getContext("2d");
      if (octx) {
        wctx.putImageData(imgData, 0, 0);
        octx.fillStyle = "#FFFFFF";
        octx.fillRect(0, 0, outW, outH);
        octx.drawImage(work, sx, sy, outW, outH, 0, 0, outW, outH);
        work.width = 1;
        work.height = 1;
        return await new Promise<Blob | null>((resolve) => {
          out.toBlob((blob) => {
            out.width = 1;
            out.height = 1;
            resolve(blob);
          }, "image/png");
        });
      }

      work.width = 1;
      work.height = 1;
    }
  } catch {
    return null;
  }

  return renderSliceToPng(img, sx, sy, Math.max(16, ex - sx), Math.max(16, ey - sy), cleanBackground);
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
  paddingRatio = 0.018,
  cleanBackground = true
): Promise<Blob | null> {
  if (!imageUrl) return null;
  const img = await loadImageElement(imageUrl);
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  if (w < 10 || h < 10) return null;

  const [ymin, xmin, ymax, xmax] = box;
  const rawPadX = Math.round(w * paddingRatio);
  // Keep vertical pre-pad ultra tight (0.3%) so we never accidentally touch the question text line above!
  const rawPadY = Math.round(h * 0.003);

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
      const imgData = wctx.getImageData(0, 0, w, h);
      const data = imgData.data;

      // 0. Remove coaching PDF watermarks & faint colored/gray background FIRST so watermarks
      // NEVER bridge text lines into the diagram and NEVER appear in the saved crop!
      if (cleanBackground) {
        removeWatermarkBackgroundInPlace(data, w, h);
      }

      // 1. Expand edges outward ONLY if real dark diagram lines/gates/labels/structures are sliced right at the cut border.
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
      // Expand top ONLY if a NARROW stroke (ring apex, wire, arrow, '+') genuinely crosses the cut line —
      // NEVER climb upward into a wide horizontal line of question text!
      if (
        sy > 0 &&
        rowHasInk(data, w, sx, ex, sy) &&
        rowHasInk(data, w, sx, ex, Math.max(0, sy - 1)) &&
        rowInkFraction(data, w, sx, ex, sy) < 0.22
      ) {
        let whiteRun = 0;
        const limit = Math.max(0, sy - Math.min(Math.round(h * 0.03), 32));
        for (let y = sy - 1; y >= limit; y--) {
          if (rowHasInk(data, w, sx, ex, y)) {
            // Abort upward climb immediately if we hit a dense full-width text line
            if (rowInkFraction(data, w, sx, ex, y) >= 0.24) break;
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

      // 2. Strip any detached or clipped leaked question text line(s) at top/bottom!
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

      // Export directly from the watermark-cleaned buffer for pure crisp #FFFFFF background
      const out = document.createElement("canvas");
      const outW = Math.max(16, ex - sx);
      const outH = Math.max(16, ey - sy);
      out.width = outW;
      out.height = outH;
      const octx = out.getContext("2d");
      if (octx) {
        wctx.putImageData(imgData, 0, 0);
        octx.fillStyle = "#FFFFFF";
        octx.fillRect(0, 0, outW, outH);
        octx.drawImage(work, sx, sy, outW, outH, 0, 0, outW, outH);
        work.width = 1;
        work.height = 1;
        return await new Promise<Blob | null>((resolve) => {
          out.toBlob((blob) => {
            out.width = 1;
            out.height = 1;
            resolve(blob);
          }, "image/png");
        });
      }

      work.width = 1;
      work.height = 1;
    }
  } catch {
    // Fallback to raw padded coordinates safely
  }

  return renderSliceToPng(img, sx, sy, Math.max(16, ex - sx), Math.max(16, ey - sy), cleanBackground);
}
