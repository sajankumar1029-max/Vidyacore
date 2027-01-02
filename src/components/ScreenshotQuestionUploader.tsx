"use client";

import React, { useEffect, useState, useRef } from "react";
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
  Crop,
  X,
  Eye,
  BookOpenCheck,
} from "lucide-react";
import { Badge, Button, Input, Select, Textarea } from "./ui";
import { useLang } from "./LanguageContext";
import { QuestionAttachment } from "./QuestionAttachment";
import { MathText } from "./MathText";
import { PreSubmitReviewModal } from "./PreSubmitReviewModal";
import {
  AnswerKeyEntry,
  applyAnswerKeyEntry,
  getDraftQuestionNumber,
  isSolutionOrKeyDocumentText,
  isSolutionOrKeyFilename,
  sortQuestionsForExam,
} from "@/lib/question-parser";
import { attachOriginalPdfRef } from "@/lib/pdfjs-client";
import {
  cropDiagramFromImageUrl,
  cropExactBoxFromImageUrl,
  stripTextBandsFromImageUrl,
} from "@/lib/diagram-cropper";
import {
  PrintedPdfPaperBuilder,
  PrintedQuestionRow,
  UploadedPdfPage,
} from "./PrintedPdfPaperBuilder";

export interface ScreenshotDraftItem {
  imageUrl?: string;
  sourceCropUrl?: string;
  diagramOnlyUrl?: string;
  diagramBox?: [number, number, number, number] | null;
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
  const draftsRef = useRef<ScreenshotDraftItem[]>([]);
  useEffect(() => {
    draftsRef.current = drafts;
  }, [drafts]);
  const [uploading, setUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const [pdfMode, setPdfMode] = useState<"visual" | "exact" | "text">("visual");
  const lastPdfFileRef = useRef<File | null>(null);
  const [printedPdf, setPrintedPdf] = useState<{
    fileName: string;
    originalPdfUrl?: string | null;
    pages: UploadedPdfPage[];
    initialRows: PrintedQuestionRow[];
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveProgress, setSaveProgress] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [ocrHint, setOcrHint] = useState<string | null>(null);
  const [activeField, setActiveField] = useState<{ idx: number; kind: "prompt" | "option" | "solution"; label?: string } | null>(null);
  const solFileRef = useRef<HTMLInputElement | null>(null);
  const topSolFileRef = useRef<HTMLInputElement | null>(null);
  const [solDragging, setSolDragging] = useState(false);
  const [solPanelOpen, setSolPanelOpen] = useState(false);
  const [solText, setSolText] = useState("");
  const [solBusy, setSolBusy] = useState(false);
  const [solAutoArrange, setSolAutoArrange] = useState(true);
  const [stagedSolBundle, setStagedSolBundle] = useState<{
    answers: Record<string, AnswerKeyEntry>;
    solutions: Record<string, string>;
    fileNames: string[];
    engine?: string;
  } | null>(null);
  const [expandedSolutions, setExpandedSolutions] = useState<Record<number, boolean>>({});
  const [rangeFrom, setRangeFrom] = useState("1");
  const [rangeTo, setRangeTo] = useState("");
  const [rangeType, setRangeType] = useState<"SINGLE_CHOICE" | "MULTIPLE_CHOICE" | "INTEGER" | "NUMERICAL">("SINGLE_CHOICE");

  const changeDraftType = (d: ScreenshotDraftItem, nextType: string): ScreenshotDraftItem => {
    const isNum = nextType === "INTEGER" || nextType === "NUMERICAL";
    if (isNum) {
      return {
        ...d,
        type: nextType,
        options: [],
      };
    }
    const existingOpts =
      d.options.length > 0
        ? d.options
        : ["A", "B", "C", "D"].map((l) => ({
            label: l,
            text: d.medium === "HINDI" ? `विकल्प ${l}` : `Option ${l}`,
            isCorrect: false,
          }));
    // When switching Multiple -> Single, keep at most 1 marked answer
    let keptFirst = false;
    const normalizedOpts =
      nextType === "SINGLE_CHOICE"
        ? existingOpts.map((o) => {
            if (o.isCorrect && !keptFirst) {
              keptFirst = true;
              return o;
            }
            return { ...o, isCorrect: false };
          })
        : existingOpts;
    return {
      ...d,
      type: nextType,
      options: normalizedOpts,
      numericalAnswer: null,
    };
  };

  const applyRangeTypeToDrafts = () => {
    const from = Math.max(1, Number(rangeFrom) || 1);
    const to = Math.min(drafts.length, Number(rangeTo) || drafts.length);
    if (from > to) return;
    setDrafts((prev) =>
      prev.map((d, idx) => {
        const qNo = idx + 1;
        if (qNo < from || qNo > to) return d;
        return changeDraftType(d, rangeType);
      })
    );
  };

  const isDraftAnswered = (d: ScreenshotDraftItem): boolean => {
    const isNum = d.type === "INTEGER" || d.type === "NUMERICAL";
    if (isNum) {
      if (d.numericalAnswer === null || d.numericalAnswer === undefined) return false;
      if (!Number.isFinite(d.numericalAnswer)) return false;
      if (d.type === "INTEGER" && !Number.isInteger(d.numericalAnswer)) return false;
      return true;
    }
    return d.options.some((o) => o.isCorrect);
  };

  const clearAllAnswers = () => {
    setDrafts((prev) =>
      prev.map((d) => ({
        ...d,
        numericalAnswer: null,
        options: d.options.map((o) => ({ ...o, isCorrect: false })),
      }))
    );
    setInfo(
      t(
        "Cleared all selected answers. Answer keys are optional — you can mark them anytime.",
        "सभी उत्तर हटा दिए गए हैं। उत्तर-कुंजी वैकल्पिक है — आप कभी भी जोड़ सकते हैं।"
      )
    );
  };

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
        if (kind === "solution") {
          return { ...d, solutionText: (d.solutionText || "") + sym };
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

  const previewUrlsRef = useRef<string[]>([]);

  const [aiConfigured, setAiConfigured] = useState<boolean | null>(null);
  const [transcribingIds, setTranscribingIds] = useState<Record<number, boolean>>({});
  const [transcribingAll, setTranscribingAll] = useState(false);
  const cancelTypingRef = useRef(false);
  const [typingProgress, setTypingProgress] = useState<{
    done: number;
    total: number;
    retrying: number;
    failed: number;
  } | null>(null);
  const [expandedEditors, setExpandedEditors] = useState<Record<number, boolean>>({});
  const [showRefCropIds, setShowRefCropIds] = useState<Record<number, boolean>>({});
  const [reviewOpen, setReviewOpen] = useState(false);
  const [cleaningDiagramIds, setCleaningDiagramIds] = useState<Record<number, boolean>>({});
  const [cropModal, setCropModal] = useState<{
    idx: number;
    box: [number, number, number, number];
    cleanBg: boolean;
    saving: boolean;
  } | null>(null);

  const openCropModal = (idx: number) => {
    const d = drafts[idx];
    if (!d || !(d.sourceCropUrl || d.imageUrl)) return;
    const initBox: [number, number, number, number] =
      d.diagramBox && d.diagramBox.length === 4
        ? [
            Math.max(0, Math.min(900, Math.round(d.diagramBox[0]))),
            Math.max(0, Math.min(900, Math.round(d.diagramBox[1]))),
            Math.max(100, Math.min(1000, Math.round(d.diagramBox[2]))),
            Math.max(100, Math.min(1000, Math.round(d.diagramBox[3]))),
          ]
        : [200, 50, 820, 950];
    setCropModal({ idx, box: initBox, cleanBg: true, saving: false });
  };

  const handleCleanDiagram = async (idx: number) => {
    const d = drafts[idx];
    const src = (d?.imageUrl || d?.diagramOnlyUrl || "").split("?")[0];
    if (!d || !src) return;
    setCleaningDiagramIds((p) => ({ ...p, [idx]: true }));
    setError(null);
    try {
      const blob = await stripTextBandsFromImageUrl(src, true);
      if (!blob) {
        setError(t("Could not clean background for this diagram.", "इस चित्र का बैकग्राउंड साफ नहीं हो सका।"));
        return;
      }
      const uploadedUrl = await uploadCroppedImage(
        blob,
        "png",
        `diagram_clean_${Date.now()}_${Math.floor(Math.random() * 1000)}`
      );
      updateDraft(idx, {
        hasDiagram: true,
        diagramOnlyUrl: uploadedUrl,
        imageUrl: uploadedUrl,
      });
      setInfo(
        t(
          `Q${idx + 1}: Removed watermark background & stray top/bottom text!`,
          `Q${idx + 1}: वॉटरमार्क बैकग्राउंड और ऊपर/नीचे का अतिरिक्त टेक्स्ट हटाया गया!`
        )
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to clean diagram.");
    } finally {
      setCleaningDiagramIds((p) => ({ ...p, [idx]: false }));
    }
  };

  const applyManualCrop = async () => {
    if (!cropModal) return;
    const d = drafts[cropModal.idx];
    const src = (d?.sourceCropUrl || d?.imageUrl || "").split("?")[0];
    if (!d || !src) {
      setCropModal(null);
      return;
    }
    setCropModal((prev) => (prev ? { ...prev, saving: true } : null));
    setError(null);
    try {
      const blob = await cropExactBoxFromImageUrl(src, cropModal.box, cropModal.cleanBg);
      if (!blob) {
        setError(t("Could not crop diagram from this image.", "इस छवि से चित्र क्रॉप नहीं हो सका।"));
        setCropModal((prev) => (prev ? { ...prev, saving: false } : null));
        return;
      }
      const uploadedUrl = await uploadCroppedImage(
        blob,
        "png",
        `diagram_manual_${Date.now()}_${Math.floor(Math.random() * 1000)}`
      );
      updateDraft(cropModal.idx, {
        hasDiagram: true,
        diagramOnlyUrl: uploadedUrl,
        diagramBox: cropModal.box,
        imageUrl: uploadedUrl,
      });
      setCropModal(null);
      setInfo(t("Diagram crop updated!", "चित्र क्रॉप अपडेट हो गया!"));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to save cropped diagram.");
      setCropModal((prev) => (prev ? { ...prev, saving: false } : null));
    }
  };

  const revokePreviewUrls = () => {
    for (const u of previewUrlsRef.current) {
      if (u.startsWith("blob:")) URL.revokeObjectURL(u);
    }
    previewUrlsRef.current = [];
  };

  useEffect(() => {
    let active = true;
    fetch("/api/questions/transcribe-crop")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (active && d && typeof d.configured === "boolean") {
          setAiConfigured(d.configured);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
      revokePreviewUrls();
    };
  }, []);

  const uploadCroppedImage = async (blob: Blob, ext: "webp" | "png", name: string): Promise<string> => {
    const safeBase = name.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 40) || "question";
    const file = new File([blob], `${safeBase}.${ext}`, {
      type: ext === "webp" ? "image/webp" : "image/png",
    });

    let lastErr: Error | null = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const fd = new FormData();
        fd.append("file", file);
        fd.append("folder", "questions");
        const res = await fetch("/api/upload", { method: "POST", body: fd });
        const data = await safeReadJson(res);
        if (!res.ok || !data.fileUrl) {
          throw new Error(String(data.error || "Failed to upload rendered question image."));
        }
        return String(data.fileUrl);
      } catch (e) {
        lastErr = e instanceof Error ? e : new Error("Image upload failed.");
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 400));
        }
      }
    }
    throw lastErr || new Error("Failed to upload rendered question image.");
  };

  const MAX_ORIG_PDF_BYTES = 4 * 1024 * 1024; // Stay safely under Vercel's 4.5 MB body limit

  const uploadOriginalPdf = async (
    file: File
  ): Promise<{ fileUrl: string; storedName: string } | null> => {
    if (file.size > MAX_ORIG_PDF_BYTES) return null;
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("folder", "questions");
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const data = await safeReadJson(res);
      if (!res.ok || !data.fileUrl || !data.storedName) return null;
      return {
        fileUrl: String(data.fileUrl),
        storedName: String(data.storedName),
      };
    } catch {
      return null;
    }
  };

  const transcribeOneItem = async (
    item: ScreenshotDraftItem
  ): Promise<{ item: ScreenshotDraftItem; notConfigured?: boolean; error?: string }> => {
    const sourceUrl = item.sourceCropUrl || item.imageUrl;
    if (!sourceUrl) return { item, error: "No image attached to transcribe." };

    let res: Response;
    try {
      res = await fetch("/api/questions/transcribe-crop", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageUrl: sourceUrl,
          medium: item.medium || resolvedDefaultMedium,
          examTrack,
        }),
        signal: AbortSignal.timeout(45_000),
      });
    } catch (err) {
      const isTimeout =
        err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
      return {
        item,
        error: isTimeout
          ? "Request timed out — tap Re-Type to retry this question."
          : "Network error while transcribing — tap Re-Type to retry.",
      };
    }
    const data = await safeReadJson(res);
    // Only mark Vision AI unconfigured when the server explicitly reports GEMINI_API_KEY is missing.
    // Never treat a temporary 503 ("model busy") as a missing API key!
    if (data.configured === false) {
      setAiConfigured(false);
      return {
        item,
        notConfigured: true,
        error: String(
          data.error ||
            "Add GEMINI_API_KEY in Vercel → Settings → Environment Variables and redeploy to auto-type equations & diagrams."
        ),
      };
    }
    if (!res.ok) {
      return {
        item,
        error: String(data.error || "Could not transcribe question image."),
      };
    }

    setAiConfigured(true);
    const nextType = String(data.type || item.type || "SINGLE_CHOICE");
    const isNum = nextType === "INTEGER" || nextType === "NUMERICAL";
    const matchedSubj =
      subjects.find((s) =>
        s.name.toLowerCase().includes(String(data.subjectHint || "").toLowerCase())
      ) ||
      subjects.find((s) => s.id === item.subjectId) ||
      subjects[0];

    let diagramOnlyUrl: string | undefined = undefined;
    const hasDiagram = Boolean(data.hasDiagram);
    if (hasDiagram && Array.isArray(data.diagramBox) && data.diagramBox.length === 4) {
      try {
        const blob = await cropDiagramFromImageUrl(
          sourceUrl.split("?")[0],
          data.diagramBox as [number, number, number, number]
        );
        if (blob) {
          const uploadedDiag = await uploadCroppedImage(
            blob,
            "png",
            `diagram_${Date.now()}_${Math.floor(Math.random() * 1000)}`
          );
          diagramOnlyUrl = uploadedDiag;
        }
      } catch {
        // Fall back safely to keeping full source crop if diagram auto-crop fails
      }
    }

    const nextOptions = isNum
      ? []
      : Array.isArray(data.options) && data.options.length > 0
      ? (data.options as Array<{ label: string; text: string; isCorrect: boolean }>).map(
          (o, idx) => ({
            label: String(o.label || ["A", "B", "C", "D"][idx] || idx + 1),
            text: String(o.text || ""),
            isCorrect: Boolean(o.isCorrect),
          })
        )
      : item.options;

    return {
      item: {
        ...item,
        prompt: String(data.prompt || item.prompt),
        type: nextType,
        subjectId: matchedSubj?.id || item.subjectId,
        subjectName: matchedSubj?.name || item.subjectName,
        chapterId: matchedSubj?.chapters[0]?.id || item.chapterId,
        medium: data.medium === "HINDI" ? "HINDI" : item.medium,
        options: nextOptions,
        numericalAnswer:
          isNum && typeof data.numericalAnswer === "number"
            ? data.numericalAnswer
            : isNum
            ? item.numericalAnswer
            : null,
        hasDiagram: Boolean(hasDiagram && (diagramOnlyUrl || (Array.isArray(data.diagramBox) && data.diagramBox.length === 4))),
        hasMath: true,
        sourceCropUrl: sourceUrl,
        diagramOnlyUrl,
        diagramBox:
          hasDiagram && Array.isArray(data.diagramBox) && data.diagramBox.length === 4
            ? (data.diagramBox as [number, number, number, number])
            : null,
        // Show ONLY the cropped diagram; never attach an uncropped promo-filled page silently!
        imageUrl: hasDiagram ? diagramOnlyUrl || undefined : undefined,
        ocrEngine: "GEMINI_VISION_OCR",
      },
    };
  };

  const mergeTranscribedPreservingAnswers = (
    latest: ScreenshotDraftItem,
    fresh: ScreenshotDraftItem
  ): ScreenshotDraftItem => {
    const latestHasCorrect = latest.options.some((o) => o.isCorrect);
    const freshHasCorrect = fresh.options.some((o) => o.isCorrect);
    const latestHasSol = Boolean(latest.solutionText && latest.solutionText.trim());
    const freshHasSol = Boolean(fresh.solutionText && fresh.solutionText.trim());

    const isLatestNum = latest.type === "INTEGER" || latest.type === "NUMERICAL";
    const latestHasNumAns =
      isLatestNum &&
      latest.numericalAnswer !== null &&
      latest.numericalAnswer !== undefined &&
      Number.isFinite(latest.numericalAnswer);

    // If Step 2 or the teacher already marked an answer on `latest`, NEVER let an older AI snapshot wipe it!
    const nextType = latestHasNumAns
      ? latest.type
      : latestHasCorrect && (fresh.type === "INTEGER" || fresh.type === "NUMERICAL")
      ? latest.type
      : fresh.type;
    const isNextNum = nextType === "INTEGER" || nextType === "NUMERICAL";
    const nextOptions = isNextNum
      ? []
      : !freshHasCorrect && latestHasCorrect
      ? (fresh.options.length > 0 ? fresh.options : latest.options).map((o) => {
          const prevOpt = latest.options.find((lo) => lo.label === o.label);
          return { ...o, isCorrect: Boolean(prevOpt?.isCorrect) };
        })
      : fresh.options;

    return {
      ...fresh,
      type: nextType,
      options: nextOptions,
      numericalAnswer:
        isNextNum
          ? latestHasNumAns
            ? latest.numericalAnswer
            : fresh.numericalAnswer
          : null,
      solutionText: latestHasSol ? latest.solutionText : freshHasSol ? fresh.solutionText : "",
    };
  };

  const handleTranscribeSingle = async (idx: number) => {
    const target = drafts[idx];
    if (!target || !(target.sourceCropUrl || target.imageUrl)) return;
    setError(null);
    setTranscribingIds((p) => ({ ...p, [idx]: true }));
    try {
      const result = await transcribeOneItem(target);
      if (result.error) {
        setError(result.error);
        return;
      }
      setDrafts((prev) =>
        prev.map((d, i) =>
          i === idx ? mergeTranscribedPreservingAnswers(d, result.item) : d
        )
      );
      setInfo(
        result.item.hasDiagram
          ? t(
              `Q${idx + 1}: Typed with LaTeX equations, arranged options & cropped diagram!`,
              `Q${idx + 1}: समीकरण (LaTeX), व्यवस्थित विकल्प और चित्र तैयार!`
            )
          : t(
              `Q${idx + 1}: Typed cleanly with LaTeX equations & arranged options!`,
              `Q${idx + 1}: समीकरण (LaTeX) और विकल्प स्पष्ट रूप से टाइप किए गए!`
            )
      );
    } finally {
      setTranscribingIds((p) => ({ ...p, [idx]: false }));
    }
  };

  const runAiTypingQueue = async (
    targets: Array<{ item: ScreenshotDraftItem; globalIdx: number }>,
    opts?: { statusPrefix?: (p: { done: number; total: number; retrying: number; failed: number }) => string }
  ): Promise<{
    done: number;
    total: number;
    diagCount: number;
    failed: number;
    cancelled: boolean;
    notConfigured?: string;
    firstErr: string;
  }> => {
    const total = targets.length;
    if (total === 0) {
      return { done: 0, total: 0, diagCount: 0, failed: 0, cancelled: false, firstErr: "" };
    }

    cancelTypingRef.current = false;
    setTranscribingAll(true);
    let done = 0;
    let diagCount = 0;
    let failed = 0;
    let retrying = 0;
    let firstErr = "";
    let notConfiguredErr = "";
    let abortAll = false;

    const pushStatus = () => {
      setTypingProgress({ done, total, retrying, failed });
      const msg = opts?.statusPrefix
        ? opts.statusPrefix({ done, total, retrying, failed })
        : t(
            `AI typing whole paper: ${done}/${total} done${retrying > 0 ? ` · ${retrying} retrying` : ""}${failed > 0 ? ` · ${failed} skipped` : ""}…`,
            `AI पूरा प्रश्न-पत्र टाइप कर रहा है: ${done}/${total} पूर्ण${retrying > 0 ? ` · ${retrying} पुनः प्रयास` : ""}…`
          );
      setInfo(msg);
      if (opts?.statusPrefix) setUploadStatus(msg);
    };

    const sleepMs = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const MAX_ATTEMPTS = 3;
    const CONCURRENCY = Math.min(4, total);

    try {
      let pending = [...targets];
      for (let attempt = 1; attempt <= MAX_ATTEMPTS && pending.length > 0 && !abortAll && !cancelTypingRef.current; attempt++) {
        if (attempt > 1) {
          retrying = pending.length;
          pushStatus();
          await sleepMs(attempt === 2 ? 1_400 : 2_800);
        }

        const nextRetry: typeof targets = [];
        let cursor = 0;

        const worker = async () => {
          while (!abortAll && !cancelTypingRef.current) {
            const mySlot = cursor++;
            if (mySlot >= pending.length) return;
            const { item, globalIdx } = pending[mySlot];
            const liveIdx =
              item.fileName && draftsRef.current[globalIdx]?.fileName !== item.fileName
                ? draftsRef.current.findIndex((c) => c.fileName === item.fileName)
                : globalIdx;
            const uiIdx = liveIdx >= 0 ? liveIdx : globalIdx;

            setTranscribingIds((p) => ({ ...p, [uiIdx]: true }));
            try {
              const r = await transcribeOneItem(item);
              if (r.notConfigured) {
                notConfiguredErr = r.error || "Vision AI is not configured yet.";
                abortAll = true;
                return;
              }
              if (r.error) {
                if (!firstErr) firstErr = r.error;
                if (attempt < MAX_ATTEMPTS) {
                  nextRetry.push({ item, globalIdx });
                } else {
                  failed++;
                }
                continue;
              }

              setDrafts((prev) => {
                const copy = [...prev];
                const matchIdx =
                  item.fileName && copy[globalIdx]?.fileName !== item.fileName
                    ? copy.findIndex((c) => c.fileName === item.fileName)
                    : globalIdx;
                if (matchIdx >= 0 && copy[matchIdx]) {
                  copy[matchIdx] = mergeTranscribedPreservingAnswers(copy[matchIdx], r.item);
                }
                return copy;
              });
              done++;
              if (r.item.hasDiagram) diagCount++;
            } finally {
              setTranscribingIds((p) => ({ ...p, [uiIdx]: false }));
              pushStatus();
            }
          }
        };

        await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
        pending = nextRetry;
        retrying = pending.length;
      }

      if (cancelTypingRef.current && pending.length > 0) {
        failed += 0;
      }
      return {
        done,
        total,
        diagCount,
        failed,
        cancelled: cancelTypingRef.current,
        notConfigured: notConfiguredErr || undefined,
        firstErr,
      };
    } finally {
      setTranscribingAll(false);
      setTypingProgress(null);
      cancelTypingRef.current = false;
    }
  };

  const handleTranscribeAll = async () => {
    const targets = draftsRef.current
      .map((item, globalIdx) => ({ item, globalIdx }))
      .filter(({ item }) => Boolean(item.sourceCropUrl || item.imageUrl) && item.ocrEngine !== "GEMINI_VISION_OCR");
    if (targets.length === 0) return;

    setError(null);
    setOcrHint(null);
    try {
      const res = await runAiTypingQueue(targets);
      if (res.notConfigured) {
        setInfo(null);
        setError(res.notConfigured);
        return;
      }
      if (res.cancelled) {
        setInfo(
          t(
            `Paused after typing ${res.done}/${res.total} question(s). Tap "Type All Equations (AI)" to finish the rest.`,
            `${res.done}/${res.total} प्रश्न टाइप कर रोक दिया गया। शेष पूर्ण करने के लिए पुनः दबाएँ।`
          )
        );
        return;
      }
      if (res.done > 0) {
        setInfo(
          t(
            `Typed ${res.done}/${res.total} question(s) with LaTeX equations, arranged options & ${res.diagCount} diagram crop(s)!`,
            `${res.done}/${res.total} प्रश्न LaTeX समीकरण, व्यवस्थित विकल्प और ${res.diagCount} चित्रों के साथ तैयार!`
          )
        );
        setOcrHint(
          res.failed > 0
            ? t(
                `${res.failed} question(s) still failed after 3 auto-retries (${res.firstErr}). Tap "Type All Equations (AI)" once more or "Re-Type" on those cards.`,
                `${res.failed} प्रश्न 3 प्रयासों के बाद भी शेष रहे। कृपया पुनः "सभी समीकरण टाइप करें" दबाएँ।`
              )
            : null
        );
      } else {
        setInfo(null);
        setError(
          res.firstErr ||
            t(
              "Could not type the remaining questions right now. Please wait a few seconds and try again.",
              "शेष प्रश्न अभी टाइप नहीं हो सके। कृपया कुछ सेकंड प्रतीक्षा करके पुनः प्रयास करें।"
            )
        );
      }
    } catch (err) {
      setInfo(null);
      setError(err instanceof Error ? err.message : "Unexpected error while typing questions.");
    }
  };

  const uploadFiles = async (fileList: File[], modeOverride?: "visual" | "exact" | "text") => {
    const activePdfMode = modeOverride ?? pdfMode;
    if (fileList.length === 0) {
      setError(t("Please select at least one file.", "कृपया कम से कम एक फ़ाइल चुनें।"));
      return;
    }
    setUploading(true);
    setUploadStatus(t("Checking files (Question Paper vs Answer Key / Solutions)…", "फ़ाइलों की जाँच हो रही है (प्रश्न-पत्र व उत्तर-कुंजी/हल)…"));
    setError(null);
    setInfo(null);
    setOcrHint(null);
    try {
      // Auto-detect Answer Key / Hints & Solutions files (by filename OR page 1-2 content!)
      const questionFileList: File[] = [];
      const detectedSolutionFiles: File[] = [];
      const { peekPdfHeaderText } = await import("@/lib/pdf-visual-splitter");

      for (const f of fileList) {
        const lower = f.name.toLowerCase();
        const isPdf = f.type === "application/pdf" || lower.endsWith(".pdf");
        const isTxt = f.type.startsWith("text/") || lower.endsWith(".txt") || lower.endsWith(".md");
        let isSol = isSolutionOrKeyFilename(f.name);
        if (!isSol && isPdf) {
          const sample = await peekPdfHeaderText(f);
          if (sample && isSolutionOrKeyDocumentText(sample)) {
            isSol = true;
          }
        } else if (!isSol && isTxt) {
          try {
            const sample = (await f.text()).slice(0, 6000);
            if (isSolutionOrKeyDocumentText(sample)) {
              isSol = true;
            }
          } catch {
            // ignore
          }
        }
        if (isSol) detectedSolutionFiles.push(f);
        else questionFileList.push(f);
      }

      // If faculty uploaded ONLY a Solution / Answer Key file while questions are already on screen,
      // match it directly onto existing questions instead of creating fake question cards!
      if (questionFileList.length === 0 && detectedSolutionFiles.length > 0) {
        if (drafts.length > 0) {
          setUploading(false);
          setUploadStatus(null);
          await handleUploadSolutionFiles(detectedSolutionFiles);
          return;
        }
        setError(
          t(
            `Detected "${detectedSolutionFiles.map((f) => f.name).join(", ")}" as an Answer Key / Solutions file. Please upload the Question Paper first (or upload both together)!`,
            `"${detectedSolutionFiles.map((f) => f.name).join(", ")}" उत्तर-कुंजी / हल फ़ाइल प्रतीत होती है। कृपया पहले प्रश्न-पत्र अपलोड करें (या दोनों साथ अपलोड करें)!`
          )
        );
        return;
      }

      const effectiveFiles = questionFileList.length > 0 ? questionFileList : fileList;
      const incomingPdfs = effectiveFiles.filter(
        (f) => f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf")
      );
      if (incomingPdfs[0]) lastPdfFileRef.current = incomingPdfs[0];

      // 0. Exact Printed PDF Mode (renders every page verbatim — zero OCR loss!)
      if (activePdfMode === "exact" && incomingPdfs.length > 0) {
        const pdfFile = incomingPdfs[0];
        revokePreviewUrls();
        const { renderPdfPagesExact } = await import("@/lib/pdf-page-renderer");
        const [origPdf, rendered] = await Promise.all([
          uploadOriginalPdf(pdfFile),
          renderPdfPagesExact(pdfFile, (label) => setUploadStatus(label)),
        ]);

        if (rendered.pages.length === 0) {
          setError(
            t(
              "Could not render pages from this PDF. Try another PDF file.",
              "इस PDF के पृष्ठ लोड नहीं हो सके। कृपया दूसरी PDF फ़ाइल चुनें।"
            )
          );
          return;
        }

        const uploadedPages: UploadedPdfPage[] = [];
        const BATCH = 2;
        for (let i = 0; i < rendered.pages.length; i += BATCH) {
          const slice = rendered.pages.slice(i, i + BATCH);
          setUploadStatus(
            t(
              `Uploading printed pages (${Math.min(i + BATCH, rendered.pages.length)} of ${rendered.pages.length})…`,
              `मूल पृष्ठ अपलोड हो रहे हैं (${Math.min(i + BATCH, rendered.pages.length)} / ${rendered.pages.length})…`
            )
          );
          const batchRes = await Promise.all(
            slice.map(async (p) => {
              if (p.previewDataUrl.startsWith("blob:")) {
                previewUrlsRef.current.push(p.previewDataUrl);
              }
              const rawImageUrl = await uploadCroppedImage(
                p.blob,
                p.ext,
                `printed_p${p.pageNumber}_${Date.now()}`
              );
              const imageUrl = attachOriginalPdfRef(
                rawImageUrl,
                origPdf?.storedName,
                p.pageNumber
              );
              return {
                pageNumber: p.pageNumber,
                imageUrl,
                previewDataUrl: p.previewDataUrl,
                detectedQNums: p.detectedQNums,
              };
            })
          );
          uploadedPages.push(...batchRes);
        }

        const fallbackSubj =
          subjects.find((s) => s.id === defaultSubjectId) || subjects[0];

        let initialRows: PrintedQuestionRow[];
        if (rendered.detectedQuestions.length > 0) {
          initialRows = rendered.detectedQuestions.map((dq, idx) => {
            const matchedSubj = dq.subjectHint
              ? subjects.find((s) =>
                  s.name.toLowerCase().includes(dq.subjectHint.toLowerCase())
                ) || fallbackSubj
              : fallbackSubj;
            const validType: PrintedQuestionRow["type"] =
              dq.typeHint === "MULTIPLE_CHOICE" ||
              dq.typeHint === "INTEGER" ||
              dq.typeHint === "NUMERICAL"
                ? dq.typeHint
                : "SINGLE_CHOICE";
            return {
              qNum: idx + 1,
              pageNumber: dq.pageNumber,
              type: validType,
              selectedOptions: [],
              numericalAnswer: "",
              subjectId: matchedSubj?.id || "",
            };
          });
        } else {
          // Scanned / image-only PDF: default to 5 Qs per page (capped at 25 initially; easy to change)
          const initialCount = Math.min(25, Math.max(5, uploadedPages.length * 4));
          initialRows = Array.from({ length: initialCount }, (_, idx) => ({
            qNum: idx + 1,
            pageNumber: uploadedPages[Math.min(uploadedPages.length - 1, Math.floor((idx * uploadedPages.length) / initialCount))]?.pageNumber || 1,
            type: "SINGLE_CHOICE" as const,
            selectedOptions: [],
            numericalAnswer: "",
            subjectId: fallbackSubj?.id || "",
          }));
        }

        setPrintedPdf({
          fileName: pdfFile.name,
          originalPdfUrl: origPdf?.fileUrl || null,
          pages: uploadedPages,
          initialRows,
        });
        const extraNotes: string[] = [];
        if (incomingPdfs.length > 1) {
          extraNotes.push(
            t(
              `Opened "${pdfFile.name}" (${incomingPdfs.length - 1} extra PDF skipped).`,
              `"${pdfFile.name}" खोली गई (${incomingPdfs.length - 1} अतिरिक्त PDF छोड़ी गई)।`
            )
          );
        }
        if (rendered.truncated) {
          extraNotes.push(
            t(
              `First 25 of ${rendered.totalPagesInPdf} pages loaded.`,
              `${rendered.totalPagesInPdf} में से पहले 25 पृष्ठ लोड हुए।`
            )
          );
        }
        if (!origPdf && pdfFile.size > MAX_ORIG_PDF_BYTES) {
          extraNotes.push(
            t(
              "PDF exceeds 4 MB so only lossless page images were stored (Native PDF toggle disabled).",
              "PDF 4 MB से बड़ी है, इसलिए केवल उच्च गुणवत्ता वाली पृष्ठ छवियाँ सहेजी गई हैं।"
            )
          );
        } else if (origPdf) {
          extraNotes.push(
            t(
              "Original untouched PDF saved — use Native PDF toggle anytime.",
              "मूल PDF सुरक्षित है — कभी भी 'मूल PDF' विकल्प चुनें।"
            )
          );
        }
        setInfo(
          t(
            `Rendered ${uploadedPages.length} crisp lossless printed page(s). ${extraNotes.join(" ")} Mark the answer key below and click Save!`,
            `${uploadedPages.length} स्पष्ट मूल PDF पृष्ठ तैयार। ${extraNotes.join(" ")} नीचे सही उत्तर चिह्नित करें और सहेजें!`
          )
        );
        return;
      }

      const pdfFiles =
        activePdfMode === "visual"
          ? incomingPdfs
          : [];
      const otherFiles =
        activePdfMode === "visual"
          ? effectiveFiles.filter(
              (f) => !(f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf"))
            )
          : effectiveFiles;

      const collected: ScreenshotDraftItem[] = [];
      let totalSkippedHeaders = 0;
      let totalDiagrams = 0;
      let totalOptionsDetected = 0;
      const fallbackPdfs: File[] = [];

      // 1. Visual PDF Cropping (keeps 100% EXACT math, chemical reactions, graphs & shapes!)
      if (pdfFiles.length > 0) {
        const { extractVisualPdfQuestions } = await import("@/lib/pdf-visual-splitter");
        for (const pdfFile of pdfFiles) {
          try {
            const [origPdf, result] = await Promise.all([
              uploadOriginalPdf(pdfFile),
              extractVisualPdfQuestions(pdfFile, (label) => setUploadStatus(label)),
            ]);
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
                      const rawUrl = await uploadCroppedImage(
                        d.imageBlob,
                        d.imageExt || "png",
                        `q${d.questionNumber}_p${d.pageNumber}`
                      );
                      imageUrl = attachOriginalPdfRef(
                        rawUrl,
                        origPdf?.storedName,
                        d.pageNumber
                      );
                    } finally {
                      if (d.previewDataUrl?.startsWith("blob:")) {
                        URL.revokeObjectURL(d.previewDataUrl);
                      }
                    }
                  }
                  if (d.hasDiagram) totalDiagrams++;
                  if (d.optionsDetected) totalOptionsDetected++;
                  const matchedSubj =
                    subjects.find((s) =>
                      s.name.toLowerCase().includes((d.subjectHint || "").toLowerCase())
                    ) ||
                    subjects.find((s) => s.id === defaultSubjectId) ||
                    subjects[0];

                  const item: ScreenshotDraftItem = {
                    imageUrl,
                    sourceCropUrl: imageUrl,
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
                        : ["A", "B", "C", "D"].map((l) => ({
                            label: l,
                            text: d.medium === "HINDI" ? `विकल्प ${l}` : `Option ${l}`,
                            isCorrect: false,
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
            "No questions found. Try switching between Clean Text and PDF Crop mode.",
            "कोई प्रश्न नहीं मिला। कृपया मोड बदलकर पुनः प्रयास करें।"
          )
        );
        return;
      }

      // If an Answer Key / Hints & Solutions PDF/file was uploaded together with the Question Paper,
      // parse it separately and merge every answer & solution straight onto its matching question!
      let autoAnsMatched = 0;
      let autoSolMatched = 0;
      const autoSolNoteNames = detectedSolutionFiles.map((f) => f.name).join(", ");
      if (detectedSolutionFiles.length > 0) {
        setUploadStatus(
          t(
            `Matching answers & solutions from ${autoSolNoteNames}…`,
            `${autoSolNoteNames} से उत्तर-कुंजी व हल मिलाया जा रहा है…`
          )
        );
        try {
          const { parseSolutionFilesSmart } = await import("@/lib/solution-pdf-client");
          const solData = await parseSolutionFilesSmart(
            detectedSolutionFiles,
            undefined,
            (label) => setUploadStatus(label)
          );
          const ansMap = solData.answers || {};
          const solMap = solData.solutions || {};
          for (let i = 0; i < collected.length; i++) {
            const cur = collected[i];
            const qNum = getDraftQuestionNumber(cur.fileName, i);
            const fallbackNum = i + 1;
            const entry =
              ansMap[qNum] ?? ansMap[String(qNum)] ?? ansMap[fallbackNum] ?? ansMap[String(fallbackNum)];
            const solTxt =
              solMap[qNum] ?? solMap[String(qNum)] ?? solMap[fallbackNum] ?? solMap[String(fallbackNum)];
            if (entry) {
              const updated = applyAnswerKeyEntry(
                {
                  prompt: cur.prompt,
                  type: (cur.type || "SINGLE_CHOICE") as Parameters<typeof applyAnswerKeyEntry>[0]["type"],
                  difficulty: (cur.difficulty || "MEDIUM") as Parameters<typeof applyAnswerKeyEntry>[0]["difficulty"],
                  subjectHint: cur.subjectName || "General",
                  medium: cur.medium,
                  options: cur.options,
                  numericalAnswer: cur.numericalAnswer,
                  solutionText: cur.solutionText,
                },
                entry
              );
              collected[i] = {
                ...cur,
                type: updated.type,
                options: updated.options,
                numericalAnswer: updated.numericalAnswer,
              };
              autoAnsMatched++;
            }
            if (solTxt && solTxt.trim()) {
              collected[i] = {
                ...collected[i],
                solutionText: solTxt.trim(),
              };
              autoSolMatched++;
            }
          }
        } catch (solErr) {
          console.warn("Auto-solution matching warning:", solErr);
        }
      }

      // Also apply any Answer Key / Solutions already staged in Step 2 (uploaded BEFORE the Question Paper!)
      let stagedMatchedNote = "";
      if (stagedSolBundle) {
        const sAns = stagedSolBundle.answers;
        const sSol = stagedSolBundle.solutions;
        let sAnsCnt = 0;
        let sSolCnt = 0;
        for (let i = 0; i < collected.length; i++) {
          const cur = collected[i];
          const qNum = getDraftQuestionNumber(cur.fileName, i);
          const fallbackNum = i + 1;
          const entry = sAns[qNum] ?? sAns[String(qNum)] ?? sAns[fallbackNum] ?? sAns[String(fallbackNum)];
          const solTxt = sSol[qNum] ?? sSol[String(qNum)] ?? sSol[fallbackNum] ?? sSol[String(fallbackNum)];
          if (entry) {
            const updated = applyAnswerKeyEntry(
              {
                prompt: cur.prompt,
                type: (cur.type || "SINGLE_CHOICE") as Parameters<typeof applyAnswerKeyEntry>[0]["type"],
                difficulty: (cur.difficulty || "MEDIUM") as Parameters<typeof applyAnswerKeyEntry>[0]["difficulty"],
                subjectHint: cur.subjectName || "General",
                medium: cur.medium,
                options: cur.options,
                numericalAnswer: cur.numericalAnswer,
                solutionText: cur.solutionText,
              },
              entry
            );
            collected[i] = {
              ...cur,
              type: updated.type,
              options: updated.options,
              numericalAnswer: updated.numericalAnswer,
            };
            sAnsCnt++;
          }
          if (solTxt && solTxt.trim()) {
            collected[i] = { ...collected[i], solutionText: solTxt.trim() };
            sSolCnt++;
            autoSolMatched++;
          }
        }
        if (sAnsCnt > 0 || sSolCnt > 0) {
          stagedMatchedNote = ` · Applied Step 2 Key/Solutions (${sAnsCnt} answer(s) & ${sSolCnt} solution(s))!`;
        }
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

      const existingCount = drafts.length;
      setDrafts((prev) => [...prev, ...collected]);
      if (autoSolMatched > 0) {
        const expPatch: Record<number, boolean> = {};
        collected.forEach((c, i) => {
          if (c.solutionText && c.solutionText.trim()) expPatch[existingCount + i] = true;
        });
        setExpandedSolutions((prev) => ({ ...prev, ...expPatch }));
      }
      const solMatchedSuffix =
        (detectedSolutionFiles.length > 0
          ? ` · Auto-detected "${autoSolNoteNames}" as Solutions (matched ${autoAnsMatched} answer(s) & ${autoSolMatched} solution(s))!`
          : "") + stagedMatchedNote;

      if (pdfFiles.length > 0 && collected.some((c) => c.ocrEngine === "PDF_VISUAL_CROP")) {
        const cropCount = collected.filter((c) => c.ocrEngine === "PDF_VISUAL_CROP").length;

        // Check live Vision AI status so auto-typing kicks in immediately after upload
        let aiReady = aiConfigured;
        if (aiReady === null) {
          try {
            const chk = await fetch("/api/questions/transcribe-crop");
            const chkJson = chk.ok ? await chk.json() : null;
            aiReady = Boolean(chkJson?.configured);
            setAiConfigured(aiReady);
          } catch {
            aiReady = false;
          }
        }

        if (aiReady) {
          const targets = collected
            .map((item, localIdx) => ({ item, globalIdx: existingCount + localIdx }))
            .filter(({ item }) => item.ocrEngine === "PDF_VISUAL_CROP" && Boolean(item.sourceCropUrl || item.imageUrl));

          // Flip uploading=false right as AI typing starts so Step 2 (Answer Key & Solutions) is immediately usable!
          setUploading(false);
          setUploadStatus(null);
          const qRes = await runAiTypingQueue(targets, {
            statusPrefix: ({ done, total, retrying, failed }) =>
              t(
                `AI typing whole paper: ${done}/${total} done${retrying > 0 ? ` · ${retrying} retrying` : ""}${failed > 0 ? ` · ${failed} skipped` : ""}…`,
                `AI पूरा प्रश्न-पत्र टाइप कर रहा है: ${done}/${total} पूर्ण${retrying > 0 ? ` · ${retrying} पुनः प्रयास` : ""}…`
              ),
          });

          if (qRes.notConfigured) {
            setError(qRes.notConfigured);
            return;
          }
          if (qRes.cancelled) {
            setInfo(
              t(
                `Paused after auto-typing ${qRes.done}/${qRes.total} question(s). Tap "Type All Remaining" to finish anytime.${solMatchedSuffix}`,
                `${qRes.done}/${qRes.total} प्रश्न टाइप कर रोक दिया गया। शेष कभी भी पूरा करें।${solMatchedSuffix}`
              )
            );
          } else if (qRes.done > 0) {
            setInfo(
              t(
                `Auto-typed ${qRes.done}/${qRes.total} question(s) with exact LaTeX equations, arranged options${qRes.diagCount ? ` & ${qRes.diagCount} diagram(s)` : ""}.${solMatchedSuffix}`,
                `${qRes.done}/${qRes.total} प्रश्न सटीक LaTeX समीकरण, व्यवस्थित विकल्प${qRes.diagCount ? ` और ${qRes.diagCount} चित्रों` : ""} के साथ स्वतः टाइप हो गए!${solMatchedSuffix}`
              )
            );
            setOcrHint(
              qRes.failed > 0
                ? t(
                    `${qRes.failed} question(s) still failed after 3 auto-retries (${qRes.firstErr}). Tap "Type All Remaining" once more.`,
                    `${qRes.failed} प्रश्न 3 प्रयासों के बाद भी शेष रहे। कृपया पुनः "Type All Remaining" दबाएँ।`
                  )
                : null
            );
          } else if (qRes.firstErr) {
            setError(
              t(
                `AI typing returned an error: ${qRes.firstErr}`,
                `AI टाइपिंग त्रुटि: ${qRes.firstErr}`
              )
            );
          }
        } else {
          setInfo(
            t(
              `Separated ${cropCount} question(s) [${typeSummary}] — add GEMINI_API_KEY in Vercel to auto-type equations & remove cropped screenshots.${solMatchedSuffix}`,
              `PDF से ${cropCount} प्रश्न अलग किए गए [${typeSummary}] — समीकरण स्वतः टाइप करने के लिए Vercel में GEMINI_API_KEY जोड़ें।${solMatchedSuffix}`
            )
          );
        }
      } else {
        setInfo(
          (typeSummary
            ? `${serverMsg || `Extracted ${collected.length} question(s)`} [${typeSummary}]`
            : serverMsg ||
              t(
                `Extracted & auto-arranged ${collected.length} question(s).`,
                `${collected.length} प्रश्न निकाले और स्वतः व्यवस्थित किए गए।`
              )) + solMatchedSuffix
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

  const applySolutionBundle = (
    answers: Record<string | number, AnswerKeyEntry>,
    solutions: Record<string | number, string>,
    engineLabel?: string
  ) => {
    const currentDrafts = draftsRef.current;
    let ansMatched = 0;
    let solMatched = 0;

    const applyToList = (list: ScreenshotDraftItem[]) => {
      let localAns = 0;
      let localSol = 0;
      const updated = list.map((d, idx) => {
        const qNum = getDraftQuestionNumber(d.fileName, idx);
        const fallbackNum = idx + 1;
        const ansEntry =
          answers[qNum] ?? answers[String(qNum)] ?? answers[fallbackNum] ?? answers[String(fallbackNum)];
        const solRaw =
          solutions[qNum] ?? solutions[String(qNum)] ?? solutions[fallbackNum] ?? solutions[String(fallbackNum)];

        let next = d;
        if (ansEntry) {
          const applied = applyAnswerKeyEntry(
            {
              prompt: next.prompt,
              type: (next.type || "SINGLE_CHOICE") as Parameters<typeof applyAnswerKeyEntry>[0]["type"],
              difficulty: (next.difficulty || "MEDIUM") as Parameters<typeof applyAnswerKeyEntry>[0]["difficulty"],
              subjectHint: next.subjectName || "General",
              medium: next.medium,
              options: next.options,
              numericalAnswer: next.numericalAnswer,
              solutionText: next.solutionText,
            },
            ansEntry
          );
          next = {
            ...next,
            type: applied.type,
            options: applied.options,
            numericalAnswer: applied.numericalAnswer,
          };
          localAns++;
        }
        if (solRaw && solRaw.trim()) {
          next = { ...next, solutionText: solRaw.trim() };
          localSol++;
        }
        return next;
      });
      const finalList = solAutoArrange && !transcribingAll ? sortQuestionsForExam(updated) : updated;
      return { finalList, localAns, localSol };
    };

    const preview = applyToList(currentDrafts);
    ansMatched = preview.localAns;
    solMatched = preview.localSol;

    const expandedNext: Record<number, boolean> = {};
    preview.finalList.forEach((d, i) => {
      if (d.solutionText && d.solutionText.trim()) expandedNext[i] = true;
    });

    setDrafts((prev) => applyToList(prev).finalList);

    if (solMatched > 0) {
      setExpandedSolutions((prev) => ({ ...prev, ...expandedNext }));
    }

    if (ansMatched === 0 && solMatched === 0) {
      setError(
        t(
          "No matching question numbers found. Use numbered format like '1. (B) Since F=ma...' or upload a clear Answer Key / Solution file.",
          "कोई मेल खाने वाला प्रश्न क्रमांक नहीं मिला। कृपया '1. (B) हल...' जैसा क्रमांकित प्रारूप उपयोग करें।"
        )
      );
    } else {
      setError(null);
      setInfo(
        t(
          `Matched ${ansMatched} answer(s) & ${solMatched} solution(s)${
            solAutoArrange && !transcribingAll ? " and rearranged by Subject → Type → Difficulty" : ""
          }${engineLabel ? ` (${engineLabel})` : ""}!`,
          `${ansMatched} उत्तर और ${solMatched} हल सफलतापूर्वक जोड़े गए${
            solAutoArrange && !transcribingAll ? " और विषय/प्रकार अनुसार क्रमबद्ध किए गए" : ""
          }!`
        )
      );
      setSolPanelOpen(false);
    }
  };

  const handleMatchSolutionText = async () => {
    if (!solText.trim()) {
      setError(t("Paste Answer Key or Solutions text first, or upload a file.", "पहले उत्तर-कुंजी या हल पेस्ट करें अथवा फ़ाइल अपलोड करें।"));
      return;
    }
    setSolBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/questions/parse-solutions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: solText }),
      });
      const data = await safeReadJson(res);
      if (!res.ok) {
        setError(String(data.error || "Could not parse solutions."));
        return;
      }
      const parsedAnswers = (data.answers as Record<string, AnswerKeyEntry>) || {};
      const parsedSolutions = (data.solutions as Record<string, string>) || {};
      const ansCnt = Object.keys(parsedAnswers).length;
      const solCnt = Object.keys(parsedSolutions).length;
      const eng = String(data.engine || "");
      setStagedSolBundle({
        answers: parsedAnswers,
        solutions: parsedSolutions,
        fileNames: ["Pasted text"],
        engine: eng,
      });
      if (draftsRef.current.length > 0) {
        applySolutionBundle(parsedAnswers, parsedSolutions, eng);
      } else {
        setSolPanelOpen(false);
        if (ansCnt === 0 && solCnt === 0) {
          setError(t("No numbered answers or solutions detected in pasted text.", "पेस्ट किए गए टेक्स्ट में कोई क्रमांकित उत्तर या हल नहीं मिला।"));
        } else {
          setInfo(
            t(
              `Saved ${ansCnt} answer(s) & ${solCnt} solution(s) in Step 2! Upload your Question Paper in Step 1 to attach them automatically.`,
              `चरण 2 में ${ansCnt} उत्तर व ${solCnt} हल तैयार हैं! अब चरण 1 में प्रश्न-पत्र अपलोड करें — वे अपने आप जुड़ जाएंगे।`
            )
          );
        }
      }
    } catch {
      setError(t("Network error while matching solutions.", "हल मिलान के दौरान नेटवर्क त्रुटि।"));
    } finally {
      setSolBusy(false);
    }
  };

  const handleUploadSolutionFiles = async (fileList: FileList | File[]) => {
    const arr = Array.from(fileList);
    if (arr.length === 0) return;
    setSolBusy(true);
    setError(null);
    setInfo(
      t(
        `Reading Answer Key / Solutions from ${arr.length} file(s)…`,
        `${arr.length} फ़ाइल से उत्तर-कुंजी और हल पढ़ा जा रहा है…`
      )
    );
    try {
      const { parseSolutionFilesSmart } = await import("@/lib/solution-pdf-client");
      const data = await parseSolutionFilesSmart(
        arr,
        solText.trim() || undefined,
        (label) => setInfo(label)
      );
      const parsedAnswers = data.answers || {};
      const parsedSolutions = data.solutions || {};
      const ansCnt = Object.keys(parsedAnswers).length;
      const solCnt = Object.keys(parsedSolutions).length;
      const eng = data.engine || "";
      const fileNames = arr.map((f) => f.name);
      setStagedSolBundle({
        answers: parsedAnswers,
        solutions: parsedSolutions,
        fileNames,
        engine: eng,
      });
      if (draftsRef.current.length > 0) {
        applySolutionBundle(parsedAnswers, parsedSolutions, eng);
      } else if (ansCnt === 0 && solCnt === 0) {
        setError(
          t(
            `Could not detect numbered answers or solutions in "${fileNames.join(", ")}". Try another PDF/image or paste text directly.`,
            `"${fileNames.join(", ")}" में कोई क्रमांकित उत्तर या हल नहीं मिला। कृपया दूसरी फ़ाइल चुनें या सीधे टेक्स्ट पेस्ट करें।`
          )
        );
      } else {
        setInfo(
          t(
            `Ready! Loaded ${ansCnt} answer(s) & ${solCnt} solution(s) from "${fileNames.join(", ")}" (${eng}). Now upload your Question Paper in Step 1 and everything will match automatically!`,
            `तैयार! "${fileNames.join(", ")}" से ${ansCnt} उत्तर व ${solCnt} हल लोड हो गए। अब चरण 1 में प्रश्न-पत्र अपलोड करें — सब अपने आप जुड़ जाएगा!`
          )
        );
      }
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : t("Network error while uploading solution file.", "हल फ़ाइल अपलोड करते समय नेटवर्क त्रुटि।")
      );
    } finally {
      setSolBusy(false);
      if (solFileRef.current) solFileRef.current.value = "";
      if (topSolFileRef.current) topSolFileRef.current.value = "";
    }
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
    const badIntIdx = drafts.findIndex(
      (d) =>
        d.type === "INTEGER" &&
        d.numericalAnswer !== null &&
        d.numericalAnswer !== undefined &&
        (!Number.isFinite(d.numericalAnswer) || !Number.isInteger(d.numericalAnswer))
    );
    if (badIntIdx !== -1) {
      setError(
        t(
          `Q${badIntIdx + 1}: Integer-type questions require a whole number.`,
          `Q${badIntIdx + 1}: पूर्णांक प्रश्न के लिए पूर्ण संख्या लिखें।`
        )
      );
      return;
    }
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
      setStagedSolBundle(null);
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
      {printedPdf ? (
        <PrintedPdfPaperBuilder
          fileName={printedPdf.fileName}
          originalPdfUrl={printedPdf.originalPdfUrl}
          pages={printedPdf.pages}
          initialRows={printedPdf.initialRows}
          subjects={subjects}
          defaultSubjectId={defaultSubjectId}
          defaultMedium={resolvedDefaultMedium}
          saveLabel={saveLabel}
          initialSolutionBundle={stagedSolBundle}
          onReset={() => {
            revokePreviewUrls();
            setPrintedPdf(null);
            setInfo(null);
            setError(null);
          }}
          onSave={async (items) => {
            await onSave(items);
            revokePreviewUrls();
            setPrintedPdf(null);
            setStagedSolBundle(null);
          }}
          onSeparateQuestions={
            lastPdfFileRef.current
              ? () => {
                  const file = lastPdfFileRef.current;
                  if (!file) return;
                  revokePreviewUrls();
                  setPrintedPdf(null);
                  setPdfMode("visual");
                  void uploadFiles([file], "visual");
                }
              : undefined
          }
        />
      ) : (
      <>
      {/* Dedicated 2-Section Uploader: (1) Question Paper  |  (2) Answer Key & Solutions / Hints */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* SECTION 1: QUESTION PAPER */}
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
          className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-5 text-center transition-colors lg:col-span-7 ${
            dragging
              ? "border-[#1E3A8A] bg-blue-50/70 dark:bg-blue-950/30"
              : "border-[var(--border)] bg-[var(--surface-muted)]/35"
          }`}
        >
          <span className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-[#1E3A8A]/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#1E3A8A] dark:bg-blue-950 dark:text-blue-300">
            {drafts.length > 0
              ? t("Step 1 · Question Paper Loaded ✓", "चरण 1 · प्रश्न-पत्र अपलोड हो गया ✓")
              : t("Step 1 · Question Paper", "चरण 1 · प्रश्न-पत्र")}
          </span>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-[#1E3A8A] dark:bg-blue-950/60 dark:text-blue-300">
            <FileUp className="h-5 w-5" />
          </div>
          <p className="mt-2 text-sm font-bold text-[var(--fg)]">
            {uploading
              ? uploadStatus || t("Extracting & auto-arranging questions…", "प्रश्न निकाले और व्यवस्थित किए जा रहे हैं…")
              : t(
                  "Upload Question Paper (PDF, Photo, Word, Excel)",
                  "प्रश्न-पत्र अपलोड करें (PDF, फ़ोटो, Word, Excel)"
                )}
          </p>
          <p className="mt-1 text-[11px] text-[var(--fg-muted)]">
            {t(
              "Separates every question with A/B/C/D options (or value box for Integer/Numerical).",
              "हर प्रश्न और उसके विकल्प (A/B/C/D) स्वतः अलग किए जाते हैं।"
            )}
          </p>

          {/* PDF Mode Switch */}
          <div className="mt-3 inline-flex flex-wrap justify-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => setPdfMode("visual")}
              className={`cursor-pointer rounded-lg px-2.5 py-1 transition-colors ${
                pdfMode === "visual"
                  ? "bg-[#1E3A8A] text-white"
                  : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
              }`}
            >
              {t("Separate Each Q", "हर प्रश्न अलग करें")}
            </button>
            <button
              type="button"
              onClick={() => setPdfMode("exact")}
              className={`cursor-pointer rounded-lg px-2.5 py-1 transition-colors ${
                pdfMode === "exact"
                  ? "bg-[#1E3A8A] text-white"
                  : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
              }`}
            >
              {t("Full Printed Pages", "पूरे मूल पृष्ठ")}
            </button>
            <button
              type="button"
              onClick={() => setPdfMode("text")}
              className={`cursor-pointer rounded-lg px-2.5 py-1 transition-colors ${
                pdfMode === "text"
                  ? "bg-[#1E3A8A] text-white"
                  : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
              }`}
            >
              {t("Text Only", "केवल टेक्स्ट")}
            </button>
          </div>
          {pdfMode === "text" && (
            <p className="mt-2 max-w-md rounded-lg border border-amber-200 bg-amber-50/80 px-3 py-1.5 text-[10px] font-medium text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
              {t(
                "Note: Text-only mode drops diagrams. For Maths, Physics, Chemistry & Hindi, use “Separate Each Q”.",
                "नोट: केवल टेक्स्ट मोड में चित्र हट जाते हैं। गणित/विज्ञान/हिंदी के लिए 'हर प्रश्न अलग करें' चुनें।"
              )}
            </p>
          )}
          <div className="mt-3.5 flex flex-wrap justify-center gap-2">
            <Button
              type="button"
              size="sm"
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
            >
              <FileText className="h-4 w-4" /> {t("Upload Question Paper", "प्रश्न-पत्र चुनें")}
            </Button>
            <label className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--fg)] hover:bg-[var(--surface-muted)]">
              <Camera className="h-4 w-4" /> {t("Take Photo", "कैमरा")}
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

        {/* SECTION 2: DEDICATED ANSWER KEY & SOLUTIONS / HINTS */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setSolDragging(true);
          }}
          onDragLeave={() => setSolDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setSolDragging(false);
            if (!uploading && e.dataTransfer.files?.length) {
              void handleUploadSolutionFiles(e.dataTransfer.files);
            }
          }}
          className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-5 text-center transition-all lg:col-span-5 ${
            solDragging
              ? "border-indigo-600 bg-indigo-50/80 dark:bg-indigo-950/35"
              : stagedSolBundle
              ? "border-emerald-400 bg-emerald-50/40 dark:border-emerald-800 dark:bg-emerald-950/20"
              : drafts.length > 0
              ? "border-indigo-500 bg-indigo-50/60 ring-2 ring-indigo-300/60 dark:border-indigo-600 dark:bg-indigo-950/30"
              : "border-indigo-300/80 bg-indigo-50/25 dark:border-indigo-900/70 dark:bg-indigo-950/15"
          }`}
        >
          <span
            className={`mb-2 inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
              drafts.length > 0
                ? "bg-indigo-600 text-white"
                : "bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200"
            }`}
          >
            {drafts.length > 0
              ? t("Step 2 · Ready — Upload Now", "चरण 2 · अभी अपलोड करें")
              : t("Step 2 · Optional", "चरण 2 · वैकल्पिक")}
          </span>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
            <BookOpenCheck className="h-5 w-5" />
          </div>
          <p className="mt-2 text-sm font-bold text-[var(--fg)]">
            {solBusy
              ? t("Reading Answer Key & Solutions…", "उत्तर-कुंजी और हल पढ़ा जा रहा है…")
              : t("Answer Key, Solutions & Hints", "उत्तर-कुंजी, हल व संकेत")}
          </p>
          <p className="mt-1 text-[11px] text-[var(--fg-muted)]">
            {drafts.length > 0
              ? t(
                  `Ready to attach answers & solutions to your ${drafts.length} uploaded question(s) — NEVER mixed as questions.`,
                  `आपके ${drafts.length} प्रश्नों में उत्तर और हल जोड़ने के लिए तैयार — प्रश्न-पत्र में मिक्स नहीं होगा।`
                )
              : t(
                  "Upload separately here after Step 1 (or beforehand) — NEVER mixed as questions.",
                  "चरण 1 के बाद (या पहले) यहाँ अलग से अपलोड करें — प्रश्न-पत्र में कभी मिक्स नहीं होगा।"
                )}
          </p>

          {stagedSolBundle && (
            <div className="mt-2.5 w-full rounded-xl border border-emerald-200 bg-white/90 px-3 py-2 text-[11px] font-semibold text-emerald-800 dark:border-emerald-900 dark:bg-slate-900/70 dark:text-emerald-200">
              <p className="flex items-center justify-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                {t(
                  `Ready: ${Object.keys(stagedSolBundle.answers).length} Answer(s) · ${Object.keys(stagedSolBundle.solutions).length} Solution(s)`,
                  `तैयार: ${Object.keys(stagedSolBundle.answers).length} उत्तर · ${Object.keys(stagedSolBundle.solutions).length} हल`
                )}
              </p>
              {stagedSolBundle.fileNames.length > 0 && (
                <p className="mt-0.5 truncate text-[10px] font-normal text-[var(--fg-muted)]">
                  {stagedSolBundle.fileNames.join(", ")}
                </p>
              )}
              <div className="mt-1.5 flex justify-center gap-1.5">
                {drafts.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      applySolutionBundle(
                        stagedSolBundle.answers,
                        stagedSolBundle.solutions,
                        stagedSolBundle.engine
                      )
                    }
                    className="cursor-pointer rounded-md bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-emerald-700"
                  >
                    {t("Re-Apply to Questions", "प्रश्नों पर पुनः लागू करें")}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setStagedSolBundle(null)}
                  className="cursor-pointer rounded-md border border-slate-300 px-2 py-0.5 text-[10px] font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
                >
                  {t("Clear", "हटाएँ")}
                </button>
              </div>
            </div>
          )}

          <div className="mt-3.5 flex flex-wrap justify-center gap-2">
            <Button
              type="button"
              size="sm"
              loading={solBusy}
              onClick={() => topSolFileRef.current?.click()}
              className="bg-indigo-700 text-white hover:bg-indigo-800"
            >
              <FileUp className="h-4 w-4" />
              {t("Upload Answer Key / Solutions", "उत्तर-कुंजी / हल फ़ाइल चुनें")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setSolPanelOpen((v) => !v)}
            >
              {t("Paste Text", "टेक्स्ट पेस्ट करें")}
            </Button>
            <input
              ref={topSolFileRef}
              type="file"
              multiple
              accept={ACCEPT_ALL_FILES}
              className="hidden"
              onChange={(e) => {
                if (e.target.files) void handleUploadSolutionFiles(e.target.files);
                e.target.value = "";
              }}
            />
          </div>
        </div>
      </div>

      {/* Inline Paste Solution Panel when opened before questions are uploaded */}
      {solPanelOpen && drafts.length === 0 && (
        <div className="space-y-2.5 rounded-2xl border border-indigo-200 bg-indigo-50/40 p-4 dark:border-indigo-900/60 dark:bg-indigo-950/20">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold text-indigo-950 dark:text-indigo-100">
              {t("Paste Answer Key or Hints & Solutions", "उत्तर-कुंजी या हल व संकेत पेस्ट करें")}
            </p>
            <button
              type="button"
              onClick={() => setSolPanelOpen(false)}
              className="cursor-pointer rounded-lg p-1 text-indigo-700 hover:bg-indigo-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <Textarea
            rows={4}
            value={solText}
            onChange={(e) => setSolText(e.target.value)}
            placeholder={t(
              "Paste like:\n1. (B) Using F = ma, a = 5 m/s²\n2. (A, C) Both statements are correct\n3. 13",
              "यहाँ पेस्ट करें, जैसे:\n1. (B) F = ma से, a = 5 m/s²\n2. (A, C) दोनों कथन सही हैं\n3. 13"
            )}
            className="bg-[var(--surface)] font-mono text-xs"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => setSolPanelOpen(false)}>
              {t("Close", "बंद करें")}
            </Button>
            <Button
              type="button"
              size="sm"
              loading={solBusy}
              disabled={!solText.trim()}
              onClick={handleMatchSolutionText}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {t("Stage Key & Solutions", "उत्तर-कुंजी व हल तैयार रखें")}
            </Button>
          </div>
        </div>
      )}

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

      {/* Preview Queue */}
      {drafts.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-amber-500" />
              <p className="text-xs font-bold uppercase tracking-wider text-[var(--fg-muted)]">
                {t(`Extracted Questions (${drafts.length})`, `निकाले गए प्रश्न (${drafts.length})`)}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {(() => {
                const untypedCount = drafts.filter(
                  (d) => Boolean(d.sourceCropUrl || d.imageUrl) && d.ocrEngine !== "GEMINI_VISION_OCR"
                ).length;
                if (untypedCount === 0 && !transcribingAll) return null;
                return transcribingAll ? (
                  <div className="inline-flex items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      loading
                      disabled
                      className="bg-[#1E3A8A] text-white"
                    >
                      {typingProgress
                        ? t(
                            `Typing ${typingProgress.done}/${typingProgress.total}${typingProgress.retrying > 0 ? ` · Retry ${typingProgress.retrying}` : ""}…`,
                            `${typingProgress.done}/${typingProgress.total} टाइप हो रहा है…`
                          )
                        : t("Typing Whole Paper…", "पूरा पेपर टाइप हो रहा है…")}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        cancelTypingRef.current = true;
                      }}
                      className="border-red-300 text-red-700 hover:bg-red-50"
                    >
                      {t("Stop", "रोकें")}
                    </Button>
                  </div>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleTranscribeAll}
                    className="bg-[#1E3A8A] text-white hover:bg-[#172f70]"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    {t(
                      `Type All Equations (AI) · ${untypedCount}`,
                      `सभी समीकरण टाइप करें (${untypedCount})`
                    )}
                  </Button>
                );
              })()}
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setSolPanelOpen((v) => !v)}
                className="border-indigo-300 bg-indigo-50/70 text-indigo-800 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-200"
              >
                <BookOpenCheck className="h-3.5 w-3.5" />
                {t("Upload Answer Key / Solutions", "उत्तर-कुंजी / हल अपलोड करें")}
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={clearAllAnswers}>
                {t("Clear All Answers", "सभी उत्तर हटाएँ")}
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={handleAutoArrange}>
                <Wand2 className="h-3.5 w-3.5" /> {t("Auto-Arrange by Subject", "विषय अनुसार क्रमबद्ध करें")}
              </Button>
            </div>
          </div>

          {solPanelOpen && (
            <div className="space-y-3 rounded-2xl border border-indigo-200 bg-indigo-50/40 p-4 dark:border-indigo-900/60 dark:bg-indigo-950/20">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h4 className="flex items-center gap-1.5 text-xs font-bold text-indigo-950 dark:text-indigo-100">
                    <BookOpenCheck className="h-4 w-4 text-indigo-600 dark:text-indigo-300" />
                    {t(
                      "Auto-Match & Rearrange Answer Key / Solutions",
                      "उत्तर-कुंजी / हल स्वतः जोड़ें और व्यवस्थित करें"
                    )}
                  </h4>
                  <p className="mt-0.5 text-[11px] text-indigo-900/80 dark:text-indigo-200/80">
                    {t(
                      "Upload a Solution / Answer Key PDF, photo, Word, Excel, or TXT — OR paste text below. Every answer (Single / Multiple / Integer) and step-by-step solution will match its Q# automatically.",
                      "हल / उत्तर-कुंजी PDF, फ़ोटो, Word, Excel या TXT अपलोड करें — या नीचे पेस्ट करें। हर उत्तर व हल अपने प्रश्न से स्वतः जुड़ जाएगा।"
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSolPanelOpen(false)}
                  className="cursor-pointer rounded-lg p-1 text-indigo-700 hover:bg-indigo-100 dark:text-indigo-300"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={solFileRef}
                  type="file"
                  multiple
                  accept={ACCEPT_ALL_FILES}
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files) void handleUploadSolutionFiles(e.target.files);
                    e.target.value = "";
                  }}
                />
                <Button
                  type="button"
                  size="sm"
                  loading={solBusy}
                  onClick={() => solFileRef.current?.click()}
                  className="bg-indigo-700 text-white hover:bg-indigo-800"
                >
                  <FileUp className="h-3.5 w-3.5" />
                  {t("Upload Solution / Key File (PDF, Image, Word)", "हल / उत्तर-कुंजी फ़ाइल अपलोड करें")}
                </Button>
                <label className="flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-indigo-950 dark:text-indigo-200">
                  <input
                    type="checkbox"
                    checked={solAutoArrange}
                    onChange={(e) => setSolAutoArrange(e.target.checked)}
                    className="h-3.5 w-3.5 accent-indigo-700"
                  />
                  {t("Auto-arrange by Subject → Type → Difficulty", "विषय → प्रकार → कठिनाई क्रम में सजाएँ")}
                </label>
              </div>

              <Textarea
                rows={4}
                value={solText}
                onChange={(e) => setSolText(e.target.value)}
                placeholder={t(
                  "Or paste Answer Key / Solutions here, e.g.:\n1. (B) Using F = ma, a = 10/2 = 5 m/s²\n2. (A, C) Both statements hold\n3. 12",
                  "या यहाँ उत्तर-कुंजी / हल पेस्ट करें, जैसे:\n1. (B) F = ma से, a = 5 m/s²\n2. (A, C) दोनों कथन सही\n3. 12"
                )}
                className="bg-[var(--surface)] font-mono text-xs"
              />

              <div className="flex flex-wrap justify-end gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={solBusy}
                  onClick={() => {
                    setSolText("");
                    setSolPanelOpen(false);
                  }}
                >
                  {t("Close", "बंद करें")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  loading={solBusy}
                  disabled={!solText.trim()}
                  onClick={handleMatchSolutionText}
                >
                  <Wand2 className="h-3.5 w-3.5" />
                  {t("Match & Rearrange Now", "अभी मिलान व व्यवस्थित करें")}
                </Button>
              </div>
            </div>
          )}

          {aiConfigured === false && drafts.some((d) => d.sourceCropUrl || d.imageUrl) && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/75 px-3 py-2 text-[11px] font-medium text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/25 dark:text-amber-200">
              {t(
                "To auto-type LaTeX equations (fractions, vectors, matrices), separate diagrams, and arrange all 4 options from PDF crops, add GEMINI_API_KEY (free key from Google AI Studio) in Vercel → Settings → Environment Variables and redeploy.",
                "PDF से समीकरण (भिन्न, सदिश, मैट्रिक्स) स्वतः टाइप करने, चित्र अलग करने और सभी 4 विकल्प व्यवस्थित करने के लिए Vercel → Settings → Environment Variables में GEMINI_API_KEY जोड़ें और redeploy करें।"
              )}
            </div>
          )}

          {/* Compact Answer & Solution Status */}
          {(() => {
            const missingQs = drafts
              .map((d, i) => (isDraftAnswered(d) ? null : `Q${i + 1}`))
              .filter((x): x is string => Boolean(x));
            const solCount = drafts.filter((d) => d.solutionText && d.solutionText.trim()).length;
            const allMarked = missingQs.length === 0;
            return (
              <div
                className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${
                  allMarked
                    ? "border-emerald-200 bg-emerald-50/60 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/25 dark:text-emerald-300"
                    : "border-amber-200 bg-amber-50/60 text-amber-900 dark:border-amber-900 dark:bg-amber-950/25 dark:text-amber-200"
                }`}
              >
                <span>
                  {allMarked
                    ? t(
                        `All ${drafts.length}/${drafts.length} answers marked — ready to save!`,
                        `सभी ${drafts.length}/${drafts.length} उत्तर चिह्नित — सहेजने के लिए तैयार!`
                      )
                    : t(
                        `Answer key is optional for now (${drafts.length - missingQs.length}/${drafts.length} marked) — you can save now and mark or edit answers anytime later.`,
                        `उत्तर-कुंजी अभी वैकल्पिक है (${drafts.length - missingQs.length}/${drafts.length} पूर्ण) — आप अभी सहेज सकते हैं और उत्तर बाद में भी चिह्नित कर सकते हैं।`
                      )}
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {(() => {
                    const nums = Array.from(
                      new Set(
                        drafts
                          .map((d) => {
                            const m = /#Q(\d{1,3})$/i.exec((d.fileName || "").trim());
                            return m ? Number(m[1]) : 0;
                          })
                          .filter((n) => n >= 1 && n <= 200)
                      )
                    ).sort((a, b) => a - b);
                    if (nums.length >= 5) {
                      const numSet = new Set(nums);
                      const maxN = nums[nums.length - 1];
                      const missing: number[] = [];
                      for (let k = nums[0]; k <= maxN; k++) {
                        if (!numSet.has(k)) missing.push(k);
                      }
                      if (missing.length > 0 && missing.length <= 12) {
                        return (
                          <span className="rounded-md bg-red-100 px-2 py-0.5 text-[11px] font-bold text-red-700 dark:bg-red-950 dark:text-red-300">
                            {t(
                              `Missing: Q${missing.join(", Q")}`,
                              `छूटा प्रश्न: Q${missing.join(", Q")}`
                            )}
                          </span>
                        );
                      }
                    }
                    return null;
                  })()}
                  <span className="rounded-md bg-indigo-100 px-2 py-0.5 text-[11px] font-bold text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200">
                    {t(`Solutions: ${solCount}/${drafts.length}`, `हल: ${solCount}/${drafts.length}`)}
                  </span>
                </div>
              </div>
            );
          })()}

          {/* Type Breakdown + Quick Bulk Range Type Bar */}
          {(() => {
            const cntSingle = drafts.filter((d) => d.type === "SINGLE_CHOICE" || d.type === "ASSERTION_REASON" || d.type === "MATCH_FOLLOWING" || d.type === "PARAGRAPH").length;
            const cntMulti = drafts.filter((d) => d.type === "MULTIPLE_CHOICE").length;
            const cntInt = drafts.filter((d) => d.type === "INTEGER").length;
            const cntNum = drafts.filter((d) => d.type === "NUMERICAL").length;
            return (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/40 px-3 py-2 text-[11px]">
                <div className="flex flex-wrap items-center gap-1.5 font-semibold">
                  <span className="rounded-md bg-blue-100 px-2 py-0.5 text-[#1E3A8A] dark:bg-blue-950 dark:text-blue-300">
                    {t("Single", "एकल")}: {cntSingle}
                  </span>
                  <span className="rounded-md bg-red-100 px-2 py-0.5 text-red-700 dark:bg-red-950 dark:text-red-300">
                    {t("Multiple", "बहुविकल्पी+")}: {cntMulti}
                  </span>
                  <span className="rounded-md bg-amber-100 px-2 py-0.5 text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                    {t("Integer", "पूर्णांक")}: {cntInt}
                  </span>
                  {cntNum > 0 && (
                    <span className="rounded-md bg-teal-100 px-2 py-0.5 text-teal-800 dark:bg-teal-950 dark:text-teal-300">
                      {t("Numerical", "संख्यात्मक")}: {cntNum}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold text-[var(--fg-muted)]">
                    {t("Set Q", "सेट Q")}
                  </span>
                  <Input
                    type="number"
                    min={1}
                    max={drafts.length}
                    value={rangeFrom}
                    onChange={(e) => setRangeFrom(e.target.value)}
                    className="h-7 w-12 text-center font-mono text-xs"
                  />
                  <span className="text-[var(--fg-muted)]">–</span>
                  <Input
                    type="number"
                    min={1}
                    max={drafts.length}
                    value={rangeTo || String(drafts.length)}
                    onChange={(e) => setRangeTo(e.target.value)}
                    className="h-7 w-12 text-center font-mono text-xs"
                  />
                  <Select
                    value={rangeType}
                    onChange={(e) =>
                      setRangeType(
                        e.target.value as "SINGLE_CHOICE" | "MULTIPLE_CHOICE" | "INTEGER" | "NUMERICAL"
                      )
                    }
                    className="h-7 w-28 text-[11px]"
                  >
                    <option value="SINGLE_CHOICE">Single</option>
                    <option value="MULTIPLE_CHOICE">Multiple</option>
                    <option value="INTEGER">Integer</option>
                    <option value="NUMERICAL">Numerical</option>
                  </Select>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={applyRangeTypeToDrafts}
                    className="h-7 px-2.5 text-[11px]"
                  >
                    {t("Apply", "लागू करें")}
                  </Button>
                </div>
              </div>
            );
          })()}

          {/* 1-click Math Symbol & LaTeX Toolbar */}
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/50 p-2">
            <div className="mb-1 flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
                {t("Math / LaTeX Toolbar", "गणित / LaTeX टूलबार")}
              </span>
              <span className="text-[10px] text-[var(--fg-muted)]">
                {activeField
                  ? `→ Q${activeField.idx + 1} ${
                      activeField.kind === "prompt"
                        ? "prompt"
                        : activeField.kind === "solution"
                        ? "solution"
                        : `opt ${activeField.label}`
                    }`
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
              const selectedLabels = d.options.filter((o) => o.isCorrect).map((o) => o.label);
              const hasAnswer = isDraftAnswered(d);
              return (
                <div
                  key={`${d.fileName || "q"}-${idx}`}
                  className={`rounded-2xl border p-4 shadow-2xs transition-colors ${
                    hasAnswer
                      ? "border-[var(--border)] bg-[var(--surface)]"
                      : "border-amber-300 bg-amber-50/20 dark:border-amber-800/80 dark:bg-amber-950/10"
                  }`}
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
                      <Badge variant={hasAnswer ? "emerald" : "amber"}>
                        {hasAnswer
                          ? isNumeric
                            ? `${t("Ans", "उत्तर")}: ${d.numericalAnswer}`
                            : `${t("Ans", "उत्तर")}: ${selectedLabels.join(", ")}`
                          : t("Answer Optional", "उत्तर वैकल्पिक")}
                      </Badge>
                      <Badge variant="neutral">{engineBadge(d.ocrEngine)}</Badge>
                      {d.hasDiagram && (
                        <Badge variant="cobalt">
                          {t("Shape / Diagram Kept", "आकृति सुरक्षित")}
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

                  <div className="space-y-3">
                    {transcribingIds[idx] && (
                      <div className="flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50/70 px-3 py-2 text-xs font-semibold text-[#1E3A8A] dark:border-blue-900 dark:bg-blue-950/30 dark:text-blue-200">
                        <Sparkles className="h-4 w-4 animate-pulse" />
                        {t(
                          "AI is typing exact question, equations, diagram & arranged options…",
                          "AI सटीक प्रश्न, समीकरण, चित्र और व्यवस्थित विकल्प टाइप कर रहा है…"
                        )}
                      </div>
                    )}

                    {/* AI-TYPED CARD: Clean Textbook View (no cropped screenshot clutter!) */}
                    {d.ocrEngine === "GEMINI_VISION_OCR" && !expandedEditors[idx] ? (
                      <>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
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
                              className="h-7 w-32 text-[11px]"
                            >
                              {subjects.map((s) => (
                                <option key={s.id} value={s.id}>{s.name}</option>
                              ))}
                            </Select>
                            <div className="inline-flex flex-wrap items-center gap-0.5 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]/60 p-0.5 text-[10px] font-semibold">
                              {(
                                [
                                  { id: "SINGLE_CHOICE", label: t("Single", "एकल"), active: "bg-[#1E3A8A] text-white" },
                                  { id: "MULTIPLE_CHOICE", label: t("Multiple", "एक से अधिक"), active: "bg-red-600 text-white" },
                                  { id: "INTEGER", label: t("Integer", "पूर्णांक"), active: "bg-amber-600 text-white" },
                                  { id: "NUMERICAL", label: t("Numerical", "संख्यात्मक"), active: "bg-teal-600 text-white" },
                                ] as const
                              ).map((pill) => {
                                const isActive = d.type === pill.id;
                                return (
                                  <button
                                    key={pill.id}
                                    type="button"
                                    onClick={() =>
                                      setDrafts((prev) =>
                                        prev.map((item, i) => (i === idx ? changeDraftType(item, pill.id) : item))
                                      )
                                    }
                                    className={`cursor-pointer rounded px-2 py-0.5 transition-colors ${
                                      isActive
                                        ? pill.active
                                        : "text-[var(--fg-muted)] hover:bg-[var(--surface)] hover:text-[var(--fg)]"
                                    }`}
                                  >
                                    {pill.label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setExpandedEditors((p) => ({ ...p, [idx]: true }))}
                              className="cursor-pointer rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[10px] font-semibold text-[var(--fg)] hover:bg-[var(--surface-muted)]"
                            >
                              {t("Edit Text", "संपादित करें")}
                            </button>
                            {d.sourceCropUrl && (
                              <button
                                type="button"
                                onClick={() => setShowRefCropIds((p) => ({ ...p, [idx]: !p[idx] }))}
                                className="cursor-pointer rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[10px] font-semibold text-[var(--fg-muted)] hover:bg-[var(--surface-muted)]"
                              >
                                {showRefCropIds[idx]
                                  ? t("Hide Ref", "संदर्भ छुपाएँ")
                                  : t("Compare PDF", "PDF से मिलान")}
                              </button>
                            )}
                            {d.sourceCropUrl && !d.imageUrl && (
                              <button
                                type="button"
                                onClick={() => openCropModal(idx)}
                                className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-1 text-[10px] font-semibold text-[#1E3A8A] hover:bg-blue-100"
                              >
                                <Crop className="h-3 w-3" /> {t("+ Crop Diagram", "+ चित्र क्रॉप")}
                              </button>
                            )}
                            {d.sourceCropUrl && (
                              <button
                                type="button"
                                disabled={Boolean(transcribingIds[idx]) || transcribingAll}
                                onClick={() => handleTranscribeSingle(idx)}
                                className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-[#1E3A8A] px-2 py-1 text-[10px] font-semibold text-white hover:bg-[#172f70] disabled:opacity-50"
                              >
                                <Sparkles className="h-3 w-3" /> {t("Re-Type", "पुनः टाइप")}
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Optional temporary peek at original PDF crop (NOT saved unless teacher chooses) */}
                        {showRefCropIds[idx] && d.sourceCropUrl && (
                          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-2 dark:border-slate-700 dark:bg-slate-900">
                            <span className="mb-1 block text-[10px] font-semibold uppercase text-slate-500">
                              {t("Reference Only (Not Attached)", "केवल मिलान हेतु (संलग्न नहीं)")}
                            </span>
                            <QuestionAttachment url={d.sourceCropUrl} alt={`PDF ref Q${idx + 1}`} compact />
                          </div>
                        )}

                        {/* Rendered Typed Question + Equations */}
                        <div className="rounded-xl border border-[var(--border)] bg-white p-3.5 text-sm leading-relaxed text-[var(--fg)] shadow-2xs dark:bg-slate-900/70">
                          <MathText text={d.prompt} />
                        </div>

                        {/* Attached Diagram Only (when question actually contains a figure/graph/circuit) */}
                        {d.hasDiagram && d.imageUrl && (
                          <div className="rounded-xl border border-blue-200/70 bg-white p-2.5 dark:border-blue-900/50 dark:bg-slate-900">
                            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                              <span className="block text-[10px] font-bold uppercase tracking-wider text-[#1E3A8A] dark:text-blue-300">
                                {t("Diagram / Figure", "आकृति / चित्र")}
                              </span>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={Boolean(cleaningDiagramIds[idx])}
                                  onClick={() => void handleCleanDiagram(idx)}
                                  className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
                                  title={t("Remove background watermark & stray top/bottom text", "वॉटरमार्क बैकग्राउंड और ऊपर/नीचे का टेक्स्ट हटाएँ")}
                                >
                                  <Wand2 className="h-3 w-3" />{" "}
                                  {cleaningDiagramIds[idx]
                                    ? t("Cleaning…", "साफ़ हो रहा है…")
                                    : t("Clean BG", "बैकग्राउंड हटाएँ")}
                                </button>
                                {d.sourceCropUrl && (
                                  <button
                                    type="button"
                                    onClick={() => openCropModal(idx)}
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-[#1E3A8A] hover:bg-blue-100"
                                  >
                                    <Crop className="h-3 w-3" /> {t("Adjust Crop", "क्रॉप सुधारें")}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateDraft(idx, {
                                      hasDiagram: false,
                                      imageUrl: undefined,
                                      diagramOnlyUrl: undefined,
                                      diagramBox: null,
                                    })
                                  }
                                  className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2 py-0.5 text-[10px] font-semibold text-red-700 hover:bg-red-100"
                                >
                                  <Trash2 className="h-3 w-3" /> {t("Remove", "हटाएँ")}
                                </button>
                              </div>
                            </div>
                            <QuestionAttachment url={d.imageUrl} alt={`Diagram Q${idx + 1}`} />
                          </div>
                        )}

                        {/* Arranged Options (KaTeX) OR Numeric Answer Input */}
                        {isNumeric ? (
                          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200/90 bg-amber-50/45 p-3 dark:border-amber-900/60 dark:bg-amber-950/20">
                            <div>
                              <span className="block text-[10px] font-bold uppercase tracking-wider text-amber-900 dark:text-amber-300">
                                {d.type === "INTEGER"
                                  ? t("Integer Value Answer (No Options · Optional)", "पूर्णांक मान उत्तर (वैकल्पिक)")
                                  : t("Numerical Value Answer (No Options · Optional)", "संख्यात्मक मान उत्तर (वैकल्पिक)")}
                              </span>
                            </div>
                            <Input
                              type="number"
                              step={d.type === "INTEGER" ? "1" : "any"}
                              value={d.numericalAnswer ?? ""}
                              onChange={(e) =>
                                updateDraft(idx, {
                                  numericalAnswer: e.target.value === "" ? null : Number(e.target.value),
                                })
                              }
                              className="h-9 w-36 bg-[var(--surface)] font-mono text-sm font-bold"
                              placeholder={d.type === "INTEGER" ? t("e.g. 5", "उदा. 5") : t("e.g. 12.5", "उदा. 12.5")}
                            />
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                            {d.options.map((o) => (
                              <button
                                key={o.label}
                                type="button"
                                onClick={() => setCorrectOpt(idx, o.label)}
                                className={`flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2 text-left text-xs transition-colors ${
                                  o.isCorrect
                                    ? "border-emerald-600 bg-emerald-50 font-semibold text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200"
                                    : "border-[var(--border)] bg-white text-[var(--fg)] hover:border-[#1E3A8A] dark:bg-slate-900/60"
                                }`}
                                title={t("Tap to mark answer (optional)", "सही उत्तर चुनें (वैकल्पिक)")}
                              >
                                <span
                                  className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md font-mono text-xs font-bold ${
                                    o.isCorrect
                                      ? "bg-emerald-600 text-white"
                                      : "bg-[var(--surface-muted)] text-[#1E3A8A] dark:text-blue-300"
                                  }`}
                                >
                                  {o.label}
                                </span>
                                <span className="min-w-0 flex-1 overflow-x-auto">
                                  <MathText text={o.text} />
                                </span>
                              </button>
                            ))}
                          </div>
                        )}

                        {/* Show matched Solution / Explanation directly in textbook view */}
                        {d.solutionText && d.solutionText.trim() && (
                          <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/40 px-3 py-2 text-xs leading-relaxed text-indigo-950 dark:border-indigo-900/50 dark:bg-indigo-950/20 dark:text-indigo-100">
                            <div className="mb-1 flex items-center justify-between gap-2">
                              <span className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-indigo-800 dark:text-indigo-300">
                                <BookOpenCheck className="h-3.5 w-3.5" />
                                {t("Solution / Explanation", "हल / व्याख्या")}
                              </span>
                              <button
                                type="button"
                                onClick={() => setExpandedEditors((p) => ({ ...p, [idx]: true }))}
                                className="cursor-pointer text-[10px] font-semibold text-indigo-700 hover:underline dark:text-indigo-300"
                              >
                                {t("Edit", "संपादित करें")}
                              </button>
                            </div>
                            <MathText text={d.solutionText} />
                          </div>
                        )}
                      </>
                    ) : (
                      /* FULL EDITOR MODE (Untyped fallback OR user tapped Edit Text) */
                      <>
                    {d.ocrEngine === "GEMINI_VISION_OCR" && (
                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setExpandedEditors((p) => ({ ...p, [idx]: false }))}
                          className="cursor-pointer rounded-md bg-emerald-700 px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-emerald-800"
                        >
                          {t("Done Editing", "हो गया")}
                        </button>
                      </div>
                    )}
                    {(d.imageUrl || d.sourceCropUrl) && (
                      <div className="space-y-2 rounded-xl border border-[var(--border)] bg-white p-2 dark:bg-slate-900">
                        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                            {d.ocrEngine === "GEMINI_VISION_OCR"
                              ? d.imageUrl
                                ? d.imageUrl === d.diagramOnlyUrl
                                  ? t("Attached Diagram Only", "केवल चित्र संलग्न")
                                  : t("Original PDF Crop (Reference)", "मूल PDF क्रॉप (संदर्भ)")
                                : t("Typed LaTeX Only (No Diagram)", "केवल टाइप किया गया समीकरण (कोई चित्र नहीं)")
                              : t("Printed PDF Crop", "मुद्रित PDF क्रॉप")}
                          </span>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {d.sourceCropUrl && d.ocrEngine === "GEMINI_VISION_OCR" && (
                              <>
                                {d.diagramOnlyUrl && d.imageUrl !== d.diagramOnlyUrl && (
                                  <button
                                    type="button"
                                    onClick={() => updateDraft(idx, { imageUrl: d.diagramOnlyUrl })}
                                    className="cursor-pointer rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-[#1E3A8A] hover:bg-blue-100"
                                  >
                                    {t("Diagram Only", "केवल चित्र")}
                                  </button>
                                )}
                                {d.imageUrl && (
                                  <button
                                    type="button"
                                    onClick={() => updateDraft(idx, { imageUrl: undefined })}
                                    className="cursor-pointer rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-100"
                                  >
                                    {t("Remove Image", "छवि हटाएँ")}
                                  </button>
                                )}
                              </>
                            )}
                            {(d.sourceCropUrl || d.imageUrl) && (
                              <button
                                type="button"
                                disabled={Boolean(transcribingIds[idx]) || transcribingAll}
                                onClick={() => handleTranscribeSingle(idx)}
                                className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-[#1E3A8A] px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-[#172f70] disabled:opacity-50"
                              >
                                <Sparkles className="h-3 w-3" />
                                {transcribingIds[idx]
                                  ? t("Typing…", "टाइप हो रहा है…")
                                  : d.ocrEngine === "GEMINI_VISION_OCR"
                                  ? t("Re-Type (AI)", "पुनः टाइप (AI)")
                                  : t("Type Equations (AI)", "समीकरण टाइप करें (AI)")}
                              </button>
                            )}
                          </div>
                        </div>
                        {d.imageUrl && (
                          <QuestionAttachment url={d.imageUrl} alt={`Question ${idx + 1}`} />
                        )}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2">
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
                        className="h-8 w-36 text-[11px]"
                      >
                        {subjects.map((s) => (
                          <option key={s.id} value={s.id}>{s.name}</option>
                        ))}
                      </Select>
                      <div className="inline-flex flex-wrap items-center gap-0.5 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]/60 p-0.5 text-[11px] font-semibold">
                        {(
                          [
                            { id: "SINGLE_CHOICE", label: t("Single", "एकल"), active: "bg-[#1E3A8A] text-white" },
                            { id: "MULTIPLE_CHOICE", label: t("Multiple", "एक से अधिक"), active: "bg-red-600 text-white" },
                            { id: "INTEGER", label: t("Integer", "पूर्णांक"), active: "bg-amber-600 text-white" },
                            { id: "NUMERICAL", label: t("Numerical", "संख्यात्मक"), active: "bg-teal-600 text-white" },
                          ] as const
                        ).map((pill) => {
                          const isActive = d.type === pill.id;
                          return (
                            <button
                              key={pill.id}
                              type="button"
                              onClick={() =>
                                setDrafts((prev) =>
                                  prev.map((item, i) => (i === idx ? changeDraftType(item, pill.id) : item))
                                )
                              }
                              className={`cursor-pointer rounded-md px-2 py-1 transition-colors ${
                                isActive
                                  ? pill.active
                                  : "text-[var(--fg-muted)] hover:bg-[var(--surface)] hover:text-[var(--fg)]"
                              }`}
                            >
                              {pill.label}
                            </button>
                          );
                        })}
                      </div>
                      <Select
                        value={d.difficulty}
                        onChange={(e) => updateDraft(idx, { difficulty: e.target.value })}
                        className="h-8 w-24 text-[11px]"
                      >
                        <option value="EASY">Easy</option>
                        <option value="MEDIUM">Medium</option>
                        <option value="HARD">Hard</option>
                      </Select>
                    </div>

                    {/* QUESTION SECTION */}
                    <div className="space-y-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/20 p-2.5">
                      <span className="block text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
                        {t("Question", "प्रश्न")}
                      </span>
                      <Textarea
                        rows={3}
                        value={d.prompt}
                        onFocus={() => setActiveField({ idx, kind: "prompt" })}
                        onChange={(e) => updateDraft(idx, { prompt: e.target.value })}
                        placeholder={t("Question text (extracted cleanly — edit anytime)…", "प्रश्न पाठ (स्वतः अलग किया गया — कभी भी संपादित करें)…")}
                        className="bg-[var(--surface)] text-xs"
                      />
                      {showPromptPreview && (
                        <div className="rounded-lg border border-blue-100 bg-blue-50/40 px-2.5 py-2 text-xs leading-relaxed text-[var(--fg)] dark:border-blue-900/50 dark:bg-blue-950/20">
                          <span className="mr-1.5 text-[10px] font-bold uppercase text-blue-700 dark:text-blue-300">
                            {t("Equation Preview:", "समीकरण पूर्वावलोकन:")}
                          </span>
                          <MathText text={d.prompt} />
                        </div>
                      )}
                    </div>

                    {/* SEPARATE OPTIONS OR NUMERIC ANSWER VALUE INPUT */}
                    {isNumeric ? (
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200/90 bg-amber-50/45 p-3 dark:border-amber-900/60 dark:bg-amber-950/20">
                        <div>
                          <span className="block text-[10px] font-bold uppercase tracking-wider text-amber-900 dark:text-amber-300">
                            {d.type === "INTEGER"
                              ? t("Integer Value Answer (No Options · Optional)", "पूर्णांक मान उत्तर (कोई विकल्प नहीं · वैकल्पिक)")
                              : t("Numerical Value Answer (No Options · Optional)", "संख्यात्मक मान उत्तर (कोई विकल्प नहीं · वैकल्पिक)")}
                          </span>
                          <span className="text-[11px] text-amber-800/80 dark:text-amber-200/80">
                            {d.type === "INTEGER"
                              ? t("Optional for now — enter the whole number or mark later.", "अभी वैकल्पिक — पूर्णांक अभी लिखें या बाद में।")
                              : t("Optional for now — enter the numerical value or mark later.", "अभी वैकल्पिक — संख्यात्मक मान अभी लिखें या बाद में।")}
                          </span>
                        </div>
                        <Input
                          type="number"
                          step={d.type === "INTEGER" ? "1" : "any"}
                          value={d.numericalAnswer ?? ""}
                          onChange={(e) =>
                            updateDraft(idx, {
                              numericalAnswer: e.target.value === "" ? null : Number(e.target.value),
                            })
                          }
                          className="h-9 w-36 bg-[var(--surface)] font-mono text-sm font-bold"
                          placeholder={d.type === "INTEGER" ? t("e.g. 5", "उदा. 5") : t("e.g. 12.5", "उदा. 12.5")}
                        />
                      </div>
                    ) : (
                      <div className="space-y-2 rounded-xl border border-blue-200/70 bg-blue-50/25 p-2.5 dark:border-blue-900/40 dark:bg-blue-950/15">
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-[#1E3A8A] dark:text-blue-300">
                            {t("Options (Answer Key Optional)", "विकल्प (उत्तर-कुंजी वैकल्पिक)")}
                          </span>
                          <span className="text-[10px] text-[var(--fg-muted)]">
                            {d.type === "MULTIPLE_CHOICE"
                              ? t("Tap all correct letters (or mark later)", "सही विकल्प चुनें (या बाद में चिह्नित करें)")
                              : t("Tap the correct letter (or mark later)", "सही विकल्प चुनें (या बाद में चिह्नित करें)")}
                          </span>
                        </div>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          {d.options.map((o) => (
                            <div key={o.label} className="space-y-1">
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setCorrectOpt(idx, o.label)}
                                  className={`h-7 w-7 shrink-0 cursor-pointer rounded-lg border font-mono text-xs font-bold transition-colors ${
                                    o.isCorrect
                                      ? "border-emerald-600 bg-emerald-600 text-white"
                                      : "border-[var(--border)] bg-[var(--surface)] text-[var(--fg-muted)] hover:border-[#1E3A8A] hover:text-[var(--fg)]"
                                  }`}
                                  title="Mark as correct option"
                                >
                                  {o.label}
                                </button>
                                <Input
                                  value={o.text}
                                  onFocus={() => setActiveField({ idx, kind: "option", label: o.label })}
                                  onChange={(e) => updateOptionText(idx, o.label, e.target.value)}
                                  className="h-7 bg-[var(--surface)] text-[11px]"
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

                    {/* Solution / Explanation (auto-expanded when attached, editable with Math toolbar) */}
                    {expandedSolutions[idx] || (d.solutionText && d.solutionText.trim()) ? (
                      <div className="space-y-1.5 rounded-xl border border-indigo-200/80 bg-indigo-50/30 p-2.5 dark:border-indigo-900/50 dark:bg-indigo-950/15">
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-indigo-800 dark:text-indigo-300">
                            <BookOpenCheck className="h-3.5 w-3.5" />
                            {t("Solution / Explanation", "हल / व्याख्या")}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              updateDraft(idx, { solutionText: "" });
                              setExpandedSolutions((prev) => ({ ...prev, [idx]: false }));
                            }}
                            className="cursor-pointer text-[10px] font-semibold text-slate-500 hover:text-red-600"
                          >
                            {t("Clear", "हटाएँ")}
                          </button>
                        </div>
                        <Textarea
                          rows={2}
                          value={d.solutionText || ""}
                          onFocus={() => setActiveField({ idx, kind: "solution" })}
                          onChange={(e) => updateDraft(idx, { solutionText: e.target.value })}
                          placeholder={t(
                            "Enter step-by-step solution (supports LaTeX like $F = ma$, $\\frac{a}{b}$)…",
                            "चरण-दर-चरण हल लिखें (LaTeX समर्थित जैसे $F = ma$)…"
                          )}
                          className="bg-[var(--surface)] text-xs"
                        />
                        {d.solutionText &&
                          (d.solutionText.includes("$") || d.solutionText.includes("\\(")) && (
                            <div className="rounded-lg border border-indigo-100 bg-white/80 px-2.5 py-1.5 text-xs dark:border-indigo-900/40 dark:bg-slate-900/60">
                              <MathText text={d.solutionText} />
                            </div>
                          )}
                      </div>
                    ) : (
                      <div>
                        <button
                          type="button"
                          onClick={() => setExpandedSolutions((prev) => ({ ...prev, [idx]: true }))}
                          className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold text-indigo-700 hover:underline dark:text-indigo-300"
                        >
                          <BookOpenCheck className="h-3.5 w-3.5" />
                          {t("+ Add Solution / Explanation", "+ हल / व्याख्या जोड़ें")}
                        </button>
                      </div>
                    )}
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {(() => {
            const missingCount = drafts.filter((d) => !isDraftAnswered(d)).length;
            return (
              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border)] pt-3">
                {missingCount > 0 && (
                  <span className="mr-auto text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                    {t(
                      `${missingCount} question(s) without an answer yet — optional for now, you can save and mark later.`,
                      `${missingCount} प्रश्नों का उत्तर अभी खाली है — अभी सहेजें और बाद में चिह्नित करें।`
                    )}
                  </span>
                )}
                {onCancel && (
                  <Button type="button" variant="outline" disabled={saving} onClick={onCancel}>
                    {t("Cancel", "रद्द करें")}
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  disabled={saving || drafts.length === 0}
                  onClick={() => setReviewOpen(true)}
                >
                  <Eye className="h-4 w-4" />
                  {t(`Review (${drafts.length})`, `समीक्षा (${drafts.length})`)}
                </Button>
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
            );
          })()}
        </div>
      )}
      </>
      )}

      {/* Manual 4-Edge Diagram Crop Modal (iPad-friendly sliders over original PDF question crop) */}
      {cropModal && drafts[cropModal.idx] && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs"
          onClick={() => !cropModal.saving && setCropModal(null)}
        >
          <div
            className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3.5">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-bold text-[var(--fg)]">
                  <Crop className="h-4 w-4 text-[#1E3A8A]" />
                  {t(
                    `Adjust Diagram Crop · Q${cropModal.idx + 1}`,
                    `चित्र क्रॉप सुधारें · प्रश्न ${cropModal.idx + 1}`
                  )}
                </h3>
                <p className="text-[11px] text-[var(--fg-muted)]">
                  {t(
                    "Slide Top / Bottom / Left / Right so only the exact figure or diagram stays inside the blue box.",
                    "ऊपर / नीचे / बाएँ / दाएँ स्लाइडर से केवल आवश्यक आकृति को नीले बॉक्स में रखें।"
                  )}
                </p>
              </div>
              <button
                type="button"
                disabled={cropModal.saving}
                onClick={() => setCropModal(null)}
                className="cursor-pointer rounded-lg p-1.5 text-[var(--fg-muted)] hover:bg-[var(--surface-muted)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="overflow-y-auto p-5 space-y-4">
              {/* Live image preview with shaded excluded area */}
              <div className="relative mx-auto w-fit max-w-full overflow-hidden rounded-xl border border-slate-300 bg-white">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={(drafts[cropModal.idx].sourceCropUrl || drafts[cropModal.idx].imageUrl || "").split("?")[0]}
                  alt={`Crop source Q${cropModal.idx + 1}`}
                  className="block max-h-[45vh] w-auto select-none"
                  draggable={false}
                />
                {/* Shaded masks outside the crop box */}
                <div
                  className="pointer-events-none absolute inset-x-0 top-0 bg-slate-900/55"
                  style={{ height: `${cropModal.box[0] / 10}%` }}
                />
                <div
                  className="pointer-events-none absolute inset-x-0 bottom-0 bg-slate-900/55"
                  style={{ height: `${(1000 - cropModal.box[2]) / 10}%` }}
                />
                <div
                  className="pointer-events-none absolute left-0 bg-slate-900/55"
                  style={{
                    top: `${cropModal.box[0] / 10}%`,
                    height: `${(cropModal.box[2] - cropModal.box[0]) / 10}%`,
                    width: `${cropModal.box[1] / 10}%`,
                  }}
                />
                <div
                  className="pointer-events-none absolute right-0 bg-slate-900/55"
                  style={{
                    top: `${cropModal.box[0] / 10}%`,
                    height: `${(cropModal.box[2] - cropModal.box[0]) / 10}%`,
                    width: `${(1000 - cropModal.box[3]) / 10}%`,
                  }}
                />
                {/* Highlighted blue selection frame */}
                <div
                  className="pointer-events-none absolute border-2 border-[#1E3A8A] shadow-[0_0_0_1px_white]"
                  style={{
                    top: `${cropModal.box[0] / 10}%`,
                    left: `${cropModal.box[1] / 10}%`,
                    height: `${(cropModal.box[2] - cropModal.box[0]) / 10}%`,
                    width: `${(cropModal.box[3] - cropModal.box[1]) / 10}%`,
                  }}
                />
              </div>

              {/* 4 iPad-friendly range sliders */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block text-[11px] font-semibold text-[var(--fg)]">
                  <span className="mb-1 flex justify-between">
                    <span>{t("Top Edge", "ऊपरी किनारा")}</span>
                    <span className="font-mono text-[var(--fg-muted)]">{Math.round(cropModal.box[0] / 10)}%</span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(0, cropModal.box[2] - 40)}
                    value={cropModal.box[0]}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setCropModal((p) => (p ? { ...p, box: [val, p.box[1], p.box[2], p.box[3]] } : null));
                    }}
                    className="w-full accent-[#1E3A8A]"
                  />
                </label>

                <label className="block text-[11px] font-semibold text-[var(--fg)]">
                  <span className="mb-1 flex justify-between">
                    <span>{t("Bottom Edge", "निचला किनारा")}</span>
                    <span className="font-mono text-[var(--fg-muted)]">{Math.round(cropModal.box[2] / 10)}%</span>
                  </span>
                  <input
                    type="range"
                    min={Math.min(1000, cropModal.box[0] + 40)}
                    max={1000}
                    value={cropModal.box[2]}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setCropModal((p) => (p ? { ...p, box: [p.box[0], p.box[1], val, p.box[3]] } : null));
                    }}
                    className="w-full accent-[#1E3A8A]"
                  />
                </label>

                <label className="block text-[11px] font-semibold text-[var(--fg)]">
                  <span className="mb-1 flex justify-between">
                    <span>{t("Left Edge", "बायाँ किनारा")}</span>
                    <span className="font-mono text-[var(--fg-muted)]">{Math.round(cropModal.box[1] / 10)}%</span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(0, cropModal.box[3] - 40)}
                    value={cropModal.box[1]}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setCropModal((p) => (p ? { ...p, box: [p.box[0], val, p.box[2], p.box[3]] } : null));
                    }}
                    className="w-full accent-[#1E3A8A]"
                  />
                </label>

                <label className="block text-[11px] font-semibold text-[var(--fg)]">
                  <span className="mb-1 flex justify-between">
                    <span>{t("Right Edge", "दायाँ किनारा")}</span>
                    <span className="font-mono text-[var(--fg-muted)]">{Math.round(cropModal.box[3] / 10)}%</span>
                  </span>
                  <input
                    type="range"
                    min={Math.min(1000, cropModal.box[1] + 40)}
                    max={1000}
                    value={cropModal.box[3]}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setCropModal((p) => (p ? { ...p, box: [p.box[0], p.box[1], p.box[2], val] } : null));
                    }}
                    className="w-full accent-[#1E3A8A]"
                  />
                </label>
              </div>

              <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-emerald-200/80 bg-emerald-50/50 px-3 py-2 text-xs font-semibold text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/20 dark:text-emerald-200">
                <input
                  type="checkbox"
                  checked={cropModal.cleanBg}
                  onChange={(e) =>
                    setCropModal((p) => (p ? { ...p, cleanBg: e.target.checked } : null))
                  }
                  className="h-4 w-4 accent-emerald-600"
                />
                {t(
                  "Remove background watermark / tinted logo automatically (pure white background)",
                  "वॉटरमार्क बैकग्राउंड / रंगीन लोगो स्वतः हटाएँ (साफ़ सफ़ेद बैकग्राउंड)"
                )}
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] bg-[var(--surface-muted)]/40 px-5 py-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={cropModal.saving}
                onClick={() => {
                  updateDraft(cropModal.idx, {
                    hasDiagram: false,
                    imageUrl: undefined,
                    diagramOnlyUrl: undefined,
                    diagramBox: null,
                  });
                  setCropModal(null);
                }}
              >
                <Trash2 className="h-3.5 w-3.5 text-red-600" />
                {t("Remove Diagram Completely", "चित्र पूरी तरह हटाएँ")}
              </Button>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={cropModal.saving}
                  onClick={() => setCropModal(null)}
                >
                  {t("Cancel", "रद्द करें")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  loading={cropModal.saving}
                  onClick={applyManualCrop}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {t("Apply Crop", "क्रॉप लागू करें")}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      <PreSubmitReviewModal
        open={reviewOpen}
        onClose={() => setReviewOpen(false)}
        title={t("Review Uploaded Questions", "अपलोड किए गए प्रश्नों की समीक्षा")}
        subtitle={t(
          "Check LaTeX equations, diagrams, options & question types before saving.",
          "सहेजने से पहले समीकरण, चित्र, विकल्प व प्रश्न प्रकार जाँच लें।"
        )}
        metaChips={[examTrack.replace("_", " "), resolvedDefaultMedium]}
        questions={drafts.map((d, idx) => ({
          key: String(idx),
          subjectName: d.subjectName,
          type: d.type,
          difficulty: d.difficulty,
          prompt: d.prompt,
          imageUrl: d.imageUrl,
          numericalAnswer: d.numericalAnswer,
          options: d.options,
          solutionText: d.solutionText,
        }))}
        confirmLabel={
          saveLabel ||
          t(`Confirm & Save ${drafts.length} Question(s)`, `${drafts.length} प्रश्न सहेजें`)
        }
        confirmLoading={saving}
        onRemoveQuestion={(k) => setDrafts((prev) => prev.filter((_, i) => i !== Number(k)))}
        onConfirm={async () => {
          setReviewOpen(false);
          await handleSaveAll();
        }}
        isHindi={resolvedDefaultMedium === "HINDI"}
      />
    </div>
  );
}
