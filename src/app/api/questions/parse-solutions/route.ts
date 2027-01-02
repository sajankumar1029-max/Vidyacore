import { NextRequest, NextResponse } from "next/server";
import path from "path";
import * as XLSX from "xlsx";
import mammoth from "mammoth";
import { requireApiUser, ADMIN_ROLES } from "@/lib/auth";
import { callGeminiGenerateContent, parseGeminiJsonSafe } from "@/lib/gemini-client";
import {
  AnswerKeyEntry,
  normalizeMathText,
  parseAnswerAndSolutionBundle,
  parseManualAnswerKey,
} from "@/lib/question-parser";

export const maxDuration = 60;

const IMAGE_EXTS = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp"]);
const SHEET_EXTS = new Set([".xlsx", ".xls", ".csv"]);

interface GeminiSolutionItem {
  qNum?: number | string;
  answer?: string | number | null;
  type?: string;
  solutionText?: string;
}

async function extractSolutionsWithGemini(
  buffer: Buffer,
  mimeType: string,
  pageNumber?: number
): Promise<{
  answers: Record<number, AnswerKeyEntry>;
  solutions: Record<number, string>;
  error?: string;
} | null> {
  if (!process.env.GEMINI_API_KEY) return null;

  try {
    const pageCtx = pageNumber ? ` (page ${pageNumber})` : "";
    const prompt = [
      `You are an expert mathematical typesetter and Answer Key / Solutions digitizer for Indian coaching institutes (Narayana, Allen, Resonance, Aakash, JEE, NEET, CBSE).`,
      `Extract EVERY explicitly printed Answer Key entry and EVERY step-by-step Solution/Hint visible in this document/image${pageCtx}.`,
      ``,
      `CRITICAL ANSWER KEY RULES (ZERO GUESSING):`,
      `1. Match each entry to its exact printed question number "qNum" (integer 1..250).`,
      `2. Read "answer" ONLY from an explicitly printed Answer/Key label or Answer Key table cell for that exact "qNum" (e.g. "Key: 2", "KEY: (2)", "Ans: B", "Ans. (A, C)", table row "1 | 2" or "1. B").`,
      `3. Many coaching PDFs label MCQ options 1), 2), 3), 4) and print "KEY: 2" or "Ans: (2)" -> ALWAYS map 1->"A", 2->"B", 3->"C", 4->"D" for SINGLE_CHOICE / MULTIPLE_CHOICE / ASSERTION_REASON / MATCH_FOLLOWING!`,
      `4. For INTEGER / NUMERICAL questions (no printed A/B/C/D or 1/2/3/4 options), output the exact numeric string (e.g. "5", "12.5", "-3") and set "type": "INTEGER" or "NUMERICAL".`,
      `5. NEVER confuse a question number, an option printed inside the question (like "1) 1/2"), or "(A)" inside "Assertion (A)" / "Both (A) and (R)" with the answer key!`,
      `6. If NO explicit Answer/Key is visibly printed for a question on this page, set "answer": null — NEVER solve or guess an answer on your own!`,
      ``,
      `CRITICAL SOLUTION TYPESETTING RULES:`,
      `7. For "solutionText": transcribe ONLY the actual step-by-step solution, hint, or explanation (under "Sol:", "SOL:", "Solution:", "Hint:", "Explanation:", "हल:").`,
      `8. DO NOT copy the repeated question stem, DO NOT copy the options list ("1) ... 2) ... 3) ... 4) ..."), and DO NOT include any lines belonging to a DIFFERENT question!`,
      `9. Typeset ALL mathematical expressions, fractions (e.g. $\\cos\\frac{12\\pi}{7}$, $\\frac{-1}{2}$), square roots, vectors, matrices, determinants, integrals, limits, summations, Greek letters, superscripts, subscripts, and chemical formulas in clean KaTeX LaTeX wrapped in single dollar signs $...$.`,
      `10. Preserve English or Hindi (Devanagari) wording accurately. Use real newline characters (never literal "\\n"). IGNORE institute logos, watermarks, headers, footers, QR codes, URLs, and promotional banners.`,
      `11. If this page contains only an Answer Key table (no prose solutions), leave "solutionText": "".`,
      ``,
      `Return STRICT JSON ARRAY only (no markdown fences):`,
      `[`,
      `  { "qNum": 1, "answer": "B", "type": "SINGLE_CHOICE", "solutionText": "$\\cos\\frac{12\\pi}{7} + \\cos\\frac{10\\pi}{7} + \\cos\\frac{6\\pi}{7} = -\\frac{1}{2}$" },`,
      `  { "qNum": 2, "answer": "A, C", "type": "MULTIPLE_CHOICE", "solutionText": "..." },`,
      `  { "qNum": 3, "answer": "5", "type": "INTEGER", "solutionText": "..." }`,
      `]`,
    ].join("\n");

    const ai = await callGeminiGenerateContent({
      parts: [
        { text: prompt },
        {
          inlineData: {
            mimeType: mimeType === "image/jpg" ? "image/jpeg" : mimeType.split(";")[0],
            data: buffer.toString("base64"),
          },
        },
      ],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: "application/json",
      },
    });
    if (!ai.ok || !ai.text) {
      return { answers: {}, solutions: {}, error: ai.error || "AI request failed." };
    }

    const parsed = parseGeminiJsonSafe<unknown>(ai.text);
    const arr: GeminiSolutionItem[] = Array.isArray(parsed)
      ? (parsed as GeminiSolutionItem[])
      : parsed && typeof parsed === "object"
      ? [parsed as GeminiSolutionItem]
      : [];

    const answers: Record<number, AnswerKeyEntry> = {};
    const solutions: Record<number, string> = {};

    for (const item of arr) {
      const qNum = Number(item?.qNum);
      if (!Number.isFinite(qNum) || qNum < 1 || qNum > 250) continue;

      if (item.answer !== undefined && item.answer !== null && String(item.answer).trim() !== "") {
        const rawAns = String(item.answer).trim();
        const isExplicitNumeric =
          item.type === "INTEGER" || item.type === "NUMERICAL";
        if (isExplicitNumeric && /^-?\d+(?:\.\d+)?$/.test(rawAns)) {
          const v = Number(rawAns);
          answers[qNum] = { kind: "number", value: v, isInteger: Number.isInteger(v) };
        } else {
          // Guard against "null" / "N/A" text strings
          if (!/^(?:null|none|n\/?a|\?|-)$/i.test(rawAns)) {
            const map = parseManualAnswerKey(`${qNum}. ${rawAns}`);
            if (map[qNum]) {
              answers[qNum] = map[qNum];
            }
          }
        }
      }

      if (typeof item.solutionText === "string" && item.solutionText.trim()) {
        solutions[qNum] = normalizeMathText(item.solutionText).trim();
      }
    }

    return { answers, solutions };
  } catch (err) {
    console.warn("Gemini solution extraction skipped:", err);
    return {
      answers: {},
      solutions: {},
      error: err instanceof Error ? err.message : "Failed to parse AI response.",
    };
  }
}

