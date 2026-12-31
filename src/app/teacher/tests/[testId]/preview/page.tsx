"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  EyeOff,
  FileText,
  Flag,
  LayoutGrid,
  Printer,
  RotateCcw,
} from "lucide-react";
import { Badge, Button, Card, Input, LoadingState } from "@/components/ui";
import { QuestionAttachment } from "@/components/QuestionAttachment";
import { MathText } from "@/components/MathText";
import { localizeDifficulty, localizeQuestionType, localizeTrack } from "@/lib/i18n";
import { formatDuration, shortDateTime } from "@/lib/utils";

interface PreviewOption {
  id: string;
  label: string;
  text: string;
  isCorrect: boolean;
}

interface PreviewQuestion {
  id: string;
  type: string;
  difficulty: string;
  prompt: string;
  imageUrl?: string | null;
  paragraphText?: string | null;
  numericalAnswer?: number | null;
  classLabel?: string | null;
  subject: { id: string; name: string; color?: string | null };
  chapter?: { id: string; name: string; classLabel?: string | null } | null;
  topic?: { id: string; name: string; subtopic?: string | null } | null;
  options: PreviewOption[];
  solution?: { solutionText: string; keyConcept?: string | null } | null;
}

interface PreviewTestQuestion {
  id: string;
  questionId: string;
  orderIndex: number;
  positiveMarks: number;
  negativeMarks: number;
  question: PreviewQuestion;
}

interface PreviewSection {
  id: string;
  name: string;
  instructions?: string | null;
  positiveMarks: number;
  negativeMarks: number;
  subject?: { id: string; name: string } | null;
  assignedTeacher?: { user: { fullName: string } } | null;
  questions: PreviewTestQuestion[];
}

interface PreviewTest {
  id: string;
  title: string;
  code: string;
  examTrack: string;
  category: string;
  medium: string;
  durationMinutes: number;
  totalMarks: number;
  approvalStatus: string;
  instructions?: string | null;
  scheduledStartAt?: string | null;
  scheduledEndAt?: string | null;
  isAllIndia?: boolean;
  batchLinks: Array<{ batch: { id: string; name: string; medium: string } }>;
  createdBy?: { user: { fullName: string } } | null;
  sections: PreviewSection[];
}

interface MockAnswer {
  selectedOptions: string[];
  numericAnswer: string;
  markedForReview: boolean;
  visited: boolean;
}

function isQuestionKeySet(q: PreviewQuestion): boolean {
  const isNum = q.type === "INTEGER" || q.type === "NUMERICAL";
  if (isNum) {
    if (q.numericalAnswer === null || q.numericalAnswer === undefined) return false;
    if (!Number.isFinite(q.numericalAnswer)) return false;
    if (q.type === "INTEGER" && !Number.isInteger(q.numericalAnswer)) return false;
    return true;
  }
  return q.options.some((o) => o.isCorrect);
}

