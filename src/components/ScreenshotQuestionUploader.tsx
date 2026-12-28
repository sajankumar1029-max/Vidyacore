"use client";

import React, { useState, useRef } from "react";
import {
  Camera,
  FileUp,
  FileText,
  Sparkles,
  ArrowUp,
  ArrowDown,
  Trash2,
  CheckCircle2,
  Wand2,
} from "lucide-react";
import { Badge, Button, Input, Select, Textarea } from "./ui";
import { useLang } from "./LanguageContext";
import { QuestionAttachment } from "./QuestionAttachment";
import { MathText } from "./MathText";
import { sortQuestionsForExam } from "@/lib/question-parser";

export interface ScreenshotDraftItem {
  imageUrl?: string;
  fileName?: string;
  prompt: string;
  type: string;
  difficulty: string;
  subjectId: string;
  chapterId: string;
  subjectName: string;
  medium: "ENGLISH" | "HINDI";
  options: Array<{ label: string; text: string; isCorrect: boolean }>;
  numericalAnswer: number | null;
  solutionText: string;
  ocrEngine?: string;
  hasDiagram?: boolean;
  hasMath?: boolean;
}

interface SubjectOpt {
  id: string;
  name: string;
  chapters: Array<{ id: string; name: string }>;
}

const ACCEPT_ALL_FILES =
  ".png,.jpg,.jpeg,.webp,.gif,.bmp,.pdf,.docx,.doc,.xlsx,.xls,.csv,.txt,.md,.json,.rtf,.odt,.ppt,.pptx,image/*,application/pdf";

const MATH_TOOLBAR: Array<{ label: string; insert: string; title: string }> = [
  { label: "√", insert: "√", title: "Square root" },
  { label: "∫", insert: "∫", title: "Integral" },
  { label: "∑", insert: "∑", title: "Summation" },
  { label: "π", insert: "π", title: "Pi" },
  { label: "θ", insert: "θ", title: "Theta" },
  { label: "α", insert: "α", title: "Alpha" },
  { label: "β", insert: "β", title: "Beta" },
  { label: "Δ", insert: "Δ", title: "Delta" },
  { label: "Ω", insert: "Ω", title: "Ohm / Omega" },
  { label: "±", insert: "±", title: "Plus-minus" },
  { label: "×", insert: "×", title: "Multiply" },
  { label: "⋅", insert: "⋅", title: "Dot product" },
  { label: "÷", insert: "÷", title: "Divide" },
  { label: "≤", insert: "≤", title: "Less or equal" },
  { label: "≥", insert: "≥", title: "Greater or equal" },
  { label: "≠", insert: "≠", title: "Not equal" },
  { label: "°", insert: "°", title: "Degree" },
  { label: "²", insert: "²", title: "Squared" },
  { label: "³", insert: "³", title: "Cubed" },
  { label: "→", insert: "→", title: "Arrow" },
  { label: "∞", insert: "∞", title: "Infinity" },
  { label: "½", insert: "½", title: "One half" },
  { label: "a/b", insert: "$\\frac{a}{b}$", title: "LaTeX Fraction" },
  { label: "x²", insert: "$x^{2}$", title: "LaTeX Power" },
  { label: "√x", insert: "$\\sqrt{x}$", title: "LaTeX Root" },
  { label: "a⃗", insert: "$\\vec{a}$", title: "LaTeX Vector" },
];

export async function safeReadJson(res: Response): Promise<Record<string, unknown>> {
  const raw = await res.text();
  try {
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {
      error:
        res.status === 504
          ? "Server timed out while saving. Try saving in smaller batches (automatic retry enabled)."
          : `Unexpected server response (${res.status}).`,
    };
  }
}

