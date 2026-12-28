import { NextRequest, NextResponse } from "next/server";
import { requireApiUser, ADMIN_ROLES } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { saveUploadedFile } from "@/lib/storage";
import {
  detectSubjectFromText,
  parseRawQuestionText,
  ParsedDraftQuestion,
  sortQuestionsForExam,
} from "@/lib/question-parser";

const IMAGE_MIME_ALLOWED = new Set(["image/png", "image/jpeg", "image/jpg", "image/webp"]);

async function extractWithGeminiVision(
  buffer: Buffer,
  mimeType: string,
  examTrack: string,
  defaultMedium: string
): Promise<Partial<ParsedDraftQuestion> | null> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;

  try {
    const prompt = [
      `You are an expert OCR and exam question parser for Indian coaching institutes (${examTrack}).`,
      `Examine this question photo or screenshot carefully. Preserve Hindi (Devanagari) or English text verbatim as shown in the image.`,
      `Return STRICT JSON only (no markdown fences) with these keys:`,
      `{`,
      `  "prompt": "full question text without options",`,
      `  "type": "SINGLE_CHOICE" | "MULTIPLE_CHOICE" | "INTEGER" | "NUMERICAL" | "ASSERTION_REASON" | "MATCH_FOLLOWING" | "PARAGRAPH",`,
      `  "difficulty": "EASY" | "MEDIUM" | "HARD",`,
      `  "subjectHint": "Physics" | "Chemistry" | "Mathematics" | "Biology" | "General",`,
      `  "medium": "ENGLISH" | "HINDI",`,
      `  "options": [{"label":"A","text":"...","isCorrect":false},{"label":"B","text":"...","isCorrect":false},{"label":"C","text":"...","isCorrect":false},{"label":"D","text":"...","isCorrect":false}],`,
      `  "numericalAnswer": null,`,
      `  "solutionText": "brief hint or solution if clearly solvable, else empty string"`,
      `}`,
      `If no options are visible in the image (e.g. diagram-only or cropped screenshot), set prompt clearly describing what is visible or "Refer to attached image for question", and still provide 4 empty placeholder options A/B/C/D for MCQ. Default medium if unclear: ${defaultMedium}.`,
    ].join("\n");

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                {
                  inlineData: {
                    mimeType: mimeType === "image/jpg" ? "image/jpeg" : mimeType,
                    data: buffer.toString("base64"),
                  },
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: "application/json",
          },
        }),
      }
    );

    if (!res.ok) return null;
    const data = await res.json();
    const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!raw) return null;
    const parsed = JSON.parse(raw.replace(/^```json\s*|\s*```$/g, "").trim());
    return {
      prompt: typeof parsed.prompt === "string" ? parsed.prompt : undefined,
      type: parsed.type,
      difficulty: parsed.difficulty,
      subjectHint: parsed.subjectHint,
      medium: parsed.medium === "HINDI" ? "HINDI" : "ENGLISH",
      options: Array.isArray(parsed.options) ? parsed.options : undefined,
      numericalAnswer:
        typeof parsed.numericalAnswer === "number" ? parsed.numericalAnswer : null,
      solutionText: typeof parsed.solutionText === "string" ? parsed.solutionText : "",
    };
  } catch (err) {
    console.warn("Gemini vision OCR skipped:", err);
    return null;
  }
}