async function extractPdfText(buffer: Buffer): Promise<string> {
  try {
    const { extractText, getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(new Uint8Array(buffer));
    const { text } = await extractText(pdf, { mergePages: false });
    if (Array.isArray(text)) return text.join("\n\n");
    return typeof text === "string" ? text : String(text || "");
  } catch {
    return "";
  }
}

export async function GET() {
  const { error } = await requireApiUser([...ADMIN_ROLES, "TEACHER"]);
  if (error) return error;
  return NextResponse.json({
    configured: Boolean(process.env.GEMINI_API_KEY),
  });
}

export async function POST(req: NextRequest) {
  const { error } = await requireApiUser([...ADMIN_ROLES, "TEACHER"]);
  if (error) return error;

  try {
    const contentType = req.headers.get("content-type") || "";
    if (!contentType.includes("multipart/form-data")) {
      const body = (await req.json()) as {
        text?: string;
        imageBase64?: string;
        mimeType?: string;
        pageNumber?: number;
      };

      // Per-page Vision AI mode (fast, zero timeouts, textbook-quality LaTeX solutions & exact KEY mapping!)
      if (body?.imageBase64) {
        if (!process.env.GEMINI_API_KEY) {
          return NextResponse.json(
            { configured: false, error: "GEMINI_API_KEY is not configured." },
            { status: 503 }
          );
        }
        const buf = Buffer.from(body.imageBase64, "base64");
        const aiRes = await extractSolutionsWithGemini(
          buf,
          body.mimeType || "image/jpeg",
          body.pageNumber
        );
        if (!aiRes || (aiRes.error && Object.keys(aiRes.answers).length === 0 && Object.keys(aiRes.solutions).length === 0)) {
          return NextResponse.json(
            { error: aiRes?.error || "Could not read solutions on this page." },
            { status: 502 }
          );
        }
        return NextResponse.json({
          configured: true,
          answers: aiRes.answers,
          solutions: aiRes.solutions,
          answerCount: Object.keys(aiRes.answers).length,
          solutionCount: Object.keys(aiRes.solutions).length,
          engine: "GEMINI_PAGE_AI",
        });
      }

      const rawText = String(body?.text || "").trim();
      if (!rawText) {
        return NextResponse.json({ error: "Please paste Answer Key or Solutions text." }, { status: 400 });
      }
      const bundle = parseAnswerAndSolutionBundle(rawText);
      return NextResponse.json({
        answers: bundle.answers,
        solutions: bundle.solutions,
        answerCount: Object.keys(bundle.answers).length,
        solutionCount: Object.keys(bundle.solutions).length,
        engine: "TEXT_PARSER",
      });
    }

    const formData = await req.formData();
    const pastedText = String(formData.get("text") || "").trim();
    const files = formData.getAll("files").filter((f): f is File => f instanceof File);
    const singleFile = formData.get("file");
    if (files.length === 0 && singleFile instanceof File) files.push(singleFile);

    if (files.length === 0 && !pastedText) {
      return NextResponse.json(
        { error: "Please upload an Answer Key / Solution file or paste text." },
        { status: 400 }
      );
    }

    const answers: Record<number, AnswerKeyEntry> = {};
    const solutions: Record<number, string> = {};
    const engines: string[] = [];

    if (pastedText) {
      const bundle = parseAnswerAndSolutionBundle(pastedText);
      Object.assign(answers, bundle.answers);
      Object.assign(solutions, bundle.solutions);
      engines.push("TEXT_PARSER");
    }

    for (const file of files.slice(0, 10)) {
      if (file.size > 15 * 1024 * 1024) {
        return NextResponse.json({ error: `File "${file.name}" exceeds 15 MB.` }, { status: 400 });
      }
      const ext = path.extname(file.name).toLowerCase();
      const buf = Buffer.from(await file.arrayBuffer());

      // Image / Screenshot Answer Key or Solution page
      if (IMAGE_EXTS.has(ext) || file.type.startsWith("image/")) {
        const aiRes = await extractSolutionsWithGemini(buf, file.type || "image/png");
        if (aiRes && (Object.keys(aiRes.answers).length > 0 || Object.keys(aiRes.solutions).length > 0)) {
          Object.assign(answers, aiRes.answers);
          Object.assign(solutions, aiRes.solutions);
          engines.push("GEMINI_VISION_AI");
        }
        continue;
      }

      // PDF Answer Key / Solution booklet
      if (ext === ".pdf" || file.type === "application/pdf") {
        const preExtractedCount =
          Object.keys(answers).length + Object.keys(solutions).length;
        // If browser column-aware pdfjs already extracted rich answers & solutions, keep them immediately!
        if (preExtractedCount >= 3 && Object.keys(solutions).length >= 1) {
          engines.push("COLUMN_PDF_PARSER");
          continue;
        }
        // Try server text extraction preserving page breaks
        const pdfText = await extractPdfText(buf);
        const textBundle = pdfText ? parseAnswerAndSolutionBundle(pdfText) : { answers: {}, solutions: {} };
        const textSolCount = Object.keys(textBundle.solutions).length;
        const textTotal = Object.keys(textBundle.answers).length + textSolCount;

        // Use Gemini Vision AI when scanned / image-only / very few solutions found
        if (process.env.GEMINI_API_KEY && (textTotal < 2 || (textSolCount === 0 && buf.length < 3 * 1024 * 1024))) {
          const aiRes = await extractSolutionsWithGemini(buf, "application/pdf");
          if (aiRes && (Object.keys(aiRes.answers).length > 0 || Object.keys(aiRes.solutions).length > 0)) {
            Object.assign(answers, textBundle.answers, aiRes.answers);
            Object.assign(solutions, textBundle.solutions, aiRes.solutions);
            engines.push("GEMINI_PDF_AI");
            continue;
          }
        }
        Object.assign(answers, textBundle.answers);
        Object.assign(solutions, textBundle.solutions);
        engines.push("PDF_TEXT_PARSER");
        continue;
      }

      // Word (.docx)
      if (ext === ".docx") {
        const doc = await mammoth.extractRawText({ buffer: buf });
        const bundle = parseAnswerAndSolutionBundle(doc.value || "");
        Object.assign(answers, bundle.answers);
        Object.assign(solutions, bundle.solutions);
        engines.push("WORD_PARSER");
        continue;
      }

      // Spreadsheet (.xlsx, .xls, .csv)
      if (SHEET_EXTS.has(ext)) {
        const wb = XLSX.read(buf, { type: "buffer" });
        const sheet = wb.Sheets[wb.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" });
        for (let i = 0; i < rows.length; i++) {
          const r = rows[i];
          const get = (...keys: string[]) => {
            for (const k of keys) {
              const mk = Object.keys(r).find((rk) => rk.trim().toLowerCase() === k.toLowerCase());
              if (mk && r[mk] !== undefined && String(r[mk]).trim() !== "") return String(r[mk]).trim();
            }
            return "";
          };
          const qNum = Number(get("q", "qno", "qnum", "question", "question_no", "sr", "sno", "no")) || i + 1;
          const ansRaw = get("answer", "ans", "key", "correct", "उत्तर");
          const solRaw = get("solution", "sol", "explanation", "hint", "हल", "व्याख्या");
          if (ansRaw) {
            const m = parseManualAnswerKey(`${qNum}. ${ansRaw}`);
            if (m[qNum]) answers[qNum] = m[qNum];
          }
          if (solRaw) {
            solutions[qNum] = normalizeMathText(solRaw).trim();
          }
        }
        engines.push("EXCEL_PARSER");
        continue;
      }

      // Plain text / Markdown
      const txt = buf.toString("utf8");
      const bundle = parseAnswerAndSolutionBundle(txt);
      Object.assign(answers, bundle.answers);
      Object.assign(solutions, bundle.solutions);
      engines.push("TEXT_PARSER");
    }

    return NextResponse.json({
      answers,
      solutions,
      answerCount: Object.keys(answers).length,
      solutionCount: Object.keys(solutions).length,
      engine: Array.from(new Set(engines)).join("+") || "NONE",
    });
  } catch (err) {
    console.error("parse-solutions error:", err);
    return NextResponse.json(
      { error: "Failed to parse Answer Key / Solution file." },
      { status: 500 }
    );
  }
}
