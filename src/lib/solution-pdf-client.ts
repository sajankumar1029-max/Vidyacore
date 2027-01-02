"use client";

import type { AnswerKeyEntry } from "./question-parser";

export interface ParsedSolutionUploadResult {
  answers: Record<string, AnswerKeyEntry>;
  solutions: Record<string, string>;
  engine: string;
  failedPages?: number;
}

async function safeReadJsonLocal(res: Response): Promise<Record<string, unknown>> {
  const raw = await res.text();
  try {
    return raw ? JSON.parse(raw) : {};
  } catch {
    return { error: `Unexpected server response (${res.status}).` };
  }
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

/**
 * Parses one or more uploaded Answer Key / Hints & Solutions files (PDF, photo, Word, Excel, TXT).
 *
 * For PDFs when Gemini Vision AI is configured:
 * - Renders each page as a watermark-cleaned crisp JPEG in the browser
 * - Sends pages via a rolling 3-worker pool with automatic retry (up to 2 attempts/page)
 * - Typesets EVERY fraction, trig expression, integral, vector & chemical formula in KaTeX LaTeX
 * - Extracts ONLY explicit printed Answer/Key values (never guesses or marks random options!)
 *
 * Falls back cleanly to column-aware PDF text parsing if Vision AI is unavailable.
 */
export async function parseSolutionFilesSmart(
  files: File[],
  extraText?: string,
  onProgress?: (label: string) => void
): Promise<ParsedSolutionUploadResult> {
  const answers: Record<string, AnswerKeyEntry> = {};
  const solutions: Record<string, string> = {};
  const engines = new Set<string>();
  let failedPages = 0;

  const pdfFiles = files.filter(
    (f) => f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf")
  );
  const nonPdfFiles = files.filter(
    (f) => !(f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf"))
  );

  // Check if Gemini Vision AI is configured on the server
  let aiReady = false;
  if (pdfFiles.length > 0) {
    try {
      const chk = await fetch("/api/questions/parse-solutions");
      if (chk.ok) {
        const d = (await chk.json()) as { configured?: boolean };
        aiReady = Boolean(d?.configured);
      }
    } catch {
      aiReady = false;
    }
  }

  // 1. PDF files via per-page Gemini Vision AI (textbook-quality LaTeX + exact KEY mapping!)
  const fallbackPdfs: File[] = [];
  if (pdfFiles.length > 0 && aiReady) {
    const { renderPdfPagesAsImages } = await import("./pdf-visual-splitter");
    for (const pdfFile of pdfFiles) {
      try {
        const pageImgs = await renderPdfPagesAsImages(pdfFile, {
          maxPages: 35,
          targetWidth: 1500,
          onProgress,
        });
        if (pageImgs.length === 0) {
          fallbackPdfs.push(pdfFile);
          continue;
        }

        let done = 0;
        let nextIdx = 0;
        const total = pageImgs.length;
        const CONCURRENCY = Math.min(3, total);

        const worker = async () => {
          while (true) {
            const myIdx = nextIdx++;
            if (myIdx >= total) return;
            const pg = pageImgs[myIdx];
            let ok = false;

            for (let attempt = 0; attempt < 2 && !ok; attempt++) {
              if (attempt > 0) await sleep(1_500 * attempt);
              onProgress?.(
                `AI reading Answer Key & Solutions (${done}/${total} pages · ${Object.keys(answers).length} keys, ${Object.keys(solutions).length} sols)…`
              );
              try {
                const res = await fetch("/api/questions/parse-solutions", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    imageBase64: pg.base64,
                    mimeType: pg.mimeType,
                    pageNumber: pg.pageNumber,
                  }),
                  signal: AbortSignal.timeout(48_000),
                });
                const data = await safeReadJsonLocal(res);
                if (!res.ok) continue;

                const pgAns = (data.answers as Record<string, AnswerKeyEntry>) || {};
                const pgSol = (data.solutions as Record<string, string>) || {};
                for (const [k, v] of Object.entries(pgAns)) {
                  if (v && !answers[k]) answers[k] = v;
                }
                for (const [k, v] of Object.entries(pgSol)) {
                  if (typeof v === "string" && v.trim()) {
                    const clean = v.trim();
                    const prev = solutions[k] || "";
                    // Prefer richer/longer LaTeX solution if a question spans pages or repeats
                    if (!prev) {
                      solutions[k] = clean;
                    } else if (clean.length > prev.length && !prev.includes(clean)) {
                      solutions[k] = clean;
                    }
                  }
                }
                ok = true;
              } catch {
                // Retry next attempt
              }
            }

            done++;
            if (!ok) failedPages++;
            onProgress?.(
              `AI reading Answer Key & Solutions (${done}/${total} pages · ${Object.keys(answers).length} keys, ${Object.keys(solutions).length} sols)…`
            );
          }
        };

        await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
        engines.add("GEMINI_PAGE_AI");

        // If every single AI page failed, fall back safely to text parsing
        if (Object.keys(answers).length === 0 && Object.keys(solutions).length === 0) {
          fallbackPdfs.push(pdfFile);
        }
      } catch {
        fallbackPdfs.push(pdfFile);
      }
    }
  } else {
    fallbackPdfs.push(...pdfFiles);
  }

  // 2. Non-PDF files (images, Word .docx, Excel/CSV, TXT) + any fallback PDFs + optional pasted text
  const remainingFiles = [...nonPdfFiles, ...fallbackPdfs];
  if (remainingFiles.length > 0 || (extraText && extraText.trim())) {
    const fd = new FormData();
    const textParts: string[] = [];
    if (extraText && extraText.trim()) textParts.push(extraText.trim());
    if (fallbackPdfs.length > 0) {
      const { extractFullPdfTextColumnAware } = await import("./pdf-visual-splitter");
      for (const f of fallbackPdfs) {
        onProgress?.(`Reading text from ${f.name}…`);
        const colTxt = await extractFullPdfTextColumnAware(f);
        if (colTxt.trim()) textParts.push(colTxt.trim());
      }
    }
    for (const f of remainingFiles) fd.append("files", f);
    if (textParts.length > 0) fd.append("text", textParts.join("\n\n"));

    const res = await fetch("/api/questions/parse-solutions", {
      method: "POST",
      body: fd,
    });
    const data = await safeReadJsonLocal(res);
    if (res.ok) {
      const pAns = (data.answers as Record<string, AnswerKeyEntry>) || {};
      const pSol = (data.solutions as Record<string, string>) || {};
      for (const [k, v] of Object.entries(pAns)) {
        if (!answers[k]) answers[k] = v;
      }
      for (const [k, v] of Object.entries(pSol)) {
        if (typeof v === "string" && v.trim() && !solutions[k]) {
          solutions[k] = v.trim();
        }
      }
      if (data.engine) engines.add(String(data.engine));
    } else if (Object.keys(answers).length === 0 && Object.keys(solutions).length === 0) {
      throw new Error(String(data.error || "Could not parse Answer Key / Solution file."));
    }
  }

  return {
    answers,
    solutions,
    engine: Array.from(engines).join("+") || "NONE",
    failedPages,
  };
}
