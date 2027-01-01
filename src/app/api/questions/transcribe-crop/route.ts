import { NextRequest, NextResponse } from "next/server";
import { requireApiUser, ADMIN_ROLES } from "@/lib/auth";
import { readStoredFile } from "@/lib/storage";
import { normalizeMathText } from "@/lib/question-parser";
import {
  callGeminiGenerateContent,
  getGeminiModelChain,
  parseGeminiJsonSafe,
} from "@/lib/gemini-client";

export const maxDuration = 60;

const SAFE_QUESTION_FILE_RE = /^[a-zA-Z0-9._-]+\.(png|jpe?g|webp|gif|bmp)$/i;

const VALID_TYPES = new Set([
  "SINGLE_CHOICE",
  "MULTIPLE_CHOICE",
  "INTEGER",
  "NUMERICAL",
  "ASSERTION_REASON",
  "MATCH_FOLLOWING",
  "PARAGRAPH",
]);

function extractStoredFilename(imageUrl: string): { folder: string; filename: string } | null {
  if (!imageUrl) return null;
  const clean = imageUrl.split("?")[0].split("#")[0];
  const m = /^\/api\/files\/([a-zA-Z0-9_-]+)\/([a-zA-Z0-9._-]+)$/.exec(clean);
  if (!m) return null;
  if (!SAFE_QUESTION_FILE_RE.test(m[2])) return null;
  return { folder: m[1], filename: m[2] };
}

function clampBox(raw: unknown): [number, number, number, number] | null {
  if (!Array.isArray(raw) || raw.length !== 4) return null;
  const nums = raw.map((v) => Number(v));
  if (nums.some((n) => !Number.isFinite(n))) return null;
  const ymin = Math.max(0, Math.min(980, nums[0]));
  const xmin = Math.max(0, Math.min(980, nums[1]));
  const ymax = Math.max(ymin + 30, Math.min(1000, nums[2]));
  const xmax = Math.max(xmin + 30, Math.min(1000, nums[3]));
  // Reject degenerate or full-image boxes
  const areaRatio = ((ymax - ymin) * (xmax - xmin)) / 1_000_000;
  if (areaRatio < 0.015 || areaRatio > 0.88) return null;
  return [ymin, xmin, ymax, xmax];
}

export async function GET() {
  const { error } = await requireApiUser([...ADMIN_ROLES, "TEACHER"]);
  if (error) return error;
  return NextResponse.json({
    configured: Boolean(process.env.GEMINI_API_KEY),
    model: getGeminiModelChain()[0],
  });
}

