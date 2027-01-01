import { NextRequest, NextResponse } from "next/server";
import path from "path";
import * as XLSX from "xlsx";
import mammoth from "mammoth";
import { requireApiUser, ADMIN_ROLES } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { saveUploadedFile } from "@/lib/storage";
import { callGeminiGenerateContent, parseGeminiJsonSafe } from "@/lib/gemini-client";
import {
  AnswerKeyEntry,
  applyAnswerKeyEntry,
  detectSubjectFromText,
  getDraftQuestionNumber,
  isSolutionOrKeyDocumentText,
  isSolutionOrKeyFilename,
  normalizeMathText,
  parseAnswerAndSolutionBundle,
  parseRawQuestionText,
  parseSpreadsheetRows,
  ParsedDraftQuestion,
  sortQuestionsForExam,
  splitBulkQuestionText,
} from "@/lib/question-parser";

export const maxDuration = 60;

const IMAGE_EXTS = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp"]);
const SHEET_EXTS = new Set([".xlsx", ".xls", ".csv"]);
const TEXT_EXTS = new Set([".txt", ".md", ".json"]);

async function extractWithGeminiMultimodal(
  buffer: Buffer,
  mimeType: string,
  examTrack: string,
  defaultMedium: string,
  isPdf: boolean
): Promise<ParsedDraftQuestion[] | null> {
  if (!process.env.GEMINI_API_KEY) return null;

  try {
    const prompt = [
      `You are an expert OCR and exam question parser for Indian coaching institutes (${examTrack}).`,
      `Carefully extract ALL questions visible in this ${isPdf ? "PDF question paper" : "question photo/screenshot"}.`,
      `Preserve Hindi (Devanagari) or English text verbatim as shown.`,
      `Format ALL mathematical expressions, fractions, vectors, matrices, integrals, roots, superscripts, subscripts, Greek letters, and chemical formulas in clean inline LaTeX wrapped in single dollar signs (e.g. $\\vec{a} \\times \\vec{c}$, $\\frac{1}{2}mv^2$, $10^{-34}$, $\\int_0^\\pi \\sin\\theta\\,d\\theta$).`,
      `Separate options A/B/C/D (including (1)-(4) or (क)-(घ)) cleanly from the question prompt so options NEVER leak into the prompt or into each other.`,
      `Do NOT guess or fill answers on your own: set "isCorrect": false on every option and "numericalAnswer": null unless the answer is explicitly printed on the sheet.`,
      `For INTEGER or NUMERICAL questions, DO NOT create or include options — set "options": [] (empty array).`,
      `Return a STRICT JSON ARRAY only (no markdown fences). Each item must have:`,
      `{`,
      `  "prompt": "full question text without options, with LaTeX math in $...$",`,
      `  "type": "SINGLE_CHOICE" | "MULTIPLE_CHOICE" | "INTEGER" | "NUMERICAL" | "ASSERTION_REASON" | "MATCH_FOLLOWING" | "PARAGRAPH",`,
      `  "difficulty": "EASY" | "MEDIUM" | "HARD",`,
      `  "subjectHint": "Physics" | "Chemistry" | "Mathematics" | "Biology" | "General",`,
      `  "medium": "ENGLISH" | "HINDI",`,
      `  "options": [{"label":"A","text":"...","isCorrect":false},{"label":"B","text":"...","isCorrect":false},{"label":"C","text":"...","isCorrect":false},{"label":"D","text":"...","isCorrect":false}],`,
      `  "numericalAnswer": null,`,
      `  "solutionText": "verbatim solution ONLY if visibly printed on this sheet (with LaTeX in $...$), else empty string"`,
      `}`,
      `Default medium if unclear: ${defaultMedium}.`,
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
    const raw = ai.text;
    const parsed = parseGeminiJsonSafe<unknown>(raw);
    const arr = Array.isArray(parsed) ? parsed : [parsed];
    return arr
      .filter((x) => x && typeof x.prompt === "string")
      .map((x) => {
        const qType = x.type || "SINGLE_CHOICE";
        const isNum = qType === "INTEGER" || qType === "NUMERICAL";
        return {
          prompt: normalizeMathText(String(x.prompt)),
          type: qType,
          difficulty: x.difficulty || "MEDIUM",
          subjectHint: x.subjectHint || "General",
          medium: x.medium === "HINDI" ? "HINDI" : "ENGLISH",
          options:
            !isNum && Array.isArray(x.options)
              ? x.options.map((o: { label?: string; text?: string; isCorrect?: boolean }, idx: number) => ({
                  label: String(o?.label || ["A", "B", "C", "D"][idx] || idx + 1),
                  text: normalizeMathText(String(o?.text || "")),
                  isCorrect: Boolean(o?.isCorrect),
                }))
              : [],
          numericalAnswer:
            isNum && typeof x.numericalAnswer === "number" ? x.numericalAnswer : null,
          solutionText:
            typeof x.solutionText === "string" ? normalizeMathText(x.solutionText) : "",
        };
      });
  } catch (err) {
    console.warn("Gemini multimodal extraction skipped:", err);
    return null;
  }
}

async function extractPdfTextServerless(buffer: Buffer): Promise<string> {
  try {
    const { extractText, getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(new Uint8Array(buffer));
    const { text } = await extractText(pdf, { mergePages: false });
    if (Array.isArray(text)) return text.join("\n\n");
    return typeof text === "string" ? text : String(text || "");
  } catch (err) {
    console.warn("unpdf extraction warning:", err);
    return "";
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
        { error: "Please attach at least one photo, screenshot, PDF, Word, Excel, CSV, or text file." },
        { status: 400 }
      );
    }
    if (files.length > 20) {
      return NextResponse.json(
        { error: "Upload up to 20 files at a time." },
        { status: 400 }
      );
    }

    const defaultMedium: "ENGLISH" | "HINDI" =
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
        attachmentType?: string;
      }
    > = [];

    const pushNormalized = (
      item: ParsedDraftQuestion,
      opts: {
        fileName: string;
        fileUrl?: string;
        ocrEngine: string;
        attachmentType?: string;
        keepAttachmentOnCard: boolean;
      }
    ) => {
      const subjectHint = item.subjectHint || detectSubjectFromText(item.prompt + " " + opts.fileName);
      const matchedSubject =
        subjects.find((s) => s.name.toLowerCase().includes(subjectHint.toLowerCase())) ||
        subjects.find((s) => s.id === defaultSubjectId) ||
        subjects[0];

      const resolvedMedium = item.medium || defaultMedium;
      const resolvedType = item.type || "SINGLE_CHOICE";
      const resolvedDiff = item.difficulty || "MEDIUM";
      const isNumeric = resolvedType === "INTEGER" || resolvedType === "NUMERICAL";

      const resolvedOptions = isNumeric
        ? []
        : item.options && item.options.length > 0
        ? item.options.map((o, idx) => ({
            label: o.label || ["A", "B", "C", "D"][idx] || String(idx + 1),
            text:
              o.text ||
              (resolvedMedium === "HINDI"
                ? `विकल्प ${["A", "B", "C", "D"][idx]}`
                : `Option ${["A", "B", "C", "D"][idx]}`),
            isCorrect: Boolean(o.isCorrect),
          }))
        : ["A", "B", "C", "D"].map((label) => ({
            label,
            text: resolvedMedium === "HINDI" ? `विकल्प ${label}` : `Option ${label}`,
            isCorrect: false,
          }));

      drafts.push({
        ...item,
        imageUrl: opts.keepAttachmentOnCard ? opts.fileUrl : item.imageUrl,
        fileName: item.fileName || opts.fileName,
        prompt: item.prompt,
        type: resolvedType,
        difficulty: resolvedDiff,
        subjectHint,
        subjectId: matchedSubject?.id || "",
        chapterId: matchedSubject?.chapters[0]?.id || "",
        subjectName: matchedSubject?.name || subjectHint,
        medium: resolvedMedium,
        options: resolvedOptions,
        numericalAnswer: item.numericalAnswer ?? null,
        solutionText: item.solutionText || "",
        ocrEngine: opts.ocrEngine,
        attachmentType: opts.attachmentType,
      });
    };

    const collectedSolutionAnswers: Record<number, AnswerKeyEntry> = {};
    const collectedSolutionTexts: Record<number, string> = {};
    const detectedSolutionFileNames: string[] = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (file.size > 15 * 1024 * 1024) {
        return NextResponse.json(
          { error: `File "${file.name}" exceeds the 15 MB limit.` },
          { status: 400 }
        );
      }

      const ext = path.extname(file.name).toLowerCase();
      const buf = Buffer.from(await file.arrayBuffer());

      // Check if this uploaded file is actually an Answer Key / Hints & Solutions booklet
      // (either by filename OR by extracted content for PDF/DOCX/TXT) so it is NEVER turned into fake questions!
      if (files.length > 1) {
        let isSolFile = isSolutionOrKeyFilename(file.name);
        let peekedText = "";
        if (!isSolFile && (ext === ".pdf" || file.type === "application/pdf")) {
          peekedText = await extractPdfTextServerless(buf);
          if (peekedText && isSolutionOrKeyDocumentText(peekedText)) isSolFile = true;
        } else if (!isSolFile && ext === ".docx") {
          try {
            const docRes = await mammoth.extractRawText({ buffer: buf });
            peekedText = docRes.value || "";
            if (peekedText && isSolutionOrKeyDocumentText(peekedText)) isSolFile = true;
          } catch {
            // ignore
          }
        } else if (!isSolFile && TEXT_EXTS.has(ext) && ext !== ".json") {
          peekedText = buf.toString("utf-8").slice(0, 6000);
          if (peekedText && isSolutionOrKeyDocumentText(peekedText)) isSolFile = true;
        }

        if (isSolFile) {
          detectedSolutionFileNames.push(file.name);
          if (!peekedText && (ext === ".pdf" || file.type === "application/pdf")) {
            peekedText = await extractPdfTextServerless(buf);
          } else if (!peekedText && ext === ".docx") {
            try {
              const docRes = await mammoth.extractRawText({ buffer: buf });
              peekedText = docRes.value || "";
            } catch {
              // ignore
            }
          } else if (!peekedText && TEXT_EXTS.has(ext)) {
            peekedText = buf.toString("utf-8");
          }
          if (peekedText.trim()) {
            const bundle = parseAnswerAndSolutionBundle(peekedText);
            Object.assign(collectedSolutionAnswers, bundle.answers);
            Object.assign(collectedSolutionTexts, bundle.solutions);
          }
          continue;
        }
      }

      const saved = await saveUploadedFile(file, "questions");

      // 1. Image / Screenshot
      if (IMAGE_EXTS.has(ext) || file.type.startsWith("image/")) {
        const aiItems = hasGemini
          ? await extractWithGeminiMultimodal(buf, file.type || "image/png", examTrack, defaultMedium, false)
          : null;

        if (aiItems && aiItems.length > 0) {
          aiItems.forEach((it) =>
            pushNormalized(it, {
              fileName: file.name,
              fileUrl: saved.fileUrl,
              ocrEngine: "GEMINI_VISION_OCR",
              attachmentType: "image",
              keepAttachmentOnCard: true,
            })
          );
        } else {
          const cleanName = file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();
          const parsedFallback = parseRawQuestionText(
            cleanName.length >= 6 && !/^img|^image|^screenshot|^photo/i.test(cleanName) ? cleanName : "",
            defaultMedium === "HINDI"
              ? `चित्र आधारित प्रश्न ${i + 1} (कृपया संलग्न फ़ोटो देखें)`
              : `Question ${i + 1} — Refer to attached image`
          );
          pushNormalized(parsedFallback, {
            fileName: file.name,
            fileUrl: saved.fileUrl,
            ocrEngine: "IMAGE_AUTO_ARRANGE",
            attachmentType: "image",
            keepAttachmentOnCard: true,
          });
        }
        continue;
      }

      // 2. Word Document (.docx)
      if (ext === ".docx") {
        let extracted = "";
        try {
          const result = await mammoth.extractRawText({ buffer: buf });
          extracted = result.value || "";
        } catch (e) {
          console.warn("DOCX extract failed:", e);
        }
        const items = splitBulkQuestionText(extracted, file.name);
        if (items.length > 0) {
          items.forEach((it) =>
            pushNormalized(it, {
              fileName: file.name,
              fileUrl: saved.fileUrl,
              ocrEngine: "WORD_DOCX_PARSER",
              attachmentType: "file",
              keepAttachmentOnCard: false,
            })
          );
        } else {
          pushNormalized(
            parseRawQuestionText("", `${file.name} — Refer to attached Word document`),
            {
              fileName: file.name,
              fileUrl: saved.fileUrl,
              ocrEngine: "FILE_ATTACHED",
              attachmentType: "file",
              keepAttachmentOnCard: true,
            }
          );
        }
        continue;
      }

      // 3. PDF Document (.pdf)
      if (ext === ".pdf" || file.type === "application/pdf") {
        const aiItems = hasGemini
          ? await extractWithGeminiMultimodal(buf, "application/pdf", examTrack, defaultMedium, true)
          : null;

        if (aiItems && aiItems.length > 0) {
          aiItems.forEach((it) =>
            pushNormalized(it, {
              fileName: file.name,
              fileUrl: saved.fileUrl,
              ocrEngine: "GEMINI_PDF_OCR",
              attachmentType: "pdf",
              keepAttachmentOnCard: false,
            })
          );
          continue;
        }

        const pdfText = await extractPdfTextServerless(buf);
        const items = pdfText.trim().length >= 15 ? splitBulkQuestionText(pdfText, file.name) : [];
        if (items.length > 0) {
          items.forEach((it) =>
            pushNormalized(it, {
              fileName: file.name,
              fileUrl: saved.fileUrl,
              ocrEngine: "PDF_TEXT_PARSER",
              attachmentType: "pdf",
              keepAttachmentOnCard: false,
            })
          );
        } else {
          // Scanned / image-only PDF fallback — attach PDF directly so nothing is lost
          pushNormalized(
            parseRawQuestionText(
              "",
              defaultMedium === "HINDI"
                ? `PDF प्रश्न-पत्र: ${file.name} (कृपया संलग्न PDF देखें)`
                : `PDF Question Paper: ${file.name} — Refer to attached PDF`
            ),
            {
              fileName: file.name,
              fileUrl: saved.fileUrl,
              ocrEngine: "PDF_ATTACHED",
              attachmentType: "pdf",
              keepAttachmentOnCard: true,
            }
          );
        }
        continue;
      }

      // 4. Excel / CSV (.xlsx, .xls, .csv)
      if (SHEET_EXTS.has(ext)) {
        try {
          const wb = XLSX.read(buf, { type: "buffer" });
          const ws = wb.Sheets[wb.SheetNames[0]];
          const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: "" });
          const items = parseSpreadsheetRows(rows, file.name);
          if (items.length > 0) {
            items.forEach((it) =>
              pushNormalized(it, {
                fileName: file.name,
                fileUrl: saved.fileUrl,
                ocrEngine: "EXCEL_CSV_PARSER",
                attachmentType: "file",
                keepAttachmentOnCard: false,
              })
            );
            continue;
          }
        } catch (e) {
          console.warn("Spreadsheet parse failed:", e);
        }
        pushNormalized(
          parseRawQuestionText("", `Spreadsheet: ${file.name} — Refer to attached file`),
          {
            fileName: file.name,
            fileUrl: saved.fileUrl,
            ocrEngine: "FILE_ATTACHED",
            attachmentType: "file",
            keepAttachmentOnCard: true,
          }
        );
        continue;
      }

      // 5. Text / Markdown / JSON (.txt, .md, .json)
      if (TEXT_EXTS.has(ext) || file.type.startsWith("text/")) {
        const raw = buf.toString("utf-8").trim();
        let items: ParsedDraftQuestion[] = [];
        if (ext === ".json") {
          try {
            const parsed = JSON.parse(raw);
            const arr = Array.isArray(parsed) ? parsed : [parsed];
            items = arr
              .filter((x) => x && typeof x.prompt === "string")
              .map((x, idx) => ({
                prompt: String(x.prompt),
                type: x.type || "SINGLE_CHOICE",
                difficulty: x.difficulty || "MEDIUM",
                subjectHint: x.subject || x.subjectHint || detectSubjectFromText(String(x.prompt)),
                medium: x.medium === "HINDI" ? "HINDI" : defaultMedium,
                options: Array.isArray(x.options) ? x.options : [],
                numericalAnswer: typeof x.numericalAnswer === "number" ? x.numericalAnswer : null,
                solutionText: typeof x.solutionText === "string" ? x.solutionText : "",
                fileName: `${file.name}#${idx + 1}`,
              }));
          } catch {
            items = splitBulkQuestionText(raw, file.name);
          }
        } else {
          items = splitBulkQuestionText(raw, file.name);
        }

        if (items.length > 0) {
          items.forEach((it) =>
            pushNormalized(it, {
              fileName: file.name,
              fileUrl: saved.fileUrl,
              ocrEngine: "TEXT_DOC_PARSER",
              attachmentType: "file",
              keepAttachmentOnCard: false,
            })
          );
          continue;
        }
      }

      // 6. Any other file (.doc, .ppt, .pptx, .rtf, .odt, etc.) — attach safely!
      pushNormalized(
        parseRawQuestionText(
          "",
          defaultMedium === "HINDI"
            ? `संलग्न प्रश्न फ़ाइल: ${file.name}`
            : `Question File: ${file.name} — Open attached document`
        ),
        {
          fileName: file.name,
          fileUrl: saved.fileUrl,
          ocrEngine: "FILE_ATTACHED",
          attachmentType: "file",
          keepAttachmentOnCard: true,
        }
      );
    }

    // Merge any auto-detected Answer Key / Hints & Solutions file(s) onto matching questions
    let answersMatched = 0;
    let solutionsMatched = 0;
    if (detectedSolutionFileNames.length > 0 && drafts.length > 0) {
      for (let i = 0; i < drafts.length; i++) {
        const cur = drafts[i];
        const qNum = getDraftQuestionNumber(cur.fileName, i);
        const fallbackNum = i + 1;
        const entry =
          collectedSolutionAnswers[qNum] ?? collectedSolutionAnswers[fallbackNum];
        const solTxt =
          collectedSolutionTexts[qNum] ?? collectedSolutionTexts[fallbackNum];
        if (entry) {
          const updated = applyAnswerKeyEntry(cur, entry);
          drafts[i] = {
            ...cur,
            type: updated.type,
            options: updated.options,
            numericalAnswer: updated.numericalAnswer,
          };
          answersMatched++;
        }
        if (solTxt && solTxt.trim()) {
          drafts[i] = {
            ...drafts[i],
            solutionText: solTxt.trim(),
          };
          solutionsMatched++;
        }
      }
    }

    // Automatically arrange EVERY extracted question in exam order!
    const arranged = sortQuestionsForExam(drafts);
    const solNote =
      detectedSolutionFileNames.length > 0
        ? ` Auto-detected "${detectedSolutionFileNames.join(", ")}" as Solutions (${answersMatched} answer(s) & ${solutionsMatched} solution(s) matched)!`
        : "";

    return NextResponse.json(
      {
        drafts: arranged,
        ocrEnabled: hasGemini,
        count: arranged.length,
        detectedSolutionFiles: detectedSolutionFileNames,
        answersMatched,
        solutionsMatched,
        message: `Extracted & auto-arranged ${arranged.length} question(s) from ${files.length} file(s)!${solNote}`,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("Multi-file question upload error:", err);
    const msg = err instanceof Error ? err.message : "Failed to process uploaded file(s).";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
