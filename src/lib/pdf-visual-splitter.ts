"use client";

import {
  applyAnswerKeyEntry,
  detectSectionQuestionType,
  detectSectionSubject,
  isNoiseLine,
  isOptionChoiceLine,
  isSectionHeaderLine,
  normalizeDevanagariDigits,
  normalizeMathText,
  parseAnswerAndSolutionBundle,
  parseRawQuestionText,
  ParsedDraftQuestion,
  ParsedQuestionType,
} from "./question-parser";
import {
  canvasToCrispBlob,
  getPdfRenderScale,
  loadPdfDocument,
} from "./pdfjs-client";
import { cleanCanvasBackground } from "./diagram-cropper";

/** Fast text peek of pages 1-2 (no canvas rendering) to auto-detect Answer Key / Solution PDFs. */
export async function peekPdfHeaderText(file: File): Promise<string> {
  try {
    const ab = await file.arrayBuffer();
    const { doc, destroy } = await loadPdfDocument(new Uint8Array(ab));
    try {
      const parts: string[] = [];
      const limit = Math.min(doc.numPages, 2);
      for (let p = 1; p <= limit; p++) {
        const page = await doc.getPage(p);
        const tc = await page.getTextContent();
        const txt = (tc.items as Array<{ str?: string; hasEOL?: boolean }>)
          .map((it) => `${it.str || ""}${it.hasEOL ? "\n" : " "}`)
          .join("")
          .replace(/[ \t]{2,}/g, " ")
          .trim();
        if (txt) parts.push(txt);
      }
      return parts.join("\n\n").slice(0, 6000);
    } finally {
      await destroy();
    }
  } catch {
    return "";
  }
}

/**
 * Extracts full text across all pages (up to 35) of an Answer Key / Solutions PDF
 * using coordinate-aware line grouping & 2-column detection (NO canvas rendering, super fast!).
 */
export async function extractFullPdfTextColumnAware(file: File): Promise<string> {
  try {
    const ab = await file.arrayBuffer();
    const { pdfjs, doc, destroy } = await loadPdfDocument(new Uint8Array(ab));
    try {
      const pageTexts: string[] = [];
      const limit = Math.min(doc.numPages, 35);
      for (let p = 1; p <= limit; p++) {
        const page = await doc.getPage(p);
        const vp = page.getViewport({ scale: 1.5 });
        const tc = await page.getTextContent();
        const boxes: TextBox[] = [];
        for (const item of tc.items as Array<{
          str?: string;
          transform?: number[];
          width?: number;
          height?: number;
        }>) {
          if (!item.str || !item.transform) continue;
          const tx = pdfjs.Util.transform(vp.transform, item.transform);
          const h = Math.max(6, Math.hypot(tx[2], tx[3]) || (item.height || 10) * 1.5);
          const x = tx[4];
          const baselineY = tx[5];
          const y = baselineY - h * 0.88;
          const w = Math.max(1, (item.width || item.str.length * 4) * 1.5);
          boxes.push({ str: item.str, x, y, w, h, baselineY });
        }
        if (boxes.length === 0) continue;
        const colSplitX = detectTwoColumnSplit(boxes, vp.width, vp.height);
        const cols = colSplitX
          ? [
              boxes.filter((b) => b.x + b.w * 0.5 < colSplitX),
              boxes.filter((b) => b.x + b.w * 0.5 >= colSplitX),
            ]
          : [boxes];
        const colTexts = cols
          .map((c) => groupIntoLines(c).map((ln) => ln.text).join("\n").trim())
          .filter(Boolean);
        if (colTexts.length > 0) pageTexts.push(colTexts.join("\n"));
      }
      return pageTexts.join("\n\n");
    } finally {
      await destroy();
    }
  } catch {
    return "";
  }
}

/**
 * Renders each page of an Answer Key / Solutions PDF into a crisp, compact JPEG
 * (with faint watermark backgrounds cleaned) for fast per-page Gemini Vision AI
 * LaTeX & Answer Key extraction.
 */
export async function renderPdfPagesAsImages(
  file: File,
  opts?: {
    maxPages?: number;
    targetWidth?: number;
    onProgress?: (label: string) => void;
  }
): Promise<Array<{ pageNumber: number; base64: string; mimeType: "image/jpeg" }>> {
  const maxPages = opts?.maxPages ?? 35;
  const targetWidth = opts?.targetWidth ?? 1500;
  const pages: Array<{ pageNumber: number; base64: string; mimeType: "image/jpeg" }> = [];
  const ab = await file.arrayBuffer();
  const { doc, destroy } = await loadPdfDocument(new Uint8Array(ab));
  const limit = Math.min(doc.numPages, maxPages);

  try {
    for (let p = 1; p <= limit; p++) {
      opts?.onProgress?.(`Preparing solution page ${p} of ${limit}…`);
      const page = await doc.getPage(p);
      const baseVp = page.getViewport({ scale: 1 });
      const rawScale = targetWidth / Math.max(1, baseVp.width);
      const scale = Math.max(1.2, Math.min(2.6, rawScale));
      const vp = page.getViewport({ scale });

      const canvas = document.createElement("canvas");
      canvas.width = Math.round(vp.width);
      canvas.height = Math.round(vp.height);
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) continue;

      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({
        canvas,
        canvasContext: ctx,
        viewport: vp,
        intent: "print",
      }).promise;

      cleanCanvasBackground(ctx, canvas.width, canvas.height);

      const dataUrl = canvas.toDataURL("image/jpeg", 0.84);
      const commaIdx = dataUrl.indexOf(",");
      if (commaIdx > 0) {
        pages.push({
          pageNumber: p,
          base64: dataUrl.slice(commaIdx + 1),
          mimeType: "image/jpeg",
        });
      }

      // Free memory quickly on iPad Safari
      canvas.width = 1;
      canvas.height = 1;
    }
  } finally {
    await destroy();
  }
  return pages;
}