export function ScreenshotQuestionUploader({
  subjects,
  defaultSubjectId,
  defaultMedium = "ENGLISH",
  examTrack = "JEE_MAIN",
  saveLabel,
  onSave,
  onCancel,
}: {
  subjects: SubjectOpt[];
  defaultSubjectId?: string;
  defaultMedium?: string;
  examTrack?: string;
  saveLabel?: string;
  onSave: (
    items: ScreenshotDraftItem[],
    onProgress?: (done: number, total: number) => void
  ) => Promise<void>;
  onCancel?: () => void;
}) {
  const { t } = useLang();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [drafts, setDrafts] = useState<ScreenshotDraftItem[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const [pdfMode, setPdfMode] = useState<"visual" | "text">("visual");
  const [saving, setSaving] = useState(false);
  const [saveProgress, setSaveProgress] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [ocrHint, setOcrHint] = useState<string | null>(null);
  const [activeField, setActiveField] = useState<{ idx: number; kind: "prompt" | "option"; label?: string } | null>(null);

  const resolvedDefaultMedium =
    String(defaultMedium || "ENGLISH").toUpperCase() === "HINDI" ? "HINDI" : "ENGLISH";

  const insertMathSymbol = (sym: string) => {
    if (!activeField || !drafts[activeField.idx]) {
      setInfo(
        t(
          "Click inside a question or option box first, then tap any math symbol.",
          "पहले किसी प्रश्न या विकल्प बॉक्स में क्लिक करें, फिर गणित चिन्ह चुनें।"
        )
      );
      return;
    }
    const { idx, kind, label } = activeField;
    setDrafts((prev) =>
      prev.map((d, i) => {
        if (i !== idx) return d;
        if (kind === "prompt") {
          return { ...d, prompt: d.prompt + sym };
        }
        return {
          ...d,
          options: d.options.map((o) =>
            o.label === label ? { ...o, text: o.text + sym } : o
          ),
        };
      })
    );
  };

  const uploadCroppedImage = async (blob: Blob, ext: "webp" | "png", name: string): Promise<string> => {
    const fd = new FormData();
    const safeBase = name.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 40) || "question";
    const file = new File([blob], `${safeBase}.${ext}`, {
      type: ext === "webp" ? "image/webp" : "image/png",
    });
    fd.append("file", file);
    fd.append("folder", "questions");
    const res = await fetch("/api/upload", { method: "POST", body: fd });
    const data = await safeReadJson(res);
    if (!res.ok || !data.fileUrl) {
      throw new Error(String(data.error || "Failed to upload cropped question image."));
    }
    return String(data.fileUrl);
  };

  const uploadFiles = async (fileList: File[]) => {
    if (fileList.length === 0) {
      setError(t("Please select at least one file.", "कृपया कम से कम एक फ़ाइल चुनें।"));
      return;
    }
    setUploading(true);
    setUploadStatus(t("Preparing file(s)…", "फ़ाइल तैयार की जा रही है…"));
    setError(null);
    setInfo(null);
    setOcrHint(null);
    try {
      const pdfFiles =
        pdfMode === "visual"
          ? fileList.filter(
              (f) => f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf")
            )
          : [];
      const otherFiles =
        pdfMode === "visual"
          ? fileList.filter(
              (f) => !(f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf"))
            )
          : fileList;

      const collected: ScreenshotDraftItem[] = [];
      let totalSkippedHeaders = 0;
      let totalDiagrams = 0;
      const fallbackPdfs: File[] = [];

      // 1. Visual PDF Cropping (keeps 100% EXACT math, chemical reactions, graphs & shapes!)
      if (pdfFiles.length > 0) {
        const { extractVisualPdfQuestions } = await import("@/lib/pdf-visual-splitter");
        for (const pdfFile of pdfFiles) {
          try {
            const result = await extractVisualPdfQuestions(pdfFile, (label) =>
              setUploadStatus(label)
            );
            totalSkippedHeaders += result.skippedHeaders;
            if (result.drafts.length === 0) {
              fallbackPdfs.push(pdfFile);
              continue;
            }

            // Upload cropped question images in parallel batches of 3 (fast & Vercel-safe)
            const BATCH = 3;
            for (let i = 0; i < result.drafts.length; i += BATCH) {
              const slice = result.drafts.slice(i, i + BATCH);
              setUploadStatus(
                t(
                  `Uploading cropped questions (${Math.min(i + BATCH, result.drafts.length)} of ${result.drafts.length})…`,
                  `क्रॉप किए गए प्रश्न अपलोड हो रहे हैं (${Math.min(i + BATCH, result.drafts.length)} / ${result.drafts.length})…`
                )
              );
              const uploaded = await Promise.all(
                slice.map(async (d) => {
                  let imageUrl: string | undefined;
                  if (d.imageBlob) {
                    try {
                      imageUrl = await uploadCroppedImage(
                        d.imageBlob,
                        d.imageExt || "webp",
                        `q${d.questionNumber}_p${d.pageNumber}`
                      );
                    } catch {
                      imageUrl = d.previewDataUrl;
                    }
                  }
                  if (d.hasDiagram) totalDiagrams++;
                  const matchedSubj =
                    subjects.find((s) =>
                      s.name.toLowerCase().includes((d.subjectHint || "").toLowerCase())
                    ) ||
                    subjects.find((s) => s.id === defaultSubjectId) ||
                    subjects[0];

                  const item: ScreenshotDraftItem = {
                    imageUrl,
                    fileName: d.fileName,
                    prompt: d.prompt,
                    type: d.type,
                    difficulty: d.difficulty,
                    subjectId: matchedSubj?.id || "",
                    chapterId: matchedSubj?.chapters[0]?.id || "",
                    subjectName: matchedSubj?.name || d.subjectHint,
                    medium: d.medium || resolvedDefaultMedium,
                    options:
                      d.type === "INTEGER" || d.type === "NUMERICAL"
                        ? []
                        : d.options.length > 0
                        ? d.options
                        : ["A", "B", "C", "D"].map((l, oi) => ({
                            label: l,
                            text: d.medium === "HINDI" ? `विकल्प ${l}` : `Option ${l}`,
                            isCorrect: oi === 0,
                          })),
                    numericalAnswer: d.numericalAnswer,
                    solutionText: d.solutionText,
                    ocrEngine: "PDF_VISUAL_CROP",
                    hasDiagram: d.hasDiagram,
                    hasMath: d.hasMath,
                  };
                  return item;
                })
              );
              collected.push(...uploaded);
            }
          } catch (pdfErr) {
            console.warn("Visual PDF split fell back to server parser:", pdfErr);
            fallbackPdfs.push(pdfFile);
          }
        }
      }

      // 2. Non-PDF files (photos, Word .docx, Excel/CSV, TXT) + any fallback PDFs
      const serverFiles = [...otherFiles, ...fallbackPdfs];
      let serverMsg = "";
      let serverOcrEnabled: boolean | undefined;

      if (serverFiles.length > 0) {
        setUploadStatus(
          t("Extracting text & separating options…", "पाठ निकाला और विकल्प अलग किए जा रहे हैं…")
        );
        const fd = new FormData();
        for (const f of serverFiles) fd.append("files", f);
        fd.append("defaultMedium", resolvedDefaultMedium);
        if (defaultSubjectId) fd.append("defaultSubjectId", defaultSubjectId);
        fd.append("examTrack", examTrack);

        const res = await fetch("/api/questions/from-image", {
          method: "POST",
          body: fd,
        });
        const data = await safeReadJson(res);
        if (!res.ok) {
          if (collected.length === 0) {
            setError(
              String(data.error || t("File upload failed.", "फ़ाइल अपलोड विफल रहा।"))
            );
            return;
          }
        } else {
          collected.push(...((data.drafts as ScreenshotDraftItem[]) || []));
          serverMsg = String(data.message || "");
          serverOcrEnabled = Boolean(data.ocrEnabled);
        }
      }

      if (collected.length === 0) {
        setError(
          t(
            "No questions found. Try switching between Visual Crop and Text Only mode.",
            "कोई प्रश्न नहीं मिला। कृपया 'Visual Crop' या 'Text Only' मोड बदलकर पुनः प्रयास करें।"
          )
        );
        return;
      }

      const cSingle = collected.filter((c) => c.type === "SINGLE_CHOICE").length;
      const cMulti = collected.filter((c) => c.type === "MULTIPLE_CHOICE").length;
      const cInt = collected.filter((c) => c.type === "INTEGER").length;
      const cNum = collected.filter((c) => c.type === "NUMERICAL").length;
      const typeSummary = [
        cSingle ? `${cSingle} Single` : "",
        cMulti ? `${cMulti} Multiple` : "",
        cInt ? `${cInt} Integer` : "",
        cNum ? `${cNum} Numerical` : "",
      ]
        .filter(Boolean)
        .join(" · ");

      setDrafts((prev) => sortQuestionsForExam([...prev, ...collected]));

      if (pdfFiles.length > 0 && collected.some((c) => c.ocrEngine === "PDF_VISUAL_CROP")) {
        const cropCount = collected.filter((c) => c.ocrEngine === "PDF_VISUAL_CROP").length;
        setInfo(
          t(
            `Cropped ${cropCount} question(s) [${typeSummary}] — exact math & ${totalDiagrams} diagram/shape(s) kept as-is. Skipped ${totalSkippedHeaders} institute header/footer line(s).`,
            `PDF से ${cropCount} प्रश्न क्रॉप किए गए [${typeSummary}] — सटीक गणित व ${totalDiagrams} चित्र/आकृति सुरक्षित। ${totalSkippedHeaders} संस्थान हेडर/फुटर लाइनें हटाई गईं।`
          )
        );
        setOcrHint(
          t(
            "Every cropped question keeps its original equations, chemical reactions, vectors & shapes intact. Verify the detected type (Single / Multiple / Integer) and correct answer(s), then click Save!",
            "हर प्रश्न में समीकरण और आकृतियाँ बिल्कुल मूल PDF जैसी सुरक्षित हैं। प्रश्न प्रकार (Single / Multiple / Integer) और सही उत्तर जाँचकर सहेजें!"
          )
        );
      } else {
        setInfo(
          typeSummary
            ? `${serverMsg || `Extracted ${collected.length} question(s)`} [${typeSummary}]`
            : serverMsg ||
              t(
                `Extracted & auto-arranged ${collected.length} question(s).`,
                `${collected.length} प्रश्न निकाले और स्वतः व्यवस्थित किए गए।`
              )
        );
        if (
          serverOcrEnabled === false &&
          collected.some((x) => x.ocrEngine === "PDF_TEXT_PARSER" || x.ocrEngine === "PDF_ATTACHED")
        ) {
          setOcrHint(
            t(
              "Tip: For PDFs with diagrams, vectors or chemical formulas, switch to 'Visual Crop + Text' mode above to preserve every shape and equation exactly as printed.",
              "सुझाव: आकृतियों, सदिशों या रासायनिक समीकरणों वाले PDF के लिए ऊपर 'Visual Crop + Text' मोड चुनें ताकि हर चित्र और सूत्र बिल्कुल वैसा ही सुरक्षित रहे।"
            )
          );
        }
      }
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : t("Network error while processing file(s).", "फ़ाइल प्रोसेस करते समय नेटवर्क त्रुटि।")
      );
    } finally {
      setUploading(false);
      setUploadStatus(null);
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const items = Array.from(e.clipboardData?.items || []);
    const files: File[] = [];
    for (const it of items) {
      const f = it.getAsFile();
      if (f) files.push(f);
    }
    if (files.length > 0) {
      e.preventDefault();
      uploadFiles(files);
    }
  };

  const handleAutoArrange = () => {
    setDrafts((prev) => sortQuestionsForExam(prev));
    setInfo(
      t(
        "Auto-arranged by Subject (Physics → Chemistry → Maths → Bio), Type (MCQ → Integer), and Difficulty (Easy → Hard).",
        "प्रश्नों को विषय, प्रकार और कठिनाई के क्रम में स्वतः व्यवस्थित कर दिया गया।"
      )
    );
  };

  const move = (idx: number, dir: -1 | 1) => {
    setDrafts((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const tmp = copy[idx];
      copy[idx] = copy[target];
      copy[target] = tmp;
      return copy;
    });
  };

  const updateDraft = (idx: number, patch: Partial<ScreenshotDraftItem>) => {
    setDrafts((prev) => prev.map((d, i) => (i === idx ? { ...d, ...patch } : d)));
  };

  const setCorrectOpt = (idx: number, label: string) => {
    setDrafts((prev) =>
      prev.map((d, i) => {
        if (i !== idx) return d;
        const isMulti = d.type === "MULTIPLE_CHOICE";
        return {
          ...d,
          options: d.options.map((o) =>
            isMulti
              ? o.label === label ? { ...o, isCorrect: !o.isCorrect } : o
              : { ...o, isCorrect: o.label === label }
          ),
        };
      })
    );
  };

  const updateOptionText = (idx: number, label: string, text: string) => {
    setDrafts((prev) =>
      prev.map((d, i) =>
        i !== idx
          ? d
          : { ...d, options: d.options.map((o) => (o.label === label ? { ...o, text } : o)) }
      )
    );
  };

  const engineBadge = (engine?: string) => {
    if (engine === "PDF_VISUAL_CROP") return "PDF Crop";
    if (engine === "GEMINI_VISION_OCR" || engine === "GEMINI_PDF_OCR") return "AI OCR";
    if (engine === "WORD_DOCX_PARSER") return "Word (.docx)";
    if (engine === "PDF_TEXT_PARSER") return "PDF Text";
    if (engine === "PDF_ATTACHED") return "PDF File";
    if (engine === "EXCEL_CSV_PARSER") return "Excel / CSV";
    if (engine === "TEXT_DOC_PARSER") return "Text";
    if (engine === "IMAGE_AUTO_ARRANGE") return "Photo";
    return "File";
  };

  const handleSaveAll = async () => {
    if (drafts.length === 0) return;
    setSaving(true);
    setError(null);
    setSaveProgress(
      t(`Saving 0 of ${drafts.length}…`, `${drafts.length} में से 0 सहेजे जा रहे हैं…`)
    );
    try {
      await onSave(drafts, (done, total) => {
        setSaveProgress(
          t(`Saving ${done} of ${total}…`, `${total} में से ${done} सहेजे जा रहे हैं…`)
        );
      });
      setDrafts([]);
      setSaveProgress(null);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : t("Failed to save uploaded questions.", "अपलोड किए गए प्रश्न सहेजने में विफल।")
      );
      setSaveProgress(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4" onPaste={handlePaste}>
      {/* Universal Dropzone / Camera / Paste Area */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          uploadFiles(Array.from(e.dataTransfer.files || []));
        }}
        className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-6 text-center transition-colors ${
          dragging
            ? "border-[#1E3A8A] bg-blue-50/70 dark:bg-blue-950/30"
            : "border-[var(--border)] bg-[var(--surface-muted)]/35"
        }`}
      >
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-[#1E3A8A] dark:bg-blue-950/60 dark:text-blue-300">
          <FileUp className="h-5 w-5" />
        </div>
        <p className="mt-2.5 text-sm font-bold text-[var(--fg)]">
          {uploading
            ? uploadStatus || t("Extracting & auto-arranging questions…", "प्रश्न निकाले और व्यवस्थित किए जा रहे हैं…")
            : t(
                "Upload Photo, Screenshot, PDF, Word (.docx), Excel/CSV, PPT or any file",
                "फ़ोटो, स्क्रीनशॉट, PDF, Word (.docx), Excel/CSV, PPT या कोई भी फ़ाइल अपलोड करें"
              )}
        </p>
        <p className="mt-1 text-xs text-[var(--fg-muted)]">
          {t(
            "Automatically skips institute headers, footers & rough work. In Visual Crop mode, every equation, chemical formula, graph & shape is kept exactly as printed in your PDF.",
            "संस्थान का नाम, हेडर, फुटर और रफ कार्य स्वतः हटा दिए जाते हैं। Visual Crop मोड में हर सूत्र, समीकरण, ग्राफ़ और आकृति बिल्कुल मूल PDF जैसी सुरक्षित रहती है।"
          )}
        </p>

        {/* PDF Extraction Mode Switch */}
        <div className="mt-3 inline-flex rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1 text-[11px] font-semibold">
          <button
            type="button"
            onClick={() => setPdfMode("visual")}
            className={`cursor-pointer rounded-lg px-3 py-1 transition-colors ${
              pdfMode === "visual"
                ? "bg-[#1E3A8A] text-white"
                : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
            }`}
          >
            {t("Visual Crop + Text (Keeps Math & Shapes)", "Visual Crop + Text (गणित व आकृति सुरक्षित)")}
          </button>
          <button
            type="button"
            onClick={() => setPdfMode("text")}
            className={`cursor-pointer rounded-lg px-3 py-1 transition-colors ${
              pdfMode === "text"
                ? "bg-[#1E3A8A] text-white"
                : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
            }`}
          >
            {t("Text Only", "केवल पाठ")}
          </button>
        </div>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <Button
            type="button"
            size="sm"
            disabled={uploading}
            onClick={() => fileRef.current?.click()}
          >
            <FileText className="h-4 w-4" /> {t("Choose Files (Photo / PDF / Word / Any)", "फ़ाइल चुनें (फ़ोटो / PDF / Word / अन्य)")}
          </Button>
          <label className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--fg)] hover:bg-[var(--surface-muted)]">
            <Camera className="h-4 w-4" /> {t("Take Photo", "कैमरा से फ़ोटो लें")}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                if (e.target.files) uploadFiles(Array.from(e.target.files));
                e.target.value = "";
              }}
            />
          </label>
          <input
            ref={fileRef}
            type="file"
            multiple
            accept={ACCEPT_ALL_FILES}
            className="hidden"
            onChange={(e) => {
              if (e.target.files) uploadFiles(Array.from(e.target.files));
              e.target.value = "";
            }}
          />
        </div>
      </div>

      {info && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" /> {info}
        </div>
      )}
      {ocrHint && (
        <div className="rounded-xl border border-blue-200 bg-blue-50/70 px-3.5 py-2 text-[11px] font-medium text-blue-800 dark:border-blue-900 dark:bg-blue-950/30 dark:text-blue-200">
          {ocrHint}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Auto-arranged Preview Queue */}
      {drafts.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-amber-500" />
              <p className="text-xs font-bold uppercase tracking-wider text-[var(--fg-muted)]">
                {t(`Auto-Arranged Preview (${drafts.length} questions)`, `स्वतः व्यवस्थित पूर्वावलोकन (${drafts.length} प्रश्न)`)}
              </p>
            </div>
            <Button type="button" size="sm" variant="outline" onClick={handleAutoArrange}>
              <Wand2 className="h-3.5 w-3.5" /> {t("Re-Auto-Arrange", "फिर स्वतः व्यवस्थित करें")}
            </Button>
          </div>

          {/* 1-click Math Symbol & LaTeX Toolbar */}
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/50 p-2">
            <div className="mb-1 flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
                {t("Math / LaTeX Toolbar", "गणित / LaTeX टूलबार")}
              </span>
              <span className="text-[10px] text-[var(--fg-muted)]">
                {activeField
                  ? `→ Q${activeField.idx + 1} ${activeField.kind === "prompt" ? "prompt" : `opt ${activeField.label}`}`
                  : t("Tap a field, then tap a symbol", "पहले बॉक्स चुनें, फिर चिन्ह दबाएं")}
              </span>
            </div>
            <div className="flex flex-wrap gap-1">
              {MATH_TOOLBAR.map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  title={chip.title}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => insertMathSymbol(chip.insert)}
                  className="cursor-pointer rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-xs font-semibold text-[var(--fg)] transition-colors hover:border-[#1E3A8A] hover:bg-blue-50 dark:hover:bg-blue-950/40"
                >
                  {chip.label}
                </button>
              ))}
            </div>
          </div>

          <div className="max-h-[460px] space-y-3 overflow-y-auto pr-1">
            {drafts.map((d, idx) => {
              const isNumeric = d.type === "INTEGER" || d.type === "NUMERICAL";
              const subjObj = subjects.find((s) => s.id === d.subjectId);
              const showPromptPreview =
                d.prompt.includes("$") || d.prompt.includes("\\(") || d.prompt.includes("\\[");
              return (
                <div
                  key={`${d.fileName || "q"}-${idx}`}
                  className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-2xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-lg bg-[#1E3A8A] px-2 py-0.5 font-mono text-xs font-bold text-white">
                        Q{idx + 1}
                      </span>
                      <Badge variant="cobalt">{subjObj?.name || d.subjectName}</Badge>
                      <Badge
                        variant={
                          d.type === "MULTIPLE_CHOICE"
                            ? "crimson"
                            : d.type === "INTEGER" || d.type === "NUMERICAL"
                            ? "amber"
                            : "neutral"
                        }
                      >
                        {d.type === "MULTIPLE_CHOICE"
                          ? t("Multiple Correct", "एक से अधिक सही")
                          : d.type === "INTEGER"
                          ? t("Integer Type", "पूर्णांक प्रकार")
                          : d.type === "NUMERICAL"
                          ? t("Numerical", "संख्यात्मक")
                          : d.type === "ASSERTION_REASON"
                          ? "Assertion/Reason"
                          : d.type === "MATCH_FOLLOWING"
                          ? "Match"
                          : t("Single Correct", "एकल सही")}
                      </Badge>
                      <Badge variant={d.ocrEngine === "PDF_VISUAL_CROP" ? "emerald" : "amber"}>
                        {engineBadge(d.ocrEngine)}
                      </Badge>
                      {d.hasDiagram && (
                        <Badge variant="cobalt">
                          {t("Shape / Diagram Kept", "आकृति सुरक्षित")}
                        </Badge>
                      )}
                      {d.hasMath && d.ocrEngine === "PDF_VISUAL_CROP" && (
                        <Badge variant="teal">
                          {t("Math Preserved", "गणित सुरक्षित")}
                        </Badge>
                      )}
                      {d.medium === "HINDI" && <Badge variant="teal">हिंदी</Badge>}
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => move(idx, -1)}
                        className="cursor-pointer rounded-lg p-1.5 text-[var(--fg-muted)] hover:bg-[var(--surface-muted)] disabled:opacity-30"
                        title="Move Up"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === drafts.length - 1}
                        onClick={() => move(idx, 1)}
                        className="cursor-pointer rounded-lg p-1.5 text-[var(--fg-muted)] hover:bg-[var(--surface-muted)] disabled:opacity-30"
                        title="Move Down"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDrafts((p) => p.filter((_, i) => i !== idx))}
                        className="cursor-pointer rounded-lg p-1.5 text-red-500 hover:bg-red-50"
                        title="Remove"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className={`grid grid-cols-1 gap-3 ${d.imageUrl ? "md:grid-cols-12" : ""}`}>
                    {d.imageUrl && (
                      <div className="md:col-span-4">
                        <QuestionAttachment url={d.imageUrl} alt={`Question ${idx + 1}`} compact />
                      </div>
                    )}
                    <div className={`space-y-2.5 ${d.imageUrl ? "md:col-span-8" : ""}`}>
                      <div className="grid grid-cols-3 gap-2">
                        <Select
                          value={d.subjectId}
                          onChange={(e) => {
                            const s = subjects.find((x) => x.id === e.target.value);
                            updateDraft(idx, {
                              subjectId: e.target.value,
                              subjectName: s?.name || "",
                              chapterId: s?.chapters[0]?.id || "",
                            });
                          }}
                          className="h-8 text-[11px]"
                        >
                          {subjects.map((s) => (
                            <option key={s.id} value={s.id}>{s.name}</option>
                          ))}
                        </Select>
                        <Select
                          value={d.type}
                          onChange={(e) => {
                            const nextType = e.target.value;
                            const num = nextType === "INTEGER" || nextType === "NUMERICAL";
                            updateDraft(idx, {
                              type: nextType,
                              options: num
                                ? []
                                : d.options.length > 0
                                ? d.options
                                : ["A", "B", "C", "D"].map((l, i) => ({
                                    label: l,
                                    text: `Option ${l}`,
                                    isCorrect: i === 0,
                                  })),
                            });
                          }}
                          className="h-8 text-[11px]"
                        >
                          <option value="SINGLE_CHOICE">Single MCQ</option>
                          <option value="MULTIPLE_CHOICE">Multiple MCQ</option>
                          <option value="ASSERTION_REASON">Assertion/Reason</option>
                          <option value="INTEGER">Integer</option>
                          <option value="NUMERICAL">Numerical</option>
                        </Select>
                        <Select
                          value={d.difficulty}
                          onChange={(e) => updateDraft(idx, { difficulty: e.target.value })}
                          className="h-8 text-[11px]"
                        >
                          <option value="EASY">Easy</option>
                          <option value="MEDIUM">Medium</option>
                          <option value="HARD">Hard</option>
                        </Select>
                      </div>

                      <Textarea
                        rows={2}
                        value={d.prompt}
                        onFocus={() => setActiveField({ idx, kind: "prompt" })}
                        onChange={(e) => updateDraft(idx, { prompt: e.target.value })}
                        placeholder={t("Question text (extracted automatically or edit)…", "प्रश्न पाठ (स्वतः निकाला गया या संपादित करें)…")}
                        className="text-xs"
                      />
                      {showPromptPreview && (
                        <div className="rounded-lg border border-blue-100 bg-blue-50/40 px-2.5 py-1.5 text-xs text-[var(--fg)] dark:border-blue-900/50 dark:bg-blue-950/20">
                          <span className="mr-1.5 text-[10px] font-bold uppercase text-blue-700 dark:text-blue-300">
                            Preview:
                          </span>
                          <MathText text={d.prompt} />
                        </div>
                      )}

                      {isNumeric ? (
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-semibold text-[var(--fg-muted)]">
                            {t("Correct Answer:", "सही उत्तर:")}
                          </span>
                          <Input
                            type="number"
                            step="any"
                            value={d.numericalAnswer ?? ""}
                            onChange={(e) =>
                              updateDraft(idx, {
                                numericalAnswer: e.target.value === "" ? null : Number(e.target.value),
                              })
                            }
                            className="h-8 w-28 font-mono text-xs font-bold"
                            placeholder="e.g. 5"
                          />
                        </div>
                      ) : (
                        <div className="space-y-1.5">
                          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                            {d.options.map((o) => (
                              <div key={o.label} className="space-y-1">
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setCorrectOpt(idx, o.label)}
                                    className={`h-7 w-7 shrink-0 cursor-pointer rounded-lg border font-mono text-xs font-bold transition-colors ${
                                      o.isCorrect
                                        ? "border-emerald-600 bg-emerald-600 text-white"
                                        : "border-[var(--border)] bg-[var(--surface-muted)] text-[var(--fg-muted)] hover:text-[var(--fg)]"
                                    }`}
                                    title="Mark as correct option"
                                  >
                                    {o.label}
                                  </button>
                                  <Input
                                    value={o.text}
                                    onFocus={() => setActiveField({ idx, kind: "option", label: o.label })}
                                    onChange={(e) => updateOptionText(idx, o.label, e.target.value)}
                                    className="h-7 text-[11px]"
                                  />
                                </div>
                                {(o.text.includes("$") || o.text.includes("\\(")) && (
                                  <div className="pl-8 text-[11px] text-[var(--fg-muted)]">
                                    <MathText text={o.text} />
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex justify-end gap-2 border-t border-[var(--border)] pt-3">
            {onCancel && (
              <Button type="button" variant="outline" disabled={saving} onClick={onCancel}>
                {t("Cancel", "रद्द करें")}
              </Button>
            )}
            <Button type="button" loading={saving} onClick={handleSaveAll}>
              <CheckCircle2 className="h-4 w-4" />
              {saving && saveProgress
                ? saveProgress
                : saveLabel ||
                  t(
                    `Save & Auto-Arrange ${drafts.length} Question(s)`,
                    `${drafts.length} प्रश्न सहेजें व व्यवस्थित करें`
                  )}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
