"use client";

import React, { useMemo, useState } from "react";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  EyeOff,
  FileText,
  LayoutGrid,
  Trash2,
  X,
} from "lucide-react";
import { Badge, Button, Card } from "./ui";
import { MathText } from "./MathText";
import { QuestionAttachment } from "./QuestionAttachment";

export interface ReviewQuestionItem {
  key: string;
  section?: string;
  subjectName?: string;
  type: string;
  difficulty?: string;
  prompt: string;
  imageUrl?: string | null;
  positiveMarks?: number;
  negativeMarks?: number;
  numericalAnswer?: number | null;
  options?: Array<{ label: string; text: string; isCorrect?: boolean }>;
  solutionText?: string | null;
}

interface PreSubmitReviewModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  metaChips?: string[];
  durationMinutes?: number;
  totalMarks?: number;
  questions: ReviewQuestionItem[];
  confirmLabel: string;
  confirmLoading?: boolean;
  onConfirm: () => void | Promise<void>;
  onRemoveQuestion?: (key: string) => void;
  isHindi?: boolean;
}

function hasAnswerKey(q: ReviewQuestionItem): boolean {
  const isNum = q.type === "INTEGER" || q.type === "NUMERICAL";
  if (isNum) {
    if (q.numericalAnswer === null || q.numericalAnswer === undefined) return false;
    if (!Number.isFinite(q.numericalAnswer)) return false;
    if (q.type === "INTEGER" && !Number.isInteger(q.numericalAnswer)) return false;
    return true;
  }
  return Boolean(q.options?.some((o) => o.isCorrect));
}

function formatTypeLabel(type: string, isHindi: boolean): string {
  switch (type) {
    case "MULTIPLE_CHOICE":
      return isHindi ? "बहु-सही" : "Multiple Correct";
    case "INTEGER":
      return isHindi ? "पूर्णांक" : "Integer";
    case "NUMERICAL":
      return isHindi ? "संख्यात्मक" : "Numerical";
    case "ASSERTION_REASON":
      return isHindi ? "अभिकथन-कारण" : "Assertion-Reason";
    case "MATCH_FOLLOWING":
      return isHindi ? "सुमेलित" : "Match";
    default:
      return isHindi ? "एकल सही" : "Single Correct";
  }
}

/**
 * Reusable iPad-friendly Review Modal shown BEFORE saving questions or
 * submitting/publishing a CBT test paper. Zero database writes until Confirm.
 */