export interface VisualPdfDraft extends ParsedDraftQuestion {
  imageBlob?: Blob;
  imageExt?: "webp" | "png";
  previewDataUrl?: string;
  hasDiagram: boolean;
  hasMath: boolean;
  optionsDetected?: boolean;
  pageNumber: number;
  questionNumber: number;
}

interface TextBox {
  str: string;
  x: number;
  y: number; // top Y in canvas pixels
  w: number;
  h: number;
  baselineY: number;
}

interface TextLine {
  y: number; // top Y
  bottomY: number;
  x: number; // leftmost X
  maxX: number;
  text: string;
  items: TextBox[];
}

const Q_START_RE =
  /^(?:Q(?:ue(?:s|stion)?)?\s*\.?\s*(\d{1,3})\s*(?:[\).:\-]\s*|\s+)|प्रश्न\s*\.?\s*(\d{1,3})\s*(?:[\).:\-]\s*|\s+)|प्र\s*\.?\s*(\d{1,3})\s*(?:[\).:\-]\s*|\s+)|(\d{1,3})\s*[\).\]](?!\d)\s*)/i;

const DIAGRAM_CUE_RE =
  /\b(figure|diagram|graph|circuit|shown|adjacent|picture|illustration|curve|block\s+diagram|ray\s+diagram|plot|table\s+below|given\s+below|following\s+equilibrium|following\s+reaction|structure\s+of|match\s+the\s+following)\b|चित्र|आकृति|ग्राफ|परिपथ|निम्नलिखित\s+अभिक्रिया|सारणी/i;

const MATH_CUE_RE =
  /[∫∑√±×÷≤≥≠≈∞πθαβγλμσωΔΩ∈∪∩²³⁴⁵⁶⁷⁸⁹⁰⁻⁺→⇒⇔∂∇ˆ⋅°]|\\frac|\\vec|\\int|\\sqrt|\b(sin|cos|tan|log|lim|dx|dy|mole|mol|atm|joule|newton|ohm|volt|ampere)\b/i;

function computeMedianFontHeight(items: TextBox[]): number {
  const heights = items
    .filter((it) => it.str.trim().length > 0 && it.h > 4 && it.h < 120)
    .map((it) => it.h)
    .sort((a, b) => a - b);
  if (heights.length === 0) return 18;
  return heights[Math.floor(heights.length * 0.5)];
}

function groupIntoLines(items: TextBox[], explicitTol?: number): TextLine[] {
  const sorted = [...items].sort((a, b) => a.baselineY - b.baselineY || a.x - b.x);
  // Scale line tolerance proportionally to rendered font height so high-DPI PDFs
  // don't shatter a single row (Q1 + formula, or (A) and (B) side-by-side) into fragments.
  const medianH = computeMedianFontHeight(sorted);
  const lineTol = explicitTol ?? Math.max(8, Math.round(medianH * 0.45));
  const lines: TextLine[] = [];

  for (const it of sorted) {
    if (!it.str.trim()) continue;
    let target = lines.find((ln) => {
      const refBaseline = ln.items[0]?.baselineY ?? ln.bottomY;
      return Math.abs(refBaseline - it.baselineY) <= lineTol;
    });
    if (!target) {
      target = {
        y: it.y,
        bottomY: it.y + it.h,
        x: it.x,
        maxX: it.x + it.w,
        text: "",
        items: [],
      };
      lines.push(target);
    }
    target.items.push(it);
    target.y = Math.min(target.y, it.y);
    target.bottomY = Math.max(target.bottomY, it.y + it.h);
    target.x = Math.min(target.x, it.x);
    target.maxX = Math.max(target.maxX, it.x + it.w);
  }

  for (const ln of lines) {
    ln.items.sort((a, b) => a.x - b.x);
    // Join items inserting a space only when horizontal gap is noticeable
    let out = "";
    let prevEnd = -1;
    for (const it of ln.items) {
      const s = it.str;
      if (prevEnd >= 0 && it.x - prevEnd > Math.max(2, it.h * 0.18) && !out.endsWith(" ") && !s.startsWith(" ")) {
        out += " ";
      }
      out += s;
      prevEnd = Math.max(prevEnd, it.x + it.w);
    }
    ln.text = normalizeMathText(out);
  }

  return lines.sort((a, b) => a.y - b.y);
}