export async function POST(req: NextRequest) {
  const { error } = await requireApiUser([...ADMIN_ROLES, "TEACHER"]);
  if (error) return error;

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      {
        configured: false,
        error:
          "Vision AI is not enabled yet. Add GEMINI_API_KEY (free key from Google AI Studio) in Vercel → Settings → Environment Variables and redeploy to auto-type equations, diagrams & options.",
      },
      { status: 503 }
    );
  }

  try {
    let buffer: Buffer | null = null;
    let mimeType = "image/png";
    let defaultMedium: "ENGLISH" | "HINDI" = "ENGLISH";
    let examTrack = "JEE_MAIN";

    const contentType = req.headers.get("content-type") || "";
    if (contentType.includes("multipart/form-data")) {
      const fd = await req.formData();
      const file = fd.get("file");
      if (file instanceof File) {
        buffer = Buffer.from(await file.arrayBuffer());
        mimeType = file.type || "image/png";
      }
      defaultMedium = String(fd.get("medium") || "ENGLISH").toUpperCase() === "HINDI" ? "HINDI" : "ENGLISH";
      examTrack = String(fd.get("examTrack") || "JEE_MAIN");
    } else {
      const body = (await req.json()) as {
        imageUrl?: string;
        medium?: string;
        examTrack?: string;
      };
      defaultMedium = String(body.medium || "ENGLISH").toUpperCase() === "HINDI" ? "HINDI" : "ENGLISH";
      examTrack = String(body.examTrack || "JEE_MAIN");

      const ref = extractStoredFilename(String(body.imageUrl || ""));
      if (!ref) {
        return NextResponse.json({ error: "Invalid question image URL." }, { status: 400 });
      }
      const stored = await readStoredFile(ref.folder, ref.filename);
      if (!stored) {
        return NextResponse.json({ error: "Question image not found in storage." }, { status: 404 });
      }
      buffer = stored.buffer;
      mimeType = stored.mimeType || "image/png";
    }

    if (!buffer || buffer.length === 0) {
      return NextResponse.json({ error: "Missing question image." }, { status: 400 });
    }

    const instruction = [
      `You are an expert mathematical typesetter and exam paper digitizer for Indian coaching institutes (${examTrack}).`,
      `Transcribe the SINGLE question shown in this cropped image with 100% accuracy.`,
      ``,
      `RULES:`,
      `1. Remove the leading question number (e.g. "6.", "Q6.", "प्रश्न 6.") from "prompt".`,
      `2. Preserve English or Hindi (Devanagari) wording verbatim as printed. Use real newline characters inside JSON strings (never double-escaped "\\n"). COMPLETELY IGNORE any coaching institute logo, watermark, header, footer, website URL, QR code, contact number, "Marks vs Rank Range" table, motivational slogan ("Dream Big... Aim High"), or promotional marketing banner that happens to appear inside this image — do NOT include it in "prompt", "options", or "diagramBox".`,
      `3. Format ALL mathematical expressions, vectors, unit vectors, fractions, square roots, superscripts, subscripts, matrices, determinants, integrals, limits, summations, absolute values, Greek letters, sets, and chemical formulas in clean KaTeX LaTeX wrapped in single dollar signs $...$ (for example: $\\vec{a} = 2\\hat{i} - \\hat{j} - \\hat{k}$, $\\lambda \\in \\mathbb{R}$, $\\frac{1}{\\sqrt{14}}$, $|\\vec{v}|$, $\\frac{\\sqrt{21}}{2}$, $\\frac{\sqrt{35}}{2}$, $\\int_0^\\pi \\sin\\theta\\,d\\theta$).`,
      `4. Separate options cleanly into the "options" array as A, B, C, D (mapping (1)-(4) or (क)-(घ) to A-D). Strip option prefixes like "A)" or "(1)" from each option's text. Options must NEVER appear inside "prompt".`,
      `5. For INTEGER or NUMERICAL questions (no printed A/B/C/D options), set "options": [].`,
      `6. Do NOT solve or guess the answer: set "isCorrect": false on every option and "numericalAnswer": null unless an answer key is visibly printed inside this crop.`,
      `7. Set "hasDiagram": true ONLY if the QUESTION ITSELF contains a scientific/mathematical figure, geometry shape, graph, plot, circuit/logic-gate diagram, free-body diagram, ray diagram, question-specific data table, or drawn chemical ring/structure. Set "hasDiagram": false for plain typed equations, vectors, fractions, AND NEVER set true for promotional posters, coaching/NTA branding banners, faint background watermarks (e.g. institute logos, books, stars, or text behind questions), "Marks vs Rank" charts, rank tables, QR codes, headers, footers, or logos.`,
      `8. If "hasDiagram" is true, return "diagramBox": [ymin, xmin, ymax, xmax] as integers normalized 0 to 1000 enclosing the ENTIRE diagram including ALL outer labels (A, B, Y, axis numbers like 1 2 3 4 5, V (m^3), arrowheads), wires, gate edges, and bottom borders with comfortable white clearance (never slice off the bottom or sides!). "ymin" MUST start strictly BELOW the lowest baseline and descenders (g, j, p, q, y) of the last line of question text — leave a clean gap above the diagram so NO word, letter, or sliced half-line of the question sentence EVER appears inside "diagramBox"! If the OPTIONS (A/B/C/D) are plain text/math equations, stop strictly ABOVE the options row. If the OPTIONS (A/B/C/D) themselves are drawn graphs/circuits/structures/tables that cannot be written cleanly in text, include the ENTIRE full-width grid of ALL 4 options (A, B, C, and D — never slice off A/C or B/D!). Otherwise set "diagramBox": null.`,
      `9. For multi-compound chemistry/physics questions containing multiple drawn structures/diagrams labeled (I), (II), (III), (IV), (V), (VI), etc.: DO NOT write empty "(I)", "(II)", "(III)" lines in "prompt" — keep "prompt" as clean prose only (and do NOT use markdown underscores like "_correct_" or literal "\\n" text). Make "diagramBox" span ALL rows of drawn structures from top row through the bottom-most row and labels (including (IV), (V), (VI) below row 1!).`,
      ``,
      `Return STRICT JSON only (no markdown fences):`,
      `{`,
      `  "prompt": "...",`,
      `  "type": "SINGLE_CHOICE" | "MULTIPLE_CHOICE" | "INTEGER" | "NUMERICAL" | "ASSERTION_REASON" | "MATCH_FOLLOWING" | "PARAGRAPH",`,
      `  "subjectHint": "Physics" | "Chemistry" | "Mathematics" | "Biology" | "General",`,
      `  "medium": "ENGLISH" | "HINDI",`,
      `  "options": [{"label":"A","text":"...","isCorrect":false},{"label":"B","text":"...","isCorrect":false},{"label":"C","text":"...","isCorrect":false},{"label":"D","text":"...","isCorrect":false}],`,
      `  "numericalAnswer": null,`,
      `  "hasDiagram": false,`,
      `  "diagramBox": null`,
      `}`,
      `Default medium if ambiguous: ${defaultMedium}.`,
    ].join("\n");

    const ai = await callGeminiGenerateContent({
      apiKey,
      parts: [
        { text: instruction },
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
      return NextResponse.json(
        { error: ai.error || "Vision AI request failed." },
        { status: ai.status >= 400 && ai.status < 600 ? ai.status : 502 }
      );
    }

    const rawText = ai.text;

    const parsed = parseGeminiJsonSafe<Record<string, unknown>>(rawText);
    const qType = VALID_TYPES.has(String(parsed?.type || ""))
      ? String(parsed.type)
      : "SINGLE_CHOICE";
    const isNum = qType === "INTEGER" || qType === "NUMERICAL";

    const options =
      !isNum && Array.isArray(parsed?.options)
        ? parsed.options
            .slice(0, 4)
            .map((o: { label?: string; text?: string; isCorrect?: boolean }, i: number) => ({
              label: ["A", "B", "C", "D"][i] || String(o?.label || i + 1),
              text: normalizeMathText(String(o?.text || "")).trim(),
              isCorrect: Boolean(o?.isCorrect),
            }))
        : [];

    const hasDiagram = Boolean(parsed?.hasDiagram);
    const diagramBox = hasDiagram ? clampBox(parsed?.diagramBox) : null;

    return NextResponse.json({
      configured: true,
      prompt: normalizeMathText(String(parsed?.prompt || "")).trim(),
      type: qType,
      subjectHint: String(parsed?.subjectHint || "General"),
      medium: parsed?.medium === "HINDI" ? "HINDI" : "ENGLISH",
      options,
      numericalAnswer:
        isNum && typeof parsed?.numericalAnswer === "number" && Number.isFinite(parsed.numericalAnswer)
          ? parsed.numericalAnswer
          : null,
      hasDiagram,
      diagramBox,
      ocrEngine: "GEMINI_VISION_OCR",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to transcribe question image.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
