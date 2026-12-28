"use client";

import {
  applyAnswerKeyEntry,
  detectSectionQuestionType,
  detectSectionSubject,
  extractAnswerKeyEntries,
  isNoiseLine,
  isSectionHeaderLine,
  normalizeMathText,
  parseRawQuestionText,
  ParsedDraftQuestion,
  ParsedQuestionType,
} from "./question-parser";

export interface VisualPdfDraft extends ParsedDraftQuestion {
  imageBlob?: Blob;
  imageExt?: "webp" | "png";
  previewDataUrl?: string;
  hasDiagram: boolean;
  hasMath: boolean;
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
  /^(?:Q(?:uestion)?\s*\.?\s*(\d{1,3})\s*[\).:\-]\s*|प्रश्न\s*\.?\s*(\d{1,3})\s*[\).:\-]\s*|प्र\.?\s*(\d{1,3})\s*[\).:\-]\s*|(\d{1,3})\s*\.(?!\d)\s*)/i;

const DIAGRAM_CUE_RE =
  /\b(figure|diagram|graph|circuit|shown|adjacent|picture|illustration|curve|block\s+diagram|ray\s+diagram|plot|table\s+below|given\s+below|following\s+equilibrium|following\s+reaction|structure\s+of|match\s+the\s+following)\b|चित्र|आकृति|ग्राफ|परिपथ|निम्नलिखित\s+अभिक्रिया|सारणी/i;

const MATH_CUE_RE =
  /[∫∑√±×÷≤≥≠≈∞πθαβγλμσωΔΩ∈∪∩²³⁴⁵⁶⁷⁸⁹⁰⁻⁺→⇒⇔∂∇ˆ⋅°]|\\frac|\\vec|\\int|\\sqrt|\b(sin|cos|tan|log|lim|dx|dy|mole|mol|atm|joule|newton|ohm|volt|ampere)\b/i;