function isStopMarkerLine(text: string): boolean {
  const t = text.trim();
  // Never treat a numbered question line (e.g. "36. Rough work..." or "42. Solutions of...") as a stop marker
  if (Q_START_RE.test(normalizeDevanagariDigits(t))) return false;
  return (
    /^(?:answer\s*key|answers?\s*key|hints?\s*(?:&|and)\s*solutions?|detailed\s+solutions?|solutions?\s*(?:&|and)\s*(?:hints?|answers?|answer\s*key)|solutions?(?!\s*(?:of|to|for|exist|are|is|in|a\b|b\b|with|and|having|containing|at\b|prepared|mixed|behav|obey|show|satisfy|lies?|can|set|curve|equation)\b)|explanations?(?!\s*(?:of|for|is|are|in)\b)|उत्तर\s*माला|उत्तरमाला|हल\s*(?:एवं|व)\s*व्याख्या|व्याख्यात्मक\s*हल)\s*[:\-]?(?:\s|$)/i.test(t) ||
    /^(?:space\s+for\s+rough\s+work|rough\s+work|रफ\s+कार्य)\s*[:\-]?$/i.test(t) ||
    /^(?:end\s+of\s+paper|paper\s+ends|all\s+the\s+best|best\s+of\s+luck)\b/i.test(t) ||
    /\b(?:marks\s+vs\.?\s*rank|rank\s+range|past\s+\d+\s+years?\s+trend|dream\s+big|aim\s+high|download\s+(?:our\s+)?app|scan\s+(?:the\s+)?qr|scholarship\s+test|admission\s+open|enroll\s+now|subscribe\s+(?:to\s+)?(?:our|youtube)|join\s+(?:our\s+)?telegram)\b/i.test(t)
  );
}

function isPageFooterOrHeader(line: TextLine, pageHeight: number, pageNum: number): boolean {
  const t = line.text.trim();
  if (!t) return true;
  const normT = normalizeDevanagariDigits(t.replace(/[\u200B-\u200D\uFEFF]/g, ""));
  // NEVER drop a real numbered question line sitting near a tight top/bottom margin!
  if (Q_START_RE.test(normT)) return false;

  const relTop = line.y / pageHeight;
  const relBot = line.bottomY / pageHeight;

  // Running margin bands (headers/footers/watermarks/institute lines)
  if (relTop < 0.065 || relBot > 0.935) {
    if (isNoiseLine(t) || isSectionHeaderLine(t) || /^\d{1,3}$/.test(t) || t.length < 60) {
      return true;
    }
  }

  // Page 1 top institute banner / metadata band
  if (pageNum === 1 && relTop < 0.16 && (isNoiseLine(t) || !Q_START_RE.test(normT))) {
    // Keep only if it actually starts a question
    if (isNoiseLine(t) || isSectionHeaderLine(t)) return true;
  }

  if (isNoiseLine(t) || isSectionHeaderLine(t)) return true;
  return false;
}

/**
 * Checks if a cropped region contains significant ink OUTSIDE text bounding boxes
 * (e.g. geometry shapes, circuit diagrams, graphs, benzene rings, reaction arrows, images).
 */
function detectDiagramInk(
  ctx: CanvasRenderingContext2D,
  cropX: number,
  cropY: number,
  cropW: number,
  cropH: number,
  textBoxes: TextBox[]
): boolean {
  if (cropW < 20 || cropH < 20) return false;
  try {
    const img = ctx.getImageData(cropX, cropY, cropW, cropH);
    const data = img.data;
    const step = 3; // fast stride for mobile Safari
    let nonTextDark = 0;
    let totalSampled = 0;

    for (let y = 0; y < cropH; y += step) {
      const absY = cropY + y;
      for (let x = 0; x < cropW; x += step) {
        totalSampled++;
        const idx = (y * cropW + x) * 4;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        const a = data[idx + 3];
        if (a < 30) continue;
        // Dark ink or colored diagram stroke (non-white pixel)
        if (r > 238 && g > 238 && b > 238) continue;

        const absX = cropX + x;
        let insideText = false;
        for (let k = 0; k < textBoxes.length; k++) {
          const tb = textBoxes[k];
          if (
            absX >= tb.x - 5 &&
            absX <= tb.x + tb.w + 5 &&
            absY >= tb.y - 5 &&
            absY <= tb.y + tb.h + 5
          ) {
            insideText = true;
            break;
          }
        }
        if (!insideText) nonTextDark++;
      }
    }

    const ratio = totalSampled > 0 ? nonTextDark / totalSampled : 0;
    return ratio > 0.008 || nonTextDark > 95;
  } catch {
    return false;
  }
}

/**
 * Tightly trims surrounding white margins inside a candidate question region
 * so every saved card has crisp, uniform padding and zero wasted whitespace.
 */