export default function TeacherCBTPreviewPage() {
  const params = useParams<{ testId: string }>();
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [test, setTest] = useState<PreviewTest | null>(null);
  const [mode, setMode] = useState<"cbt" | "paper" | "instructions">("cbt");
  const [showAnswerKey, setShowAnswerKey] = useState(false);
  const [activeSecIdx, setActiveSecIdx] = useState(0);
  const [activeQIdx, setActiveQIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, MockAnswer>>({});

  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const m = sp.get("mode");
    if (m === "paper" || m === "instructions") setMode(m);
    if (sp.get("answers") === "1") setShowAnswerKey(true);
  }, []);

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetch(`/api/tests/${params.testId}/preview`)
      .then(async (res) => {
        const d = await res.json();
        if (!res.ok) {
          setError(d.error || "Unable to load test preview.");
          return;
        }
        setTest(d.test);
        const firstQ = d.test?.sections?.[0]?.questions?.[0]?.questionId;
        if (firstQ) {
          setAnswers({
            [firstQ]: { selectedOptions: [], numericAnswer: "", markedForReview: false, visited: true },
          });
        }
      })
      .catch(() => setError("Network error loading preview."))
      .finally(() => setLoading(false));
  }, [params.testId]);

  const lang: "HI" | "EN" = test?.medium === "HINDI" ? "HI" : "EN";
  const isHindi = lang === "HI";
  const t = (en: string, hi: string) => (isHindi ? hi : en);

  const sections = useMemo(() => test?.sections || [], [test]);
  const allQuestions = useMemo(
    () => sections.flatMap((s) => s.questions.map((tq) => ({ sectionName: s.name, tq }))),
    [sections]
  );
  const missingKeyCount = useMemo(
    () => allQuestions.filter((x) => !isQuestionKeySet(x.tq.question)).length,
    [allQuestions]
  );

  const curSection = sections[activeSecIdx];
  const curTQ = curSection?.questions[activeQIdx];
  const curQ = curTQ?.question;
  const curAns: MockAnswer = (curQ && answers[curQ.id]) || {
    selectedOptions: [],
    numericAnswer: "",
    markedForReview: false,
    visited: true,
  };

  const visitQuestion = (sIdx: number, qIdx: number) => {
    setActiveSecIdx(sIdx);
    setActiveQIdx(qIdx);
    const qId = sections[sIdx]?.questions[qIdx]?.questionId;
    if (qId) {
      setAnswers((prev) => ({
        ...prev,
        [qId]: {
          ...(prev[qId] || { selectedOptions: [], numericAnswer: "", markedForReview: false }),
          visited: true,
        },
      }));
    }
  };

  const updateAnswer = (qId: string, patch: Partial<MockAnswer>) => {
    setAnswers((prev) => ({
      ...prev,
      [qId]: {
        ...(prev[qId] || { selectedOptions: [], numericAnswer: "", markedForReview: false, visited: true }),
        ...patch,
        visited: true,
      },
    }));
  };

  const goNext = () => {
    if (!curSection) return;
    if (activeQIdx < curSection.questions.length - 1) {
      visitQuestion(activeSecIdx, activeQIdx + 1);
    } else if (activeSecIdx < sections.length - 1) {
      visitQuestion(activeSecIdx + 1, 0);
    }
  };

  const goPrev = () => {
    if (activeQIdx > 0) {
      visitQuestion(activeSecIdx, activeQIdx - 1);
    } else if (activeSecIdx > 0) {
      const prevSec = sections[activeSecIdx - 1];
      visitQuestion(activeSecIdx - 1, Math.max(0, prevSec.questions.length - 1));
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[var(--bg)] p-6">
        <LoadingState label="Loading CBT preview…" />
      </div>
    );
  }

  if (error || !test) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--bg)] p-6 text-center">
        <Card className="max-w-md p-6">
          <AlertTriangle className="mx-auto mb-3 h-8 w-8 text-amber-500" />
          <h1 className="text-base font-bold text-[var(--fg)]">Could not open preview</h1>
          <p className="mt-1 text-xs text-[var(--fg-muted)]">{error || "Test not found."}</p>
          <div className="mt-4 flex justify-center gap-2">
            <Button variant="outline" size="sm" onClick={() => router.back()}>
              <ArrowLeft className="h-3.5 w-3.5" /> Back
            </Button>
            <Link href="/teacher/manage?tab=test">
              <Button size="sm">Create / Manage CBT</Button>
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  const answeredCount = Object.values(answers).filter(
    (a) => a.selectedOptions.length > 0 || a.numericAnswer.trim() !== ""
  ).length;
  const reviewCount = Object.values(answers).filter((a) => a.markedForReview).length;

  const breadcrumbsFor = (q: PreviewQuestion) =>
    [q.classLabel || q.chapter?.classLabel, q.chapter?.name, q.topic?.name, q.topic?.subtopic]
      .filter(Boolean)
      .join(" › ");

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg)]">
      {/* Teacher Preview Banner */}
      <div className="sticky top-0 z-40 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-300 bg-amber-50 px-4 py-2 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/80 dark:text-amber-100 lg:px-6">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-600 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
              <Eye className="h-3 w-3" /> Teacher Preview Mode
            </span>
            <span className="font-medium">
              {t(
                "No student attempt or timer is recorded. Check equations, diagrams, options & answers.",
                "कोई छात्र प्रयास या टाइमर दर्ज नहीं होगा। समीकरण, चित्र, विकल्प और उत्तर जाँच लें।"
              )}
            </span>
            {missingKeyCount > 0 && (
              <Badge variant="crimson">
                {missingKeyCount} missing answer key
              </Badge>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant={showAnswerKey ? "primary" : "outline"}
              onClick={() => setShowAnswerKey((v) => !v)}
              className="h-7 gap-1.5 bg-[var(--surface)] text-[11px]"
            >
              {showAnswerKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              {showAnswerKey ? t("Hide Answers", "उत्तर छिपाएँ") : t("Show Answer Key", "उत्तर कुंजी दिखाएँ")}
            </Button>
            {mode === "paper" && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => window.print()}
                className="h-7 gap-1.5 bg-[var(--surface)] text-[11px]"
              >
                <Printer className="h-3.5 w-3.5" /> {t("Print", "प्रिंट")}
              </Button>
            )}
            <Link href="/teacher/manage?tab=test">
              <Button type="button" size="sm" variant="outline" className="h-7 gap-1.5 bg-[var(--surface)] text-[11px]">
                <ArrowLeft className="h-3.5 w-3.5" /> {t("Back to Tests", "टेस्ट पर लौटें")}
              </Button>
            </Link>
          </div>
        </div>

        {/* Exam Top Bar */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--surface)] px-4 py-3 shadow-xs lg:px-6">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate font-display text-sm font-bold text-[var(--fg)] sm:text-base">
                {test.title}
              </h1>
              <Badge variant="cobalt">{test.code}</Badge>
              <Badge
                variant={
                  test.approvalStatus === "PUBLISHED"
                    ? "emerald"
                    : test.approvalStatus === "PENDING_APPROVAL"
                    ? "amber"
                    : "neutral"
                }
              >
                {test.approvalStatus.replace("_", " ")}
              </Badge>
            </div>
            <p className="mt-0.5 text-[11px] text-[var(--fg-muted)]">
              {localizeTrack(test.examTrack, lang)} · {test.medium} · {allQuestions.length}{" "}
              {t("questions", "प्रश्न")} · {test.totalMarks} {t("marks", "अंक")}
              {test.batchLinks.length > 0
                ? ` · ${test.batchLinks.map((b) => b.batch.name).join(", ")}`
                : test.isAllIndia
                ? " · All India"
                : ""}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex rounded-xl bg-[var(--surface-muted)] p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setMode("instructions")}
                className={`cursor-pointer rounded-lg px-3 py-1 transition-colors ${
                  mode === "instructions" ? "bg-[var(--surface)] shadow-xs text-[var(--fg)]" : "text-[var(--fg-muted)]"
                }`}
              >
                {t("Instructions", "निर्देश")}
              </button>
              <button
                type="button"
                onClick={() => setMode("cbt")}
                className={`cursor-pointer rounded-lg px-3 py-1 transition-colors ${
                  mode === "cbt" ? "bg-[var(--surface)] shadow-xs text-[var(--fg)]" : "text-[var(--fg-muted)]"
                }`}
              >
                <LayoutGrid className="mr-1 inline h-3.5 w-3.5" />
                {t("CBT View", "CBT दृश्य")}
              </button>
              <button
                type="button"
                onClick={() => setMode("paper")}
                className={`cursor-pointer rounded-lg px-3 py-1 transition-colors ${
                  mode === "paper" ? "bg-[var(--surface)] shadow-xs text-[var(--fg)]" : "text-[var(--fg-muted)]"
                }`}
              >
                <FileText className="mr-1 inline h-3.5 w-3.5" />
                {t("Full Paper", "पूरा पेपर")}
              </button>
            </div>
            <div className="flex items-center gap-1.5 rounded-xl bg-[#1E3A8A]/10 px-3 py-1.5 font-mono text-sm font-bold tabular-nums text-[#1E3A8A] dark:bg-blue-950 dark:text-blue-300">
              <Clock className="h-4 w-4" />
              {formatDuration(test.durationMinutes * 60)}
            </div>
          </div>
        </header>

        {mode === "cbt" && sections.length > 0 && (
          <div className="flex gap-2 overflow-x-auto border-b border-[var(--border)] bg-[var(--surface)] px-4 py-2 lg:px-6">
            {sections.map((sec, idx) => (
              <button
                key={sec.id}
                type="button"
                onClick={() => visitQuestion(idx, 0)}
                className={`cursor-pointer whitespace-nowrap rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  idx === activeSecIdx
                    ? "bg-[#1E3A8A] text-white"
                    : "bg-[var(--surface-muted)] text-[var(--fg-muted)] hover:text-[var(--fg)]"
                }`}
              >
                {sec.name} ({sec.questions.length})
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Body */}
      {allQuestions.length === 0 ? (
        <div className="mx-auto max-w-xl p-8">
          <Card className="p-8 text-center">
            <FileText className="mx-auto mb-3 h-10 w-10 text-[var(--fg-muted)]" />
            <h2 className="text-base font-bold text-[var(--fg)]">No questions in this test yet</h2>
            <p className="mt-1 text-xs text-[var(--fg-muted)]">
              Add questions to the sections before previewing the CBT exam.
            </p>
          </Card>
        </div>
      ) : mode === "instructions" ? (
        <div className="mx-auto w-full max-w-3xl p-4 lg:p-6">
          <Card className="space-y-4 p-6">
            <div>
              <h2 className="text-lg font-bold text-[var(--fg)]">
                {t("Candidate Instructions (Student View)", "परीक्षार्थी निर्देश (छात्र दृश्य)")}
              </h2>
              <p className="mt-1 text-xs text-[var(--fg-muted)]">
                {test.title} · {test.code}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl bg-[var(--surface-muted)]/60 p-3">
                <p className="text-[10px] font-bold uppercase text-[var(--fg-muted)]">{t("Duration", "समय")}</p>
                <p className="mt-0.5 font-mono text-sm font-bold">{test.durationMinutes} min</p>
              </div>
              <div className="rounded-xl bg-[var(--surface-muted)]/60 p-3">
                <p className="text-[10px] font-bold uppercase text-[var(--fg-muted)]">{t("Questions", "प्रश्न")}</p>
                <p className="mt-0.5 font-mono text-sm font-bold">{allQuestions.length}</p>
              </div>
              <div className="rounded-xl bg-[var(--surface-muted)]/60 p-3">
                <p className="text-[10px] font-bold uppercase text-[var(--fg-muted)]">{t("Total Marks", "कुल अंक")}</p>
                <p className="mt-0.5 font-mono text-sm font-bold">{test.totalMarks}</p>
              </div>
              <div className="rounded-xl bg-[var(--surface-muted)]/60 p-3">
                <p className="text-[10px] font-bold uppercase text-[var(--fg-muted)]">{t("Sections", "अनुभाग")}</p>
                <p className="mt-0.5 font-mono text-sm font-bold">{sections.length}</p>
              </div>
            </div>
            {(test.scheduledStartAt || test.scheduledEndAt) && (
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/30 p-3 text-xs">
                <span className="font-semibold text-[var(--fg)]">{t("Schedule Window:", "परीक्षा समय:")}</span>{" "}
                {test.scheduledStartAt ? shortDateTime(test.scheduledStartAt) : "—"} →{" "}
                {test.scheduledEndAt ? shortDateTime(test.scheduledEndAt) : "—"}
              </div>
            )}
            <div className="space-y-2 rounded-xl border border-[var(--border)] p-4 text-sm leading-relaxed text-[var(--fg)]">
              {test.instructions ? (
                <p className="whitespace-pre-line">{test.instructions}</p>
              ) : (
                <ul className="list-disc space-y-1.5 pl-5 text-xs">
                  <li>{t("The countdown timer begins as soon as the student starts the exam.", "छात्र द्वारा परीक्षा शुरू करते ही टाइमर चालू हो जाएगा।")}</li>
                  <li>{t("Students can switch freely between sections and mark questions for review.", "छात्र किसी भी अनुभाग में जा सकते हैं और प्रश्नों को समीक्षा हेतु चिह्नित कर सकते हैं।")}</li>
                  <li>{t("Integer / Numerical questions accept typed numeric values with no options.", "पूर्णांक / संख्यात्मक प्रश्नों में विकल्प नहीं होते; केवल संख्यात्मक उत्तर दर्ज करें।")}</li>
                  <li>{t("The exam auto-submits when the timer reaches 00:00.", "समय समाप्त होने पर परीक्षा स्वतः जमा हो जाएगी।")}</li>
                </ul>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[var(--surface-muted)]/70 uppercase tracking-wider text-[var(--fg-muted)]">
                  <tr>
                    <th className="px-3 py-2">{t("Section", "अनुभाग")}</th>
                    <th className="px-3 py-2">{t("Questions", "प्रश्न")}</th>
                    <th className="px-3 py-2">{t("Marking", "अंक योजना")}</th>
                    <th className="px-3 py-2">{t("Faculty", "शिक्षक")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {sections.map((s) => (
                    <tr key={s.id}>
                      <td className="px-3 py-2 font-semibold">{s.name}</td>
                      <td className="px-3 py-2 font-mono">{s.questions.length}</td>
                      <td className="px-3 py-2 font-mono">
                        <span className="text-emerald-600">+{s.positiveMarks}</span> /{" "}
                        <span className="text-red-600">-{s.negativeMarks}</span>
                      </td>
                      <td className="px-3 py-2 text-[var(--fg-muted)]">
                        {s.assignedTeacher?.user?.fullName || test.createdBy?.user?.fullName || "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex justify-end">
              <Button onClick={() => setMode("cbt")}>
                <LayoutGrid className="h-4 w-4" /> {t("Open CBT View", "CBT दृश्य खोलें")}
              </Button>
            </div>
          </Card>
        </div>
      ) : mode === "paper" ? (
        <div className="mx-auto w-full max-w-4xl space-y-6 p-4 lg:p-8 print:max-w-none print:p-0">
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 text-center print:rounded-none print:border-0 print:border-b print:border-slate-300">
            <p className="text-[11px] font-bold uppercase tracking-widest text-[var(--fg-muted)]">
              {test.code} · {localizeTrack(test.examTrack, lang)} · {test.medium}
            </p>
            <h2 className="mt-1 font-display text-xl font-bold text-[var(--fg)]">{test.title}</h2>
            <p className="mt-1 text-xs text-[var(--fg-muted)]">
              Duration: {test.durationMinutes} min · Total Questions: {allQuestions.length} · Total Marks: {test.totalMarks}
            </p>
          </div>

          {sections.map((sec) => (
            <div key={sec.id} className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#1E3A8A] pb-1.5">
                <h3 className="text-sm font-bold uppercase tracking-wide text-[#1E3A8A] dark:text-blue-300">
                  {sec.name} ({sec.questions.length} Qs)
                </h3>
                <span className="font-mono text-xs font-semibold">
                  <span className="text-emerald-600">+{sec.positiveMarks}</span> |{" "}
                  <span className="text-red-600">-{sec.negativeMarks}</span>
                </span>
              </div>

              {sec.questions.map((tq, idx) => {
                const q = tq.question;
                const isNum = q.type === "INTEGER" || q.type === "NUMERICAL";
                const crumbs = breadcrumbsFor(q);
                const keySet = isQuestionKeySet(q);
                return (
                  <Card key={tq.id} className="break-inside-avoid p-5 print:rounded-none print:border print:border-slate-300 print:shadow-none">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-xs font-bold text-[#1E3A8A] dark:text-blue-400">
                          Q{idx + 1}.
                        </span>
                        <Badge variant="neutral">{localizeQuestionType(q.type, lang)}</Badge>
                        <Badge variant={q.difficulty === "HARD" ? "crimson" : q.difficulty === "MEDIUM" ? "amber" : "emerald"}>
                          {localizeDifficulty(q.difficulty, lang)}
                        </Badge>
                        {!keySet && showAnswerKey && <Badge variant="crimson">No Answer Key</Badge>}
                      </div>
                      <span className="font-mono text-[11px] font-semibold">
                        <span className="text-emerald-600">+{tq.positiveMarks}</span> |{" "}
                        <span className="text-red-600">-{tq.negativeMarks}</span>
                      </span>
                    </div>
                    {crumbs && (
                      <p className="mb-2 text-[10px] font-medium text-[var(--fg-muted)] print:hidden">
                        {crumbs}
                      </p>
                    )}
                    {q.paragraphText && (
                      <div className="mb-3 rounded-lg border border-blue-200 bg-blue-50/40 p-3 text-xs leading-relaxed">
                        <MathText text={q.paragraphText} />
                      </div>
                    )}
                    <div className="text-sm leading-relaxed text-[var(--fg)]">
                      <MathText text={q.prompt} />
                    </div>
                    {q.imageUrl && (
                      <div className="mt-3 max-w-md">
                        <QuestionAttachment url={q.imageUrl} alt={`Question ${idx + 1} diagram`} />
                      </div>
                    )}
                    {isNum ? (
                      <div className="mt-3 rounded-lg border border-dashed border-[var(--border)] bg-[var(--surface-muted)]/30 px-3 py-2 text-xs">
                        {showAnswerKey ? (
                          <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                            {t("Answer:", "उत्तर:")}{" "}
                            <span className="font-mono">
                              {q.numericalAnswer !== null && q.numericalAnswer !== undefined ? q.numericalAnswer : "Not set"}
                            </span>
                          </span>
                        ) : (
                          <span className="text-[var(--fg-muted)]">
                            {t("Answer: _______________ (Numerical / Integer)", "उत्तर: _______________ (संख्यात्मक / पूर्णांक)")}
                          </span>
                        )}
                      </div>
                    ) : (
                      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {q.options.map((o) => {
                          const highlight = showAnswerKey && o.isCorrect;
                          return (
                            <div
                              key={o.id}
                              className={`flex items-start gap-2.5 rounded-lg border px-3 py-2 text-xs ${
                                highlight
                                  ? "border-emerald-600 bg-emerald-50 font-semibold text-emerald-950 dark:bg-emerald-950/35 dark:text-emerald-100"
                                  : "border-[var(--border)] bg-[var(--surface)] text-[var(--fg)]"
                              }`}
                            >
                              <span
                                className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded font-mono text-[10px] font-bold ${
                                  highlight ? "bg-emerald-600 text-white" : "bg-[var(--surface-muted)] text-[var(--fg-muted)]"
                                }`}
                              >
                                {o.label}
                              </span>
                              <div className="min-w-0 flex-1">
                                <MathText text={o.text} />
                              </div>
                              {highlight && <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />}
                            </div>
                          );
                        })}
                      </div>
                    )}
                    {showAnswerKey && q.solution?.solutionText && (
                      <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50/40 p-3 text-xs text-[var(--fg)] dark:border-emerald-900 dark:bg-emerald-950/25">
                        <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                          {t("Solution", "हल")}
                        </p>
                        <MathText text={q.solution.solutionText} />
                      </div>
                    )}
                  </Card>
                );
              })}
            </div>
          ))}
        </div>
      ) : curSection && curTQ && curQ ? (
        /* Interactive Student-Style CBT View */
        <div className="mx-auto grid w-full max-w-[1440px] flex-1 grid-cols-1 gap-6 p-4 lg:grid-cols-12 lg:p-6">
          <Card className="flex flex-col p-6 lg:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-sm font-bold text-[#1E3A8A] dark:text-blue-400">
                  {t(
                    `Question ${activeQIdx + 1} of ${curSection.questions.length}`,
                    `प्रश्न ${activeQIdx + 1} / ${curSection.questions.length}`
                  )}
                </span>
                <Badge variant="neutral">{localizeQuestionType(curQ.type, lang)}</Badge>
                <Badge
                  variant={
                    curQ.difficulty === "HARD" ? "crimson" : curQ.difficulty === "MEDIUM" ? "amber" : "emerald"
                  }
                >
                  {localizeDifficulty(curQ.difficulty, lang)}
                </Badge>
                {showAnswerKey && !isQuestionKeySet(curQ) && (
                  <Badge variant="crimson">No Answer Key</Badge>
                )}
              </div>
              <div className="text-xs font-semibold tabular-nums">
                <span className="text-emerald-600">+{curTQ.positiveMarks}</span>
                <span className="mx-1.5 text-slate-300">|</span>
                <span className="text-red-600">-{curTQ.negativeMarks}</span>
              </div>
            </div>

            <div className="flex-1 py-5">
              {breadcrumbsFor(curQ) && (
                <p className="mb-2 text-[11px] font-medium text-[var(--fg-muted)]">
                  {breadcrumbsFor(curQ)}
                </p>
              )}

              {curQ.paragraphText && (
                <div className="mb-4 rounded-xl border border-blue-200 bg-blue-50/50 p-4 text-sm leading-relaxed text-[var(--fg)] dark:border-blue-900 dark:bg-blue-950/30">
                  <MathText text={curQ.paragraphText} />
                </div>
              )}

              <div className="text-[15px] leading-relaxed text-[var(--fg)]">
                <MathText text={curQ.prompt} />
              </div>

              {curQ.imageUrl && (
                <div className="mt-4 max-w-xl">
                  <QuestionAttachment url={curQ.imageUrl} alt="Question diagram" />
                </div>
              )}

              <div className="mt-6">
                {curQ.type === "INTEGER" || curQ.type === "NUMERICAL" ? (
                  <div className="max-w-xs space-y-2">
                    <label className="block text-xs font-semibold text-[var(--fg-muted)]">
                      {curQ.type === "INTEGER"
                        ? t("Enter Integer Value", "पूर्णांक मान दर्ज करें")
                        : t("Enter Numerical Value", "संख्यात्मक मान दर्ज करें")}
                    </label>
                    <Input
                      type="number"
                      step={curQ.type === "INTEGER" ? "1" : "any"}
                      value={curAns.numericAnswer}
                      onChange={(e) => updateAnswer(curQ.id, { numericAnswer: e.target.value })}
                      placeholder={curQ.type === "INTEGER" ? "e.g. 5" : "e.g. 12.5"}
                      className="font-mono text-base font-bold"
                    />
                    {showAnswerKey && (
                      <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/35 dark:text-emerald-200">
                        {t("Answer Key:", "उत्तर कुंजी:")}{" "}
                        <span className="font-mono">
                          {curQ.numericalAnswer !== null && curQ.numericalAnswer !== undefined
                            ? curQ.numericalAnswer
                            : "Not set"}
                        </span>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {curQ.options.map((o) => {
                      const isMulti = curQ.type === "MULTIPLE_CHOICE";
                      const picked = curAns.selectedOptions.includes(o.label);
                      const isKeyCorrect = showAnswerKey && o.isCorrect;
                      return (
                        <button
                          key={o.id}
                          type="button"
                          onClick={() => {
                            const next = isMulti
                              ? picked
                                ? curAns.selectedOptions.filter((l) => l !== o.label)
                                : [...curAns.selectedOptions, o.label]
                              : [o.label];
                            updateAnswer(curQ.id, { selectedOptions: next });
                          }}
                          className={`flex w-full cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-left text-sm transition-all ${
                            isKeyCorrect
                              ? "border-emerald-600 bg-emerald-50/80 text-emerald-950 dark:bg-emerald-950/35 dark:text-emerald-100"
                              : picked
                              ? "border-[#1E3A8A] bg-blue-50/60 text-[var(--fg)] dark:bg-blue-950/35"
                              : "border-[var(--border)] bg-[var(--surface)] text-[var(--fg)] hover:border-slate-400"
                          }`}
                        >
                          <span
                            className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg font-mono text-xs font-bold ${
                              isKeyCorrect
                                ? "bg-emerald-600 text-white"
                                : picked
                                ? "bg-[#1E3A8A] text-white"
                                : "bg-[var(--surface-muted)] text-[var(--fg-muted)]"
                            }`}
                          >
                            {o.label}
                          </span>
                          <div className="min-w-0 flex-1 pt-0.5">
                            <MathText text={o.text} />
                          </div>
                          {isKeyCorrect && (
                            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-600/15 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                              <CheckCircle2 className="h-3.5 w-3.5" /> Correct
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                {showAnswerKey && curQ.solution?.solutionText && (
                  <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 text-xs leading-relaxed text-[var(--fg)] dark:border-emerald-900 dark:bg-emerald-950/25">
                    <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                      {t("Solution / Explanation", "हल / व्याख्या")}
                    </p>
                    <MathText text={curQ.solution.solutionText} />
                  </div>
                )}
              </div>
            </div>

            {/* Bottom Navigation */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-4">
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => updateAnswer(curQ.id, { markedForReview: !curAns.markedForReview })}
                >
                  <Flag className={`h-3.5 w-3.5 ${curAns.markedForReview ? "text-purple-600" : ""}`} />
                  {curAns.markedForReview
                    ? t("Unmark Review", "चिह्न हटाएँ")
                    : t("Mark for Review", "समीक्षा हेतु चिह्नित करें")}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => updateAnswer(curQ.id, { selectedOptions: [], numericAnswer: "" })}
                >
                  <RotateCcw className="h-3.5 w-3.5" /> {t("Clear Response", "उत्तर मिटाएँ")}
                </Button>
              </div>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={goPrev}
                  disabled={activeSecIdx === 0 && activeQIdx === 0}
                >
                  <ChevronLeft className="h-4 w-4" /> {t("Previous", "पिछला")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={goNext}
                  disabled={
                    activeSecIdx === sections.length - 1 &&
                    activeQIdx === curSection.questions.length - 1
                  }
                >
                  {t("Save & Next", "अगला")} <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </Card>

          {/* Question Palette Sidebar */}
          <Card className="h-fit p-5 lg:col-span-4">
            <h3 className="text-sm font-bold text-[var(--fg)]">{curSection.name}</h3>
            <p className="mt-0.5 text-[11px] text-[var(--fg-muted)]">
              {t("Question Palette (Dry-Run)", "प्रश्न पैलेट (पूर्वावलोकन)")}
            </p>
            <div className="mt-4 grid grid-cols-5 gap-2">
              {curSection.questions.map((tq, idx) => {
                const a = answers[tq.questionId];
                const isAnswered = a && (a.selectedOptions.length > 0 || a.numericAnswer.trim() !== "");
                const isReview = a?.markedForReview;
                const isActive = idx === activeQIdx;
                const keyMissing = showAnswerKey && !isQuestionKeySet(tq.question);
                return (
                  <button
                    key={tq.id}
                    type="button"
                    onClick={() => visitQuestion(activeSecIdx, idx)}
                    className={`relative flex h-10 cursor-pointer items-center justify-center rounded-xl font-mono text-xs font-bold transition-all ${
                      isActive ? "ring-2 ring-[#1E3A8A] ring-offset-1" : ""
                    } ${
                      isReview
                        ? "bg-purple-600 text-white"
                        : isAnswered
                        ? "bg-emerald-600 text-white"
                        : a?.visited
                        ? "bg-slate-200 text-slate-800 dark:bg-slate-700 dark:text-slate-100"
                        : "bg-[var(--surface-muted)] text-[var(--fg-muted)]"
                    }`}
                  >
                    {idx + 1}
                    {keyMissing && (
                      <span
                        title="Missing answer key"
                        className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full border border-white bg-red-500"
                      />
                    )}
                  </button>
                );
              })}
            </div>
            <div className="mt-5 grid grid-cols-2 gap-2 border-t border-[var(--border)] pt-4 text-[11px]">
              <div className="flex items-center gap-2">
                <span className="h-3 w-3 rounded bg-emerald-600" />
                <span>{t("Answered", "उत्तरित")}: {answeredCount}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="h-3 w-3 rounded bg-purple-600" />
                <span>{t("Marked", "समीक्षा")}: {reviewCount}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="h-3 w-3 rounded bg-slate-200 dark:bg-slate-700" />
                <span>{t("Total", "कुल")}: {allQuestions.length}</span>
              </div>
              {missingKeyCount > 0 && (
                <div className="flex items-center gap-2 text-red-600 font-semibold">
                  <span className="h-2.5 w-2.5 rounded-full bg-red-500" />
                  <span>No Key: {missingKeyCount}</span>
                </div>
              )}
            </div>
            <div className="mt-5 space-y-2 border-t border-[var(--border)] pt-4">
              <Button type="button" variant="outline" className="w-full" onClick={() => setMode("paper")}>
                <FileText className="h-4 w-4" /> {t("View Full Printable Paper", "पूरा प्रिंटेबल पेपर देखें")}
              </Button>
            </div>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
