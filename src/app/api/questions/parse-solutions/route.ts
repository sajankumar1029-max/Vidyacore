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
  mimeType: string
): Promise<{ answers: Record<number, AnswerKeyEntry>; solutions: Record<number, string> } | null> {
  if (!process.env.GEMINI_API_KEY) return null;

  try {
    const prompt = [
      "You are an expert exam Answer Key and Solutions digitizer for Indian coaching institutes (JEE, NEET, CBSE).",
      "Extract EVERY answer key entry and EVERY step-by-step solution visible in this document/image.",
      "RULES:",
      "1. Match each entry to its printed question number `qNum` (integer 1..250).",
      "2. For `answer`: use uppercase letters for MCQ (e.g. \"B\" for single correct, \"A, C\" for multiple correct — map (1)-(4) or (क)-(घ) to A-D), OR a number string for INTEGER/NUMERICAL (e.g. \"5\", \"12.5\"), OR null if no answer is shown for that question.",
      "3. For `solutionText`: transcribe the complete step-by-step solution verbatim in English or Hindi (Devanagari). Format ALL mathematical expressions, fractions, vectors, matrices, integrals, roots, Greek letters, and chemical formulas in clean KaTeX LaTeX wrapped in single dollar signs $...$. Do NOT solve or invent solutions that are NOT printed in this file — leave \"\" if absent.",
      "4. IGNORE coaching logos, headers, footers, QR codes, URLs, page numbers, and promotional text.",
      "5. Return STRICT JSON ARRAY only (no markdown fences):",
      "[",
      "  { \"qNum\": 1, \"answer\": \"B\", \"type\": \"SINGLE_CHOICE\", \"solutionText\": \"Using $F = ma$, ...\" },",
      "  { \"qNum\": 2, \"answer\": \"A, C\", \"type\": \"MULTIPLE_CHOICE\", \"solutionText\": \"...\" },",
      "  { \"qNum\": 3, \"answer\": \"5\", \"type\": \"INTEGER\", \"solutionText\": \"...\" }",
      "]",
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
    if (!ai.ok || !ai.text) return null;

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
          const map = parseManualAnswerKey(`${qNum}. ${rawAns}`);
          if (map[qNum]) {
            answers[qNum] = map[qNum];
          }
        }
      }

      if (typeof item.solutionText === "string" && item.solutionText.trim()) {
        solutions[qNum] = normalizeMathText(item.solutionText).trim();
      }
    }

    if (Object.keys(answers).length === 0 && Object.keys(solutions).length === 0) {
      return null;
    }
    return { answers, solutions };
  } catch (err) {
    console.warn("Gemini solution extraction skipped:", err);
    return null;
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

export async function POST(req: NextRequest) {
  const { error } = await requireApiUser([...ADMIN_ROLES, "TEACHER"]);
  if (error) return error;

  try {
    const contentType = req.headers.get("content-type") || "";
    if (!contentType.includes("multipart/form-data")) {
      const body = (await req.json()) as { text?: string };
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
        if (aiRes) {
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

        // Use Gemini Vision AI only when scanned / image-only / very few solutions found
        if (process.env.GEMINI_API_KEY && (textTotal < 2 || (textSolCount === 0 && buf.length < 3 * 1024 * 1024))) {
          const aiRes = await extractSolutionsWithGemini(buf, "application/pdf");
          if (aiRes) {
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