function trimCropBounds(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  canvasW: number,
  canvasH: number
): { sx: number; sy: number; sw: number; sh: number } {
  const rx = Math.max(0, Math.floor(x0));
  const ry = Math.max(0, Math.floor(y0));
  const rw = Math.min(canvasW - rx, Math.ceil(x1 - rx));
  const rh = Math.min(canvasH - ry, Math.ceil(y1 - ry));
  if (rw < 16 || rh < 16) return { sx: rx, sy: ry, sw: Math.max(16, rw), sh: Math.max(16, rh) };

  const data = ctx.getImageData(rx, ry, rw, rh).data;
  const isInk = (x: number, y: number) => {
    const i = (y * rw + x) * 4;
    if (data[i + 3] <= 25) return false;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const maxC = r > g ? (r > b ? r : b) : (g > b ? g : b);
    const minC = r < g ? (r < b ? r : b) : (g < b ? g : b);
    // Ignore bright faint pastel/gray watermarks when finding real question margins
    if (lum >= 200 && minC >= 145) return false;
    if (lum >= 182 && maxC - minC < 12) return false;
    return lum < 200 || (maxC - minC >= 40 && minC < 130);
  };

  let minY = 0;
  let maxY = rh - 1;
  let minX = 0;
  let maxX = rw - 1;
  const stepX = Math.max(1, Math.floor(rw / 180));
  const stepY = Math.max(1, Math.floor(rh / 180));

  for (let y = 0; y < rh; y++) {
    let found = false;
    for (let x = 0; x < rw; x += stepX) {
      if (isInk(x, y)) {
        found = true;
        break;
      }
    }
    if (found) {
      minY = y;
      break;
    }
  }
  for (let y = rh - 1; y >= minY; y--) {
    let found = false;
    for (let x = 0; x < rw; x += stepX) {
      if (isInk(x, y)) {
        found = true;
        break;
      }
    }
    if (found) {
      maxY = y;
      break;
    }
  }
  for (let x = 0; x < rw; x++) {
    let found = false;
    for (let y = minY; y <= maxY; y += stepY) {
      if (isInk(x, y)) {
        found = true;
        break;
      }
    }
    if (found) {
      minX = x;
      break;
    }
  }
  for (let x = rw - 1; x >= minX; x--) {
    let found = false;
    for (let y = minY; y <= maxY; y += stepY) {
      if (isInk(x, y)) {
        found = true;
        break;
      }
    }
    if (found) {
      maxX = x;
      break;
    }
  }

  const pad = 16;
  const sx = Math.max(0, rx + minX - pad);
  const sy = Math.max(0, ry + minY - pad);
  const sw = Math.min(canvasW - sx, maxX - minX + 1 + pad * 2);
  const sh = Math.min(canvasH - sy, maxY - minY + 1 + pad * 2);

  return { sx, sy, sw: Math.max(24, sw), sh: Math.max(24, sh) };
}

function canvasSliceToBlob(
  srcCanvas: HTMLCanvasElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number
): Promise<{ blob: Blob; ext: "webp" | "png"; previewDataUrl: string }> {
  const out = document.createElement("canvas");
  out.width = sw;
  out.height = sh;
  const octx = out.getContext("2d", { willReadFrequently: true });
  if (!octx) {
    return Promise.reject(new Error("Canvas context unavailable"));
  }
  octx.fillStyle = "#FFFFFF";
  octx.fillRect(0, 0, sw, sh);
  octx.drawImage(srcCanvas, sx, sy, sw, sh, 0, 0, sw, sh);
  cleanCanvasBackground(octx, sw, sh);
  return canvasToCrispBlob(out);
}

function detectTwoColumnSplit(items: TextBox[], pageW: number, pageH: number): number | null {
  // Ignore header/footer bands when checking column gutter
  const body = items.filter((it) => it.y > pageH * 0.1 && it.y + it.h < pageH * 0.9 && it.str.trim());
  if (body.length < 18) return null;

  const midMin = pageW * 0.44;
  const midMax = pageW * 0.56;
  const leftCount = body.filter((it) => it.x + it.w < pageW * 0.51).length;
  const rightCount = body.filter((it) => it.x > pageW * 0.49).length;
  const crossing = body.filter((it) => it.x < midMin && it.x + it.w > midMax).length;
  const maxCross = Math.max(3, Math.floor(body.length * 0.025));

  // Classic JEE/NEET two-column layout: many items left, many items right, very few crossing center
  if (leftCount >= 8 && rightCount >= 8 && crossing <= maxCross) {
    // Pick exact cleanest vertical gutter between 46% and 54%
    let bestX = pageW * 0.5;
    let bestHits = Infinity;
    for (let x = pageW * 0.46; x <= pageW * 0.54; x += pageW * 0.01) {
      const hits = body.filter((it) => it.x < x && it.x + it.w > x).length;
      if (hits < bestHits) {
        bestHits = hits;
        bestX = x;
      }
    }
    if (bestHits <= maxCross) {
      // CRITICAL GUARD: A real 2-column question paper has question-number anchors
      // (Q1, Q2, 1., 2., etc.) in BOTH halves. A single-column page with 2x2 graph
      // options (A/C on left, B/D on right) only has question anchors on the LEFT!
      const leftLines = groupIntoLines(body.filter((it) => it.x + it.w * 0.5 < bestX));
      const rightLines = groupIntoLines(body.filter((it) => it.x + it.w * 0.5 >= bestX));
      const isStrongQStart = (txt: string) => {
        const s = normalizeDevanagariDigits(txt.trim());
        // Match Q1., Que 2, प्रश्न 3, or 5.+ (avoid bare 1)/2)/3)/4) option markers!)
        return (
          /^(?:Q(?:ue(?:s|stion)?)?\s*\.?\s*\d{1,3}|प्रश्न\s*\.?\s*\d{1,3}|प्र\s*\.?\s*\d{1,3})/i.test(s) ||
          /^(?:[5-9]|[1-9]\d{1,2})\s*[\).\]]\s+\S/.test(s)
        );
      };
      const leftAnchors = leftLines.filter((l) => isStrongQStart(l.text)).length;
      const rightAnchors = rightLines.filter((l) => isStrongQStart(l.text)).length;
      const rightLooksLikeOptions = rightLines.some((l) => /^(?:\(?\s*[BD]\s*[\).\]]|\(?\s*[24]\s*[\).\]])/.test(l.text.trim()));
      // If right half has NO strong question anchors (especially if it looks like B/D options), DO NOT split!
      if (rightAnchors === 0 && (leftAnchors >= 1 || rightLooksLikeOptions)) {
        return null;
      }
      return bestX;
    }
  }
  return null;
}