export async function POST(req: NextRequest) {
  const { user, error } = await requireApiUser([...ADMIN_ROLES, "TEACHER"]);
  if (error) return error;

  try {
    const formData = await req.formData();
    const files = formData.getAll("files").filter((f): f is File => f instanceof File);
    const singleFile = formData.get("file");
    if (files.length === 0 && singleFile instanceof File) {
      files.push(singleFile);
    }

    if (files.length === 0) {
      return NextResponse.json(
        { error: "Please attach at least one question photo or screenshot." },
        { status: 400 }
      );
    }
    if (files.length > 20) {
      return NextResponse.json(
        { error: "Upload up to 20 question images at a time." },
        { status: 400 }
      );
    }

    const defaultMedium =
      String(formData.get("defaultMedium") || "ENGLISH").toUpperCase() === "HINDI"
        ? "HINDI"
        : "ENGLISH";
    const defaultSubjectId = String(formData.get("defaultSubjectId") || "");
    const examTrack = String(formData.get("examTrack") || "JEE_MAIN");

    const subjects = await prisma.subject.findMany({
      where: { instituteId: user.instituteId },
      include: { chapters: { orderBy: { orderIndex: "asc" }, take: 5 } },
      orderBy: { name: "asc" },
    });

    const hasGemini = Boolean(process.env.GEMINI_API_KEY);
    const drafts: Array<
      ParsedDraftQuestion & {
        subjectId: string;
        chapterId: string;
        subjectName: string;
        ocrEngine: string;
      }
    > = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (!IMAGE_MIME_ALLOWED.has(file.type) && !/\.(png|jpe?g|webp)$/i.test(file.name)) {
        continue;
      }
      if (file.size > 10 * 1024 * 1024) {
        return NextResponse.json(
          { error: `Image "${file.name}" exceeds the 10 MB limit.` },
          { status: 400 }
        );
      }

      const buf = Buffer.from(await file.arrayBuffer());
      const saved = await saveUploadedFile(file, "questions");

      // Attempt Gemini Vision OCR when configured
      const aiData = hasGemini
        ? await extractWithGeminiVision(buf, file.type || "image/png", examTrack, defaultMedium)
        : null;

      // Fallback heuristic based on filename & defaults (never fails!)
      const cleanName = file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();
      const parsedFallback = parseRawQuestionText(
        cleanName.length >= 6 && !/^img|^image|^screenshot|^photo/i.test(cleanName) ? cleanName : "",
        defaultMedium === "HINDI"
          ? `चित्र आधारित प्रश्न ${i + 1} (कृपया नीचे संलग्न फ़ोटो देखें)`
          : `Question ${i + 1} — Refer to attached image`
      );

      const subjectHint = aiData?.subjectHint || detectSubjectFromText(cleanName);
      const matchedSubject =
        subjects.find((s) => s.name.toLowerCase().includes(subjectHint.toLowerCase())) ||
        subjects.find((s) => s.id === defaultSubjectId) ||
        subjects[0];

      const resolvedMedium = aiData?.medium || defaultMedium;
      const resolvedType = aiData?.type || parsedFallback.type;
      const resolvedDiff = aiData?.difficulty || parsedFallback.difficulty;
      const isNumeric = resolvedType === "INTEGER" || resolvedType === "NUMERICAL";

      const resolvedOptions = isNumeric
        ? []
        : aiData?.options && aiData.options.length > 0
        ? aiData.options.map((o, idx) => ({
            label: o.label || ["A", "B", "C", "D"][idx] || String(idx + 1),
            text: o.text || (resolvedMedium === "HINDI" ? `विकल्प ${["A", "B", "C", "D"][idx]}` : `Option ${["A", "B", "C", "D"][idx]}`),
            isCorrect: Boolean(o.isCorrect),
          }))
        : ["A", "B", "C", "D"].map((label, idx) => ({
            label,
            text: resolvedMedium === "HINDI" ? `विकल्प ${label}` : `Option ${label}`,
            isCorrect: idx === 0,
          }));

      // Guarantee at least one correct option is checked for MCQs if none marked
      if (!isNumeric && !resolvedOptions.some((o) => o.isCorrect) && resolvedOptions[0]) {
        resolvedOptions[0].isCorrect = true;
      }

      drafts.push({
        imageUrl: saved.fileUrl,
        fileName: file.name,
        prompt: aiData?.prompt || parsedFallback.prompt,
        type: resolvedType,
        difficulty: resolvedDiff,
        subjectHint,
        subjectId: matchedSubject?.id || "",
        chapterId: matchedSubject?.chapters[0]?.id || "",
        subjectName: matchedSubject?.name || subjectHint,
        medium: resolvedMedium,
        options: resolvedOptions,
        numericalAnswer: aiData?.numericalAnswer ?? parsedFallback.numericalAnswer ?? null,
        solutionText: aiData?.solutionText || "",
        ocrEngine: aiData ? "GEMINI_VISION_OCR" : "SMART_IMAGE_AUTO_ARRANGE",
      });
    }

    // Automatically arrange all uploaded screenshot questions in exam order!
    const arranged = sortQuestionsForExam(drafts);

    return NextResponse.json(
      {
        drafts: arranged,
        ocrEnabled: hasGemini,
        count: arranged.length,
        message: hasGemini
          ? `Extracted and auto-arranged ${arranged.length} question(s) using Gemini Vision OCR.`
          : `Uploaded and auto-arranged ${arranged.length} screenshot question(s). Add GEMINI_API_KEY anytime for automatic OCR text reading.`,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("Screenshot upload error:", err);
    const msg = err instanceof Error ? err.message : "Failed to process question image(s).";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