function groupIntoLines(items: TextBox[], lineTol = 8): TextLine[] {
  const sorted = [...items].sort((a, b) => a.y - b.y || a.x - b.x);
  const lines: TextLine[] = [];

  for (const it of sorted) {
    if (!it.str.trim()) continue;
    let target = lines.find((ln) => Math.abs(ln.y - it.y) <= lineTol);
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
  return (
    /^(?:answer\s*key|answers?\s*key|उत्तर\s*माला|उत्तरमाला)\b/i.test(t) ||
    /^(?:space\s+for\s+rough\s+work|rough\s+work|रफ\s+कार्य)\b/i.test(t) ||
    /^(?:end\s+of\s+paper|paper\s+ends|all\s+the\s+best|best\s+of\s+luck)\b/i.test(t)
  );
}

function isPageFooterOrHeader(line: TextLine, pageHeight: number, pageNum: number): boolean {
  const t = line.text.trim();
  if (!t) return true;
  const relTop = line.y / pageHeight;
  const relBot = line.bottomY / pageHeight;

  // Running margin bands (headers/footers/watermarks/institute lines)
  if (relTop < 0.065 || relBot > 0.935) {
    if (isNoiseLine(t) || isSectionHeaderLine(t) || /^\d{1,3}$/.test(t) || t.length < 60) {
      return true;
    }
  }

  // Page 1 top institute banner / metadata band
  if (pageNum === 1 && relTop < 0.16 && (isNoiseLine(t) || !Q_START_RE.test(t))) {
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
    return data[i + 3] > 25 && (data[i] < 242 || data[i + 1] < 242 || data[i + 2] < 242);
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

  const pad = 12;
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
  return new Promise((resolve, reject) => {
    const out = document.createElement("canvas");
    out.width = sw;
    out.height = sh;
    const octx = out.getContext("2d");
    if (!octx) {
      reject(new Error("Canvas context unavailable"));
      return;
    }
    octx.fillStyle = "#FFFFFF";
    octx.fillRect(0, 0, sw, sh);
    octx.drawImage(srcCanvas, sx, sy, sw, sh, 0, 0, sw, sh);

    const tryWebp = () =>
      out.toBlob(
        (blob) => {
          if (blob && blob.type === "image/webp") {
            resolve({
              blob,
              ext: "webp",
              previewDataUrl: out.toDataURL("image/webp", 0.85),
            });
          } else {
            out.toBlob(
              (pngBlob) => {
                if (!pngBlob) {
                  reject(new Error("Failed to encode cropped question image."));
                  return;
                }
                resolve({
                  blob: pngBlob,
                  ext: "png",
                  previewDataUrl: out.toDataURL("image/png"),
                });
              },
              "image/png"
            );
          }
        },
        "image/webp",
        0.9
      );

    tryWebp();
  });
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

  // Classic JEE/NEET two-column layout: many items left, many items right, almost none crossing center
  if (leftCount >= 8 && rightCount >= 8 && crossing <= 2) {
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
    if (bestHits <= 2) return bestX;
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
  onProgress?.("Loading PDF engine…");
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

  const arrayBuffer = await file.arrayBuffer();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(arrayBuffer) }).promise;
  const maxPages = Math.min(doc.numPages, 30);

  const allDrafts: VisualPdfDraft[] = [];
  const fullDocTextParts: string[] = [];
  let skippedHeaders = 0;
  let activeSectionSubject = "";
  let activeSectionType: ParsedQuestionType | null = null;

  for (let pNum = 1; pNum <= maxPages; pNum++) {
    onProgress?.(`Rendering & analyzing page ${pNum} of ${maxPages}…`);
    const page = await doc.getPage(pNum);
    const baseVp = page.getViewport({ scale: 1 });
    // Crisp 2x Retina scale capped at 1700px wide for fast iPad Safari memory & clean Supabase uploads
    const scale = Math.min(2.0, Math.max(1.25, 1650 / Math.max(1, baseVp.width)));
    const vp = page.getViewport({ scale });

    const canvas = document.createElement("canvas");
    canvas.width = Math.round(vp.width);
    canvas.height = Math.round(vp.height);
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) continue;

    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // pdfjs-dist v5 render accepts canvas + canvasContext
    await page.render({ canvas, canvasContext: ctx, viewport: vp }).promise;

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

    // Also save page lines for Answer Key extraction later
    fullDocTextParts.push(
      groupIntoLines(rawBoxes)
        .map((l) => l.text)
        .join("\n")
    );

    let lastQNum = allDrafts.length > 0 ? allDrafts[allDrafts.length - 1].questionNumber : 0;

    for (const col of columns) {
      const colLines = groupIntoLines(col.boxes);
      const safeBottomLimit = canvas.height * 0.945;

      // Find Answer Key / Rough Work cutoff line in this column
      let cutoffY = safeBottomLimit;
      for (const ln of colLines) {
        if (ln.y > canvas.height * 0.12 && isStopMarkerLine(ln.text)) {
          cutoffY = Math.min(cutoffY, ln.y - 4);
          break;
        }
      }

      // Filter out running headers/footers & institute metadata (tracking section subject AND question type!)
      const lineMeta: Array<{
        line: TextLine;
        sectionSubject: string;
        sectionType: ParsedQuestionType | null;
      }> = [];
      const contentLines: TextLine[] = [];

      for (const ln of colLines) {
        if (ln.y >= cutoffY) continue;
        if (isSectionHeaderLine(ln.text)) {
          const sHit = detectSectionSubject(ln.text);
          const tHit = detectSectionQuestionType(ln.text);
          if (sHit) activeSectionSubject = sHit;
          if (tHit) activeSectionType = tHit;
          skippedHeaders++;
          continue;
        }
        if (isPageFooterOrHeader(ln, canvas.height, pNum)) {
          // Capture explicit question-type cues even on instruction/marking lines
          const tHit = detectSectionQuestionType(ln.text);
          if (tHit && ln.text.length <= 95) activeSectionType = tHit;
          skippedHeaders++;
          continue;
        }
        contentLines.push(ln);
        lineMeta.push({
          line: ln,
          sectionSubject: activeSectionSubject,
          sectionType: activeSectionType,
        });
      }

      if (contentLines.length === 0) continue;

      // Find column's typical left text margin (helps distinguish real Q numbers from mid-line numbers)
      const leftMargin = Math.min(...contentLines.map((l) => l.x));

      interface QAnchor {
        qNum: number;
        lineIdx: number;
        topY: number;
      }
      const anchors: QAnchor[] = [];

      for (let li = 0; li < contentLines.length; li++) {
        const ln = contentLines[li];
        const m = Q_START_RE.exec(ln.text.trim());
        if (!m) continue;

        const qNum = Number(m[1] || m[2] || m[3] || m[4]);
        if (!qNum || qNum < 1 || qNum > 200) continue;

        // Must start near the column left edge (prevents splitting on centered/indented equations)
        const nearLeft = ln.x <= leftMargin + Math.max(55, (col.x1 - col.x0) * 0.12);
        if (!nearLeft) continue;

        // Skip plain numbers followed by units/decimals or standalone numbers ("1. 2. 3.")
        const afterNum = ln.text.trim().slice(m[0].length).trim();
        if (afterNum.length < 2 && li + 1 >= contentLines.length) continue;

        // Avoid splitting on numbered statement lists like "1. Statement I..." when question numbers are sequential
        const prevAnchor = anchors[anchors.length - 1];
        const refNum = prevAnchor ? prevAnchor.qNum : lastQNum;
        const looksPrefixed = /^(?:Q|प्र|Question|प्रश्न)/i.test(ln.text.trim());
        if (!looksPrefixed && refNum > 0) {
          // Reject tiny backward jumps unless starting a new section at Q1
          if (qNum <= refNum && !(qNum === 1 && li > 1)) continue;
          // Reject absurd jumps like jumping from Q2 to Q99 on a random figure label
          if (qNum > refNum + 25) continue;
        }

        anchors.push({
          qNum,
          lineIdx: li,
          topY: Math.max(0, ln.y - 10),
        });
      }

      if (anchors.length === 0) {
        // Check if this page/column looks like a scanned image-only page (very little text)
        if (pNum === 1 && rawBoxes.length < 8) {
          const bounds = trimCropBounds(
            ctx,
            col.x0,
            canvas.height * 0.06,
            col.x1,
            canvas.height * 0.94,
            canvas.width,
            canvas.height
          );
          const enc = await canvasSliceToBlob(canvas, bounds.sx, bounds.sy, bounds.sw, bounds.sh);
          allDrafts.push({
            prompt: `Question Page ${pNum} — Refer to attached image`,
            type: "SINGLE_CHOICE",
            difficulty: "MEDIUM",
            subjectHint: "General",
            medium: "ENGLISH",
            options: ["A", "B", "C", "D"].map((l, i) => ({
              label: l,
              text: `Option ${l}`,
              isCorrect: i === 0,
            })),
            numericalAnswer: null,
            solutionText: "",
            imageBlob: enc.blob,
            imageExt: enc.ext,
            previewDataUrl: enc.previewDataUrl,
            hasDiagram: true,
            hasMath: false,
            pageNumber: pNum,
            questionNumber: allDrafts.length + 1,
            fileName: `${file.name}#P${pNum}`,
          });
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

        // Skip any bogus block that is purely institute noise
        if (!rawBlock || rawBlock.length < 5) continue;

        const qBottomLimit = nextAnchor
          ? Math.max(a.topY + 24, nextAnchor.topY - 6)
          : Math.min(cutoffY, canvas.height * 0.945);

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
        if (bounds.sh < 28 || bounds.sw < 60) continue;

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

        const enc = await canvasSliceToBlob(canvas, bounds.sx, bounds.sy, bounds.sw, bounds.sh);

        allDrafts.push({
          ...parsed,
          imageBlob: enc.blob,
          imageExt: enc.ext,
          previewDataUrl: enc.previewDataUrl,
          hasDiagram,
          hasMath,
          pageNumber: pNum,
          questionNumber: a.qNum,
          fileName: `${file.name}#Q${a.qNum}`,
        });

        lastQNum = a.qNum;
        if (allDrafts.length >= 80) break;
      }
      if (allDrafts.length >= 80) break;
    }

    // Free memory quickly on iPad Safari
    canvas.width = 1;
    canvas.height = 1;
    if (allDrafts.length >= 80) break;
  }

  // Extract trailing Answer Key across entire PDF and apply single/multi/integer/numerical answers!
  const answerEntries = extractAnswerKeyEntries(fullDocTextParts.join("\n\n"));
  if (Object.keys(answerEntries).length > 0) {
    for (let i = 0; i < allDrafts.length; i++) {
      const entry = answerEntries[allDrafts[i].questionNumber];
      if (entry) {
        const updated = applyAnswerKeyEntry(allDrafts[i], entry);
        allDrafts[i] = { ...allDrafts[i], ...updated };
      }
    }
  }

  return {
    drafts: allDrafts,
    pageCount: maxPages,
    skippedHeaders,
  };
}