export function PreSubmitReviewModal({
  open,
  onClose,
  title,
  subtitle,
  metaChips,
  durationMinutes,
  totalMarks,
  questions,
  confirmLabel,
  confirmLoading = false,
  onConfirm,
  onRemoveQuestion,
  isHindi = false,
}: PreSubmitReviewModalProps) {
  const [viewMode, setViewMode] = useState<"paper" | "step">("paper");
  const [showAnswers, setShowAnswers] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);

  const t = (en: string, hi: string) => (isHindi ? hi : en);

  const stats = useMemo(() => {
    const types: Record<string, number> = { single: 0, multi: 0, integer: 0, numerical: 0 };
    const subjects = new Map<string, number>();
    let diagrams = 0;
    let answered = 0;
    for (const q of questions) {
      if (q.type === "MULTIPLE_CHOICE") types.multi++;
      else if (q.type === "INTEGER") types.integer++;
      else if (q.type === "NUMERICAL") types.numerical++;
      else types.single++;
      if (q.imageUrl) diagrams++;
      if (hasAnswerKey(q)) answered++;
      const s = q.section || q.subjectName || "";
      if (s) subjects.set(s, (subjects.get(s) || 0) + 1);
    }
    return {
      types,
      subjects: Array.from(subjects.entries()),
      diagrams,
      answered,
    };
  }, [questions]);

  if (!open) return null;

  const safeIdx = Math.min(activeIdx, Math.max(0, questions.length - 1));
  const curQ = questions[safeIdx];

  const renderQuestionCard = (q: ReviewQuestionItem, idx: number) => {
    const isNum = q.type === "INTEGER" || q.type === "NUMERICAL";
    const keySet = hasAnswerKey(q);
    return (
      <Card key={q.key} className="p-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono text-xs font-bold text-[#1E3A8A] dark:text-blue-400">
              Q{idx + 1}.
            </span>
            {(q.section || q.subjectName) && (
              <Badge variant="cobalt">{q.section || q.subjectName}</Badge>
            )}
            <Badge variant="neutral">{formatTypeLabel(q.type, isHindi)}</Badge>
            {q.difficulty && (
              <Badge
                variant={
                  q.difficulty === "HARD" ? "crimson" : q.difficulty === "MEDIUM" ? "amber" : "emerald"
                }
              >
                {q.difficulty}
              </Badge>
            )}
            {showAnswers && (
              <Badge variant={keySet ? "emerald" : "amber"}>
                {keySet ? t("Key Set", "उत्तर सेट") : t("Key Optional", "उत्तर खाली")}
              </Badge>
            )}
          </div>
          <div className="flex items-center gap-2">
            {(q.positiveMarks !== undefined || q.negativeMarks !== undefined) && (
              <span className="font-mono text-[11px] font-semibold">
                <span className="text-emerald-600">+{q.positiveMarks ?? 4}</span>
                <span className="mx-1 text-slate-300">|</span>
                <span className="text-red-600">-{q.negativeMarks ?? 1}</span>
              </span>
            )}
            {onRemoveQuestion && (
              <button
                type="button"
                onClick={() => onRemoveQuestion(q.key)}
                className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2 py-0.5 text-[10px] font-semibold text-red-700 hover:bg-red-100"
                title={t("Remove question", "प्रश्न हटाएँ")}
              >
                <Trash2 className="h-3 w-3" /> {t("Remove", "हटाएँ")}
              </button>
            )}
          </div>
        </div>

        <div className="rounded-xl bg-[var(--surface-muted)]/30 p-3 text-sm leading-relaxed text-[var(--fg)]">
          <MathText text={q.prompt} />
        </div>

        {q.imageUrl && (
          <div className="mt-3 max-w-md rounded-xl border border-blue-200/70 bg-white p-2 dark:border-blue-900/50 dark:bg-slate-900">
            <span className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-[#1E3A8A] dark:text-blue-300">
              {t("Diagram / Figure", "आकृति / चित्र")}
            </span>
            <QuestionAttachment url={q.imageUrl} alt={`Question ${idx + 1} diagram`} compact />
          </div>
        )}

        {isNum ? (
          <div className="mt-3 rounded-lg border border-dashed border-[var(--border)] bg-[var(--surface-muted)]/25 px-3 py-2 text-xs">
            {showAnswers ? (
              <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                {t("Answer Key:", "उत्तर कुंजी:")}{" "}
                <span className="font-mono">
                  {q.numericalAnswer !== null && q.numericalAnswer !== undefined
                    ? q.numericalAnswer
                    : t("Not set (Optional)", "खाली (वैकल्पिक)")}
                </span>
              </span>
            ) : (
              <span className="text-[var(--fg-muted)]">
                {t(
                  "Numerical / Integer input box (no options)",
                  "संख्यात्मक / पूर्णांक उत्तर बॉक्स (कोई विकल्प नहीं)"
                )}
              </span>
            )}
          </div>
        ) : (q.options || []).length > 0 ? (
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {(q.options || []).map((o) => {
              const highlight = showAnswers && Boolean(o.isCorrect);
              return (
                <div
                  key={o.label}
                  className={`flex items-start gap-2 rounded-lg border px-2.5 py-2 text-xs ${
                    highlight
                      ? "border-emerald-600 bg-emerald-50 font-semibold text-emerald-950 dark:bg-emerald-950/35 dark:text-emerald-100"
                      : "border-[var(--border)] bg-[var(--surface)] text-[var(--fg)]"
                  }`}
                >
                  <span
                    className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded font-mono text-[10px] font-bold ${
                      highlight
                        ? "bg-emerald-600 text-white"
                        : "bg-[var(--surface-muted)] text-[var(--fg-muted)]"
                    }`}
                  >
                    {o.label}
                  </span>
                  <span className="min-w-0 flex-1 overflow-x-auto">
                    <MathText text={o.text} />
                  </span>
                  {highlight && <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />}
                </div>
              );
            })}
          </div>
        ) : null}

        {showAnswers && q.solutionText && q.solutionText.trim() && (
          <div className="mt-3 rounded-lg border border-blue-200 bg-blue-50/50 px-3 py-2 text-xs dark:border-blue-900/60 dark:bg-blue-950/25">
            <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-[#1E3A8A] dark:text-blue-300">
              {t("Solution / Explanation", "हल / व्याख्या")}
            </p>
            <div className="whitespace-pre-wrap text-[var(--fg)]">
              <MathText text={q.solutionText} />
            </div>
          </div>
        )}
      </Card>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-3 backdrop-blur-xs sm:p-5"
      onClick={() => !confirmLoading && onClose()}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border)] px-5 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-[#1E3A8A]/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#1E3A8A] dark:bg-blue-950 dark:text-blue-300">
                <Eye className="h-3 w-3" /> {t("Review Before Submit", "जमा करने से पहले समीक्षा")}
              </span>
              {metaChips?.map((chip, i) => (
                <Badge key={i} variant="neutral">
                  {chip}
                </Badge>
              ))}
            </div>
            <h2 className="mt-1.5 truncate font-display text-base font-bold text-[var(--fg)] sm:text-lg">
              {title}
            </h2>
            {subtitle && <p className="mt-0.5 text-xs text-[var(--fg-muted)]">{subtitle}</p>}
          </div>
          <button
            type="button"
            disabled={confirmLoading}
            onClick={onClose}
            className="cursor-pointer rounded-lg p-1.5 text-[var(--fg-muted)] hover:bg-[var(--surface-muted)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Summary & Controls Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface-muted)]/40 px-5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono font-bold text-[var(--fg)]">
              {questions.length} {t("Qs", "प्रश्न")}
            </span>
            {durationMinutes !== undefined && (
              <span className="inline-flex items-center gap-1 text-[var(--fg-muted)]">
                <Clock className="h-3.5 w-3.5" /> {durationMinutes}m
              </span>
            )}
            {totalMarks !== undefined && (
              <span className="font-mono text-[var(--fg-muted)]">· {totalMarks} {t("marks", "अंक")}</span>
            )}
            <Badge variant="neutral">
              {t("S", "एकल")}:{stats.types.single} · {t("M", "बहु")}:{stats.types.multi} · {t("Int", "पूर्णांक")}:{stats.types.integer} · {t("Num", "संख्या")}:{stats.types.numerical}
            </Badge>
            {stats.diagrams > 0 && (
              <Badge variant="cobalt">
                {stats.diagrams} {t("Diagram(s)", "चित्र")}
              </Badge>
            )}
            <Badge variant={stats.answered === questions.length ? "emerald" : "amber"}>
              {t("Keys", "उत्तर")}: {stats.answered}/{questions.length} ({t("optional", "वैकल्पिक")})
            </Badge>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-lg bg-[var(--surface)] p-0.5 border border-[var(--border)] text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setViewMode("paper")}
                className={`cursor-pointer rounded-md px-2.5 py-1 ${
                  viewMode === "paper" ? "bg-[#1E3A8A] text-white" : "text-[var(--fg-muted)]"
                }`}
              >
                <FileText className="mr-1 inline h-3 w-3" /> {t("All", "सभी")}
              </button>
              <button
                type="button"
                onClick={() => setViewMode("step")}
                className={`cursor-pointer rounded-md px-2.5 py-1 ${
                  viewMode === "step" ? "bg-[#1E3A8A] text-white" : "text-[var(--fg-muted)]"
                }`}
              >
                <LayoutGrid className="mr-1 inline h-3 w-3" /> {t("One-by-One", "एक-एक")}
              </button>
            </div>
            <Button
              type="button"
              size="sm"
              variant={showAnswers ? "primary" : "outline"}
              onClick={() => setShowAnswers((v) => !v)}
              className="h-7 gap-1 text-[11px]"
            >
              {showAnswers ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
              {showAnswers ? t("Hide Keys", "उत्तर छुपाएँ") : t("Show Keys", "उत्तर दिखाएँ")}
            </Button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {questions.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--border)] p-10 text-center text-xs text-[var(--fg-muted)]">
              {t("No questions to review yet.", "समीक्षा के लिए अभी कोई प्रश्न नहीं है।")}
            </div>
          ) : viewMode === "paper" ? (
            <>
              {stats.subjects.length > 1 && (
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {stats.subjects.map(([name, count]) => (
                    <Badge key={name} variant="neutral">
                      {name}: {count}
                    </Badge>
                  ))}
                </div>
              )}
              {questions.map((q, idx) => renderQuestionCard(q, idx))}
            </>
          ) : curQ ? (
            <div className="space-y-4">
              {renderQuestionCard(curQ, safeIdx)}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={safeIdx === 0}
                  onClick={() => setActiveIdx(Math.max(0, safeIdx - 1))}
                >
                  <ChevronLeft className="h-4 w-4" /> {t("Previous", "पिछला")}
                </Button>
                <span className="font-mono text-xs font-semibold text-[var(--fg-muted)]">
                  {safeIdx + 1} / {questions.length}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={safeIdx >= questions.length - 1}
                  onClick={() => setActiveIdx(Math.min(questions.length - 1, safeIdx + 1))}
                >
                  {t("Next", "अगला")} <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          ) : null}
        </div>

        {/* Footer Confirm Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] bg-[var(--surface-muted)]/40 px-5 py-3.5">
          <span className="text-[11px] text-[var(--fg-muted)]">
            {t(
              "Verify equations, diagrams, options & order before confirming. Answer keys remain optional.",
              "पुष्टि करने से पहले समीकरण, चित्र, विकल्प व क्रम जाँच लें। उत्तर-कुंजी वैकल्पिक है।"
            )}
          </span>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" disabled={confirmLoading} onClick={onClose}>
              {t("Back to Edit", "संपादन पर लौटें")}
            </Button>
            <Button
              type="button"
              size="sm"
              loading={confirmLoading}
              disabled={questions.length === 0}
              onClick={onConfirm}
            >
              <CheckCircle2 className="h-4 w-4" /> {confirmLabel}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
