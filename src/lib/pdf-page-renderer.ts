"use client";

import {
  detectSectionQuestionType,
  detectSectionSubject,
  isNoiseLine,
  isSectionHeaderLine,
  ParsedQuestionType,
} from "./question-parser";

export interface RenderedPdfPage {
  pageNumber: number;
  width: number;
  height: number;
  blob: Blob;
  ext: "webp" | "png";
  previewDataUrl: string;
  detectedQNums: number[];
}

export interface DetectedPdfQuestionMeta {
  qNum: number;
  pageNumber: number;
  subjectHint: string;
  typeHint: ParsedQuestionType;
}

const Q_ANCHOR_RE =
  /^(?:Q(?:uestion)?\s*\.?\s*(\d{1,3})\s*[\).:\-\s]|प्रश्न\s*\.?\s*(\d{1,3})\s*[\).:\-\s]|प्र\.?\s*(\d{1,3})\s*[\).:\-\s]|(\d{1,3})\s*\.(?!\d))/i;

const STOP_RE =
  /^(?:answer\s*key|answers?\s*key|उत्तर\s*माला|उत्तरमाला|space\s+for\s+rough\s+work|rough\s+work|रफ\s+कार्य|end\s+of\s+paper|paper\s+ends)\b/i;

function canvasToBlob(
  canvas: HTMLCanvasElement
): Promise<{ blob: Blob; ext: "webp" | "png"; previewDataUrl: string }> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (webpBlob) => {
        if (webpBlob && webpBlob.type === "image/webp") {
          resolve({
            blob: webpBlob,
            ext: "webp",
            previewDataUrl: canvas.toDataURL("image/webp", 0.88),
          });
        } else {
          canvas.toBlob(
            (pngBlob) => {
              if (!pngBlob) {
                reject(new Error("Failed to encode PDF page image."));
                return;
              }
              resolve({
                blob: pngBlob,
                ext: "png",
                previewDataUrl: canvas.toDataURL("image/png"),
              });
            },
            "image/png"
          );
        }
      },
      "image/webp",
      0.9
    );
  });
}

/**
 * Renders every page of an uploaded PDF at crisp Retina quality EXACTLY as printed
 * (preserving every equation, integral, matrix, vector, chemical structure, graph,
 * circuit, table, Hindi/English font & layout with ZERO OCR distortion).
 *
 * Also performs a lightweight text-layer scan purely to suggest question count &
 * page mapping — never modifies the printed page image.
 */
export async function renderPdfPagesExact(
  file: File,
  onProgress?: (label: string) => void
): Promise<{
  pages: RenderedPdfPage[];
  detectedQuestions: DetectedPdfQuestionMeta[];
  totalPagesInPdf: number;
  truncated: boolean;
}> {
  onProgress?.("Loading PDF renderer…");
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

  const arrayBuffer = await file.arrayBuffer();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(arrayBuffer) }).promise;
  const totalPagesInPdf = doc.numPages;
  const maxPages = Math.min(totalPagesInPdf, 25);

  const pages: RenderedPdfPage[] = [];
  const detectedQuestions: DetectedPdfQuestionMeta[] = [];
  const seenQNums = new Set<number>();
  let activeSubject = "";
  let activeType: ParsedQuestionType = "SINGLE_CHOICE";

  for (let pNum = 1; pNum <= maxPages; pNum++) {
    onProgress?.(`Rendering printed page ${pNum} of ${maxPages}…`);
    const page = await doc.getPage(pNum);
    const baseVp = page.getViewport({ scale: 1 });
    // Crisp high-DPI rendering capped at 1750px wide (razor sharp on iPad/desktop, fast upload)
    const scale = Math.min(2.1, Math.max(1.3, 1750 / Math.max(1, baseVp.width)));
    const vp = page.getViewport({ scale });

    const canvas = document.createElement("canvas");
    canvas.width = Math.round(vp.width);
    canvas.height = Math.round(vp.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) continue;

    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({ canvas, canvasContext: ctx, viewport: vp }).promise;

    const enc = await canvasToBlob(canvas);

    // Lightweight best-effort scan for question numbers & page mapping
    const pageQNums: number[] = [];
    try {
      const tc = await page.getTextContent();
      const linesMap = new Map<number, Array<{ x: number; str: string }>>();
      for (const it of tc.items as Array<{ str?: string; transform?: number[] }>) {
        if (!it.str || !it.str.trim() || !it.transform) continue;
        const tx = pdfjs.Util.transform(vp.transform, it.transform);
        const bucket = Math.round(tx[5] / 9);
        const arr = linesMap.get(bucket) || [];
        arr.push({ x: tx[4], str: it.str });
        linesMap.set(bucket, arr);
      }
      const sortedBuckets = Array.from(linesMap.keys()).sort((a, b) => a - b);
      let stopped = false;

      // Determine left/right column margins roughly so both 1-col & 2-col PDFs detect Q numbers
      for (const bk of sortedBuckets) {
        if (stopped) break;
        const lineItems = (linesMap.get(bk) || []).sort((a, b) => a.x - b.x);
        const fullLine = lineItems.map((x) => x.str).join(" ").replace(/\s+/g, " ").trim();
        if (!fullLine) continue;

        if (STOP_RE.test(fullLine)) {
          stopped = true;
          break;
        }
        if (isSectionHeaderLine(fullLine)) {
          const sHit = detectSectionSubject(fullLine);
          const tHit = detectSectionQuestionType(fullLine);
          if (sHit) activeSubject = sHit;
          if (tHit) activeType = tHit;
          continue;
        }
        if (isNoiseLine(fullLine)) continue;

        // Check both start of line and potential 2nd-column start inside same Y bucket
        const chunks: string[] = [];
        let cur = "";
        let prevX = -1;
        for (const it of lineItems) {
          if (prevX >= 0 && it.x - prevX > canvas.width * 0.22) {
            if (cur.trim()) chunks.push(cur.trim());
            cur = it.str;
          } else {
            cur += (cur ? " " : "") + it.str;
          }
          prevX = it.x;
        }
        if (cur.trim()) chunks.push(cur.trim());

        for (const chunk of chunks) {
          const m = Q_ANCHOR_RE.exec(chunk);
          if (!m) continue;
          const qNum = Number(m[1] || m[2] || m[3] || m[4]);
          if (!qNum || qNum < 1 || qNum > 200) continue;
          if (seenQNums.has(qNum)) continue;
          // Reject obvious non-sequential figure numbers (e.g. Q1 -> Q95)
          if (detectedQuestions.length > 0) {
            const maxSoFar = Math.max(...detectedQuestions.map((d) => d.qNum));
            if (qNum > maxSoFar + 20) continue;
          }
          seenQNums.add(qNum);
          pageQNums.push(qNum);
          detectedQuestions.push({
            qNum,
            pageNumber: pNum,
            subjectHint: activeSubject || "",
            typeHint: activeType,
          });
        }
      }
    } catch {
      // Scanned / image-only PDFs work completely fine without a text layer
    }

    pages.push({
      pageNumber: pNum,
      width: canvas.width,
      height: canvas.height,
      blob: enc.blob,
      ext: enc.ext,
      previewDataUrl: enc.previewDataUrl,
      detectedQNums: pageQNums.sort((a, b) => a - b),
    });
  }

  detectedQuestions.sort((a, b) => a.qNum - b.qNum);

  return {
    pages,
    detectedQuestions,
    totalPagesInPdf,
    truncated: totalPagesInPdf > maxPages,
  };
}