/**
 * Renders every PDF page in the browser, strips institute headers/footers/rough-work,
 * automatically crops EVERY question INCLUDING exact math, chemical formulas, shapes,
 * graphs & circuit diagrams, and pairs each crop with cleanly separated options & Answer Key.
 */
export async function extractVisualPdfQuestions(
  file: File,
  onProgress?: (label: string) => void
): Promise<{
  drafts: VisualPdfDraft[];
  pageCount: number;
  skippedHeaders: number;
}> {
  onProgress?.("Loading PDF engine with math fonts & CMaps…");
  const arrayBuffer = await file.arrayBuffer();
  const { pdfjs, doc, destroy } = await loadPdfDocument(new Uint8Array(arrayBuffer));
  const maxPages = Math.min(doc.numPages, 30);

  const allDrafts: VisualPdfDraft[] = [];
  const fullDocTextParts: string[] = [];
  let skippedHeaders = 0;
  let activeSectionSubject = "";
  let activeSectionType: ParsedQuestionType | null = null;
  let enteredSolutionsSection = false;

  try {
  for (let pNum = 1; pNum <= maxPages; pNum++) {
    const page = await doc.getPage(pNum);

    // If we already crossed into an Answer Key / Hints & Solutions section,
    // collect text cleanly for auto-matching WITHOUT rendering or cropping fake question cards!
    if (enteredSolutionsSection) {
      onProgress?.(`Reading Answer Key / Solutions page ${pNum} of ${maxPages}…`);
      const solTc = await page.getTextContent();
      const pageTxt = (solTc.items as Array<{ str?: string; hasEOL?: boolean }>)
        .map((it) => `${it.str || ""}${it.hasEOL ? "\n" : " "}`)
        .join("")
        .replace(/[ \t]{2,}/g, " ")
        .trim();
      if (pageTxt) fullDocTextParts.push(pageTxt);
      continue;
    }

    onProgress?.(`Rendering & analyzing page ${pNum} of ${maxPages}…`);
    const baseVp = page.getViewport({ scale: 1 });
    const scale = getPdfRenderScale(baseVp.width, baseVp.height);
    const vp = page.getViewport({ scale });

    const canvas = document.createElement("canvas");
    canvas.width = Math.round(vp.width);
    canvas.height = Math.round(vp.height);
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) continue;

    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({
      canvas,
      canvasContext: ctx,
      viewport: vp,
      intent: "print",
    }).promise;

    const textContent = await page.getTextContent();
    const rawBoxes: TextBox[] = [];

    for (const item of textContent.items as Array<{
      str?: string;
      transform?: number[];
      width?: number;
      height?: number;
    }>) {
      if (!item.str || !item.transform) continue;
      // Convert PDF coordinates to viewport/canvas coordinates
      const tx = pdfjs.Util.transform(vp.transform, item.transform);
      const fontH = Math.max(8, Math.hypot(tx[2], tx[3]) || (item.height || 10) * scale);
      const x = tx[4];
      const baselineY = tx[5];
      const y = baselineY - fontH * 0.88;
      const w = Math.max(1, (item.width || item.str.length * 4) * scale);
      if (x + w < 0 || x > canvas.width || y + fontH < 0 || y > canvas.height) continue;
      rawBoxes.push({ str: item.str, x, y, w, h: fontH, baselineY });
    }

    const colSplitX = detectTwoColumnSplit(rawBoxes, canvas.width, canvas.height);
    const columns: Array<{ x0: number; x1: number; boxes: TextBox[] }> = colSplitX
      ? [
          {
            x0: Math.max(0, Math.floor(canvas.width * 0.02)),
            x1: Math.ceil(colSplitX - 4),
            boxes: rawBoxes.filter((b) => b.x + b.w * 0.5 < colSplitX),
          },
          {
            x0: Math.floor(colSplitX + 4),
            x1: canvas.width - Math.floor(canvas.width * 0.02),
            boxes: rawBoxes.filter((b) => b.x + b.w * 0.5 >= colSplitX),
          },
        ]
      : [
          {
            x0: Math.max(0, Math.floor(canvas.width * 0.02)),
            x1: canvas.width - Math.floor(canvas.width * 0.02),
            boxes: rawBoxes,
          },
        ];

    // Save uncropped full-page lines for Answer Key extraction AND full-width section/type banners
    // (so two-column splitting NEVER slices centered "SECTION II : MULTIPLE CORRECT" banners in half!)
    const fullPageLines = groupIntoLines(rawBoxes);
    fullDocTextParts.push(fullPageLines.map((l) => l.text).join("\n"));

    // Detect if this entire page is an Answer Key / Hints & Solutions page starting at the top
    const topSolBanner = fullPageLines.find(
      (fl) =>
        fl.y < canvas.height * 0.2 &&
        fl.text.trim().length <= 60 &&
        !fl.text.includes("?") &&
        /^(?:answer\s*key|answers?\s*key|hints?\s*(?:&|and)\s*solutions?|detailed\s+solutions?|solutions?\s*(?:&|and)\s*(?:hints?|answers?|answer\s*key)|solutions?(?!\s*(?:of|to|for|exist|are|is|in|a\b|b\b|with|and|having|containing|at\b|prepared|mixed|behav|obey|show|satisfy|lies?|can|set|curve|equation)\b)|explanations?(?!\s*(?:of|for|is|are|in)\b)|उत्तर\s*माला|उत्तरमाला|हल\s*(?:एवं|व)\s*व्याख्या|व्याख्यात्मक\s*हल)\s*[:\-]?(?:\s|$)/i.test(
          fl.text.trim()
        )
    );
    if (topSolBanner && allDrafts.length > 0) {
      enteredSolutionsSection = true;
      canvas.width = 1;
      canvas.height = 1;
      continue;
    }

    const fullWidthTypeBanners: Array<{ y: number; type: ParsedQuestionType | null; subject: string | null }> = [];
    if (colSplitX) {
      for (const fl of fullPageLines) {
        if (fl.text.length > 320 || fl.text.includes("?")) continue;
        // Only track banners that actually span across the column divider (or full header band)
        if (fl.x < colSplitX && fl.maxX > colSplitX) {
          const tHit = detectSectionQuestionType(fl.text);
          const sHit = detectSectionSubject(fl.text);
          if (tHit || sHit) {
            fullWidthTypeBanners.push({ y: fl.y, type: tHit, subject: sHit });
          }
        }
      }
    }

    let lastQNum = allDrafts.length > 0 ? allDrafts[allDrafts.length - 1].questionNumber : 0;

    for (const col of columns) {
      const colLines = groupIntoLines(col.boxes);
      const safeBottomLimit = canvas.height * 0.962;

      // Find Answer Key / Solutions / Rough Work cutoff line in this column
      let cutoffY = safeBottomLimit;
      for (const ln of colLines) {
        if (isStopMarkerLine(ln.text)) {
          cutoffY = Math.min(cutoffY, ln.y - 4);
          if (
            allDrafts.length > 0 &&
            ln.text.trim().length <= 60 &&
            !ln.text.includes("?") &&
            /^(?:answer\s*key|answers?\s*key|hints?\s*(?:&|and)\s*solutions?|detailed\s+solutions?|solutions?\s*(?:&|and)\s*(?:hints?|answers?|answer\s*key)|solutions?(?!\s*(?:of|to|for|exist|are|is|in|a\b|b\b|with|and|having|containing|at\b|prepared|mixed|behav|obey|show|satisfy|lies?|can|set|curve|equation)\b)|explanations?(?!\s*(?:of|for|is|are|in)\b)|उत्तर\s*माला|उत्तरमाला|हल\s*(?:एवं|व)\s*व्याख्या|व्याख्यात्मक\s*हल)\s*[:\-]?(?:\s|$)/i.test(
              ln.text.trim()
            )
          ) {
            enteredSolutionsSection = true;
          }
          break;
        }
      }

      // Filter out running headers/footers & institute metadata (tracking section subject AND question type!)
      const lineMeta: Array<{
        line: TextLine;
        sectionSubject: string;
        sectionType: ParsedQuestionType | null;
        afterSectionHeader: boolean;
      }> = [];
      const contentLines: TextLine[] = [];
      let pendingSectionReset = false;
      let bannerCursor = 0;

      for (const ln of colLines) {
        if (ln.y >= cutoffY) continue;
        // Apply any full-width section banner positioned above this line
        while (bannerCursor < fullWidthTypeBanners.length && fullWidthTypeBanners[bannerCursor].y <= ln.y + 4) {
          const b = fullWidthTypeBanners[bannerCursor];
          if (b.subject) activeSectionSubject = b.subject;
          if (b.type) activeSectionType = b.type;
          pendingSectionReset = true;
          bannerCursor++;
        }
        if (isSectionHeaderLine(ln.text)) {
          const sHit = detectSectionSubject(ln.text);
          const tHit = detectSectionQuestionType(ln.text);
          if (sHit) activeSectionSubject = sHit;
          if (tHit) activeSectionType = tHit;
          pendingSectionReset = true;
          skippedHeaders++;
          continue;
        }
        if (isPageFooterOrHeader(ln, canvas.height, pNum)) {
          // Capture explicit question-type cues even on long instruction/marking lines (up to 320 chars)
          const tHit = detectSectionQuestionType(ln.text);
          if (tHit && ln.text.length <= 320) activeSectionType = tHit;
          skippedHeaders++;
          continue;
        }
        contentLines.push(ln);
        lineMeta.push({
          line: ln,
          sectionSubject: activeSectionSubject,
          sectionType: activeSectionType,
          afterSectionHeader: pendingSectionReset,
        });
        pendingSectionReset = false;
      }

      if (contentLines.length === 0) continue;

      // Track 10th-percentile left margin so stray stamps/watermarks don't skew column edge
      const sortedXs = contentLines.map((l) => l.x).sort((a, b) => a - b);
      const leftMargin = sortedXs[Math.floor(sortedXs.length * 0.1)] ?? sortedXs[0];

      interface QAnchor {
        qNum: number;
        lineIdx: number;
        topY: number;
      }
      const anchors: QAnchor[] = [];
      let sawSectionReset = false;

      for (let li = 0; li < contentLines.length; li++) {
        if (lineMeta[li]?.afterSectionHeader) sawSectionReset = true;
        const ln = contentLines[li];
        const normText = normalizeDevanagariDigits(ln.text.replace(/[\u200B-\u200D\uFEFF]/g, "").trim());
        const m = Q_START_RE.exec(normText);
        if (!m) continue;

        const qNum = Number(m[1] || m[2] || m[3] || m[4]);
        if (!qNum || qNum < 1 || qNum > 200) continue;

        const prevAnchor = anchors[anchors.length - 1];
        const refNum = prevAnchor ? prevAnchor.qNum : lastQNum;
        const isExactNextQ = refNum > 0 && qNum === refNum + 1;

        // Must start near the column left edge (relax slightly if it's the EXACT next sequential Q#!)
        const allowedIndent = isExactNextQ
          ? Math.max(120, (col.x1 - col.x0) * 0.35)
          : Math.max(65, (col.x1 - col.x0) * 0.14);
        const nearLeft = ln.x <= leftMargin + allowedIndent;
        if (!nearLeft) continue;

        // Skip plain numbers followed by units/decimals or standalone numbers ("1. 2. 3.")
        const afterNum = normText.slice(m[0].length).trim();
        if (!isExactNextQ && afterNum.length < 2 && li + 1 >= contentLines.length) continue;

        // Avoid splitting inside numeric option runs ("1. Carbon 2. Silicon...", "2. Both (A) and (R) are true...", "(3) (A) is true...")
        const looksPrefixed = /^(?:Q|प्र|प्रश्न|Que)/i.test(ln.text.trim());
        if (!looksPrefixed && !isExactNextQ && isOptionChoiceLine(normText)) {
          continue;
        }
        const looksBareNumOption = !looksPrefixed && /^\d{1,2}\s*[\).\]]/.test(normText) && qNum >= 1 && qNum <= 4;
        const hasInlineOpt2 = !looksPrefixed && /\s2\s*[\).\]]/.test(normText);
        if (looksBareNumOption && (prevAnchor || refNum > 0) && hasInlineOpt2) {
          continue;
        }
        if (looksBareNumOption && prevAnchor && qNum <= prevAnchor.qNum && qNum !== 1 && !sawSectionReset) {
          continue;
        }
        // Guard against "1) 5 m/s" or "1. Both (A) and (R)..." following a question stem (up to 14 lines for Assertion-Reason!)
        if (looksBareNumOption && prevAnchor && qNum === 1 && li - prevAnchor.lineIdx <= 14 && !sawSectionReset) {
          const next1 = normalizeDevanagariDigits((contentLines[li + 1]?.text || "").trim());
          const next2 = normalizeDevanagariDigits((contentLines[li + 2]?.text || "").trim());
          if (
            /^2\s*[\).\]]/.test(next1) ||
            /^2\s*[\).\]]/.test(next2) ||
            isOptionChoiceLine(next1) ||
            isOptionChoiceLine(normText)
          ) {
            continue;
          }
        }

        if (!looksPrefixed && refNum > 0) {
          // Only allow restarting at Q1 after a section header reset OR at the start of a fresh document/section — NEVER mid-question!
          const allowRestart = qNum === 1 && (sawSectionReset || (!prevAnchor && lastQNum === 0));
          if (qNum <= refNum && !allowRestart) continue;
          // Reject absurd jumps like jumping from Q2 to Q99 on a random figure label
          if (qNum > refNum + 25) continue;
        }

        sawSectionReset = false;
        anchors.push({
          qNum,
          lineIdx: li,
          topY: Math.max(0, ln.y - 10),
        });
      }

      if (anchors.length === 0) {
        // Keep image-only / scanned pages OR pages with non-standard numbering instead of silently dropping them
        const isScannedPage = rawBoxes.length < 10;
        if (isScannedPage || (allDrafts.length === 0 && contentLines.length >= 2)) {
          const bounds = trimCropBounds(
            ctx,
            col.x0,
            canvas.height * 0.06,
            col.x1,
            canvas.height * 0.94,
            canvas.width,
            canvas.height
          );
          if (bounds.sh >= 48 && bounds.sw >= 80) {
            const rawPageText = contentLines.map((l) => l.text).join("\n").trim();
            const parsed = rawPageText
              ? parseRawQuestionText(
                  rawPageText,
                  `Question Page ${pNum} — Refer to attached image`,
                  {
                    defaultSubject: activeSectionSubject || null,
                    defaultType: activeSectionType,
                  }
                )
              : null;
            const optsDetected = Boolean(
              parsed &&
                parsed.options.length === 4 &&
                parsed.options.every((o) => !/^(?:Option|विकल्प)\s+[A-D]$/i.test(o.text.trim()))
            );
            const enc = await canvasSliceToBlob(canvas, bounds.sx, bounds.sy, bounds.sw, bounds.sh);
            allDrafts.push({
              prompt: parsed?.prompt || `Question Page ${pNum} — Refer to attached image`,
              type: parsed?.type || "SINGLE_CHOICE",
              difficulty: parsed?.difficulty || "MEDIUM",
              subjectHint: parsed?.subjectHint || activeSectionSubject || "General",
              medium: parsed?.medium || "ENGLISH",
              options:
                parsed && (parsed.type === "INTEGER" || parsed.type === "NUMERICAL")
                  ? []
                  : parsed?.options ||
                    ["A", "B", "C", "D"].map((l) => ({
                      label: l,
                      text: `Option ${l}`,
                      isCorrect: false,
                    })),
              numericalAnswer: parsed?.numericalAnswer ?? null,
              solutionText: parsed?.solutionText || "",
              imageBlob: enc.blob,
              imageExt: enc.ext,
              previewDataUrl: enc.previewDataUrl,
              hasDiagram: true,
              hasMath: rawPageText ? MATH_CUE_RE.test(rawPageText) : false,
              optionsDetected: optsDetected,
              pageNumber: pNum,
              questionNumber: allDrafts.length + 1,
              fileName: `${file.name}#P${pNum}`,
            });
          }
        }
        continue;
      }

      // Discard institute header lines ABOVE the first question anchor!
      if (anchors[0].lineIdx > 0) {
        skippedHeaders += anchors[0].lineIdx;
      }

      for (let ai = 0; ai < anchors.length; ai++) {
        const a = anchors[ai];
        const nextAnchor = anchors[ai + 1];
        const endLineIdx = nextAnchor ? nextAnchor.lineIdx : contentLines.length;
        const qLines = contentLines.slice(a.lineIdx, endLineIdx);
        const rawBlock = qLines.map((l) => l.text).join("\n").trim();

        // Keep image-only questions like "39." + chemical structure diagram! Only skip truly empty blocks.
        if (!rawBlock || rawBlock.length < 2) continue;

        const qBottomLimit = nextAnchor
          ? Math.max(a.topY + 24, nextAnchor.topY - 6)
          : Math.min(cutoffY, canvas.height * 0.962);

        const qBoxes = qLines.flatMap((l) => l.items);
        const bounds = trimCropBounds(
          ctx,
          col.x0,
          a.topY,
          col.x1,
          qBottomLimit,
          canvas.width,
          canvas.height
        );

        // Skip tiny stray slivers (e.g. page numbers)
        if (bounds.sh < 24 || bounds.sw < 50) continue;

        const hasDiagram =
          detectDiagramInk(ctx, bounds.sx, bounds.sy, bounds.sw, bounds.sh, qBoxes) ||
          DIAGRAM_CUE_RE.test(rawBlock);
        const hasMath = MATH_CUE_RE.test(rawBlock) || /[\u02C6]|= [−-]/.test(rawBlock);

        const meta = lineMeta[a.lineIdx];
        const parsed = parseRawQuestionText(
          rawBlock,
          `Question ${a.qNum} — Refer to attached image`,
          {
            defaultSubject: meta?.sectionSubject || activeSectionSubject || null,
            defaultType: meta?.sectionType ?? activeSectionType,
          }
        );
        const optionsDetected =
          parsed.options.length === 4 &&
          parsed.options.every((o) => !/^(?:Option|विकल्प)\s+[A-D]$/i.test(o.text.trim()));

        const enc = await canvasSliceToBlob(canvas, bounds.sx, bounds.sy, bounds.sw, bounds.sh);

        allDrafts.push({
          ...parsed,
          imageBlob: enc.blob,
          imageExt: enc.ext,
          previewDataUrl: enc.previewDataUrl,
          hasDiagram,
          hasMath,
          optionsDetected,
          pageNumber: pNum,
          questionNumber: a.qNum,
          fileName: `${file.name}#Q${a.qNum}`,
        });

        lastQNum = a.qNum;
        if (allDrafts.length >= 120) break;
      }
      if (allDrafts.length >= 120) break;
    }

    // Free memory quickly on iPad Safari
    canvas.width = 1;
    canvas.height = 1;
    if (allDrafts.length >= 120) break;
  }
  } finally {
    await destroy();
  }

  // Extract ONLY an explicit trailing Answer Key / Hints & Solutions section (NEVER copy questions into solutions!)
  const bundle = parseAnswerAndSolutionBundle(fullDocTextParts.join("\n\n"), {
    requireExplicitSection: true,
  });
  if (Object.keys(bundle.answers).length > 0 || Object.keys(bundle.solutions).length > 0) {
    for (let i = 0; i < allDrafts.length; i++) {
      const qNum = allDrafts[i].questionNumber;
      const entry = bundle.answers[qNum];
      if (entry) {
        const updated = applyAnswerKeyEntry(allDrafts[i], entry);
        allDrafts[i] = { ...allDrafts[i], ...updated };
      }
      const sol = bundle.solutions[qNum];
      if (sol && (!allDrafts[i].solutionText || sol.length > allDrafts[i].solutionText.length)) {
        allDrafts[i] = { ...allDrafts[i], solutionText: sol };
      }
    }
  }

  return {
    drafts: allDrafts,
    pageCount: maxPages,
    skippedHeaders,
  };
}
