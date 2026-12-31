"use client";

import React, { useEffect, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";
import { Trophy, CheckCircle2, XCircle, MinusCircle, Download, Clock } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageContext";
import { QuestionAttachment } from "@/components/QuestionAttachment";
import { MathText } from "@/components/MathText";
import { Badge, Button, Card, EmptyState, LoadingState, PageHeader, StatCard } from "@/components/ui";
import { formatDuration, formatPercent } from "@/lib/utils";

function ResultsInner() {
  const { t } = useLang();
  const sp = useSearchParams();
  const attemptIdParam = sp.get("attemptId");
  const [recentResults, setRecentResults] = useState<Array<{ attemptId: string; test: { title: string }; totalMarks: number; maxMarks: number; percentage: number; airRank: number | null }>>([]);
  const [pendingList, setPendingList] = useState<Array<{ attemptId: string; testTitle: string; releaseAtLabel: string }>>([]);
  const [pendingDetail, setPendingDetail] = useState<{ testTitle: string; releaseAtLabel: string; message: string } | null>(null);
  const [activeAttemptId, setActiveAttemptId] = useState<string | null>(attemptIdParam);
  const [detail, setDetail] = useState<{
    attempt: {
      studentId: string;
      result: {
        totalMarks: number;
        maxMarks: number;
        percentage: number;
        accuracy: number;
        correctCount: number;
        incorrectCount: number;
        unattemptedCount: number;
        airRank: number | null;
        batchRank: number | null;
        percentile: number | null;
        totalTimeSec: number;
        subjectBreakdown: Record<string, { obtained: number; max: number; correct: number; incorrect: number }>;
        difficultyStats: Record<string, { obtained: number; max: number; correct: number; incorrect: number }>;
      };
      answers: Array<{ questionId: string; selectedOptions: string[]; numericAnswer: number | null; isCorrect: boolean | null; marksAwarded: number | null; timeSpentSec: number }>;
      test: {
        title: string;
        sections: Array<{
          name: string;
          questions: Array<{
            question: {
              id: string;
              prompt: string;
              imageUrl?: string | null;
              type: string;
              difficulty: string;
              numericalAnswer: number | null;
              subject: { name: string };
              chapter: { name: string };
              options: Array<{ label: string; text: string; isCorrect: boolean }>;
              solution?: { solutionText: string; keyConcept?: string | null } | null;
            };
          }>;
        }>;
      };
    };
    comparison: { batchAverage: number; topperScore: number; participants: number };
    solutionsReleased?: boolean;
    releaseAtLabel?: string;
  } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/student/dashboard")
      .then((r) => r.json())
      .then((d) => {
        const list = d.recentResults || [];
        const pend = d.pendingResults || [];
        setRecentResults(list);
        setPendingList(pend);
        if (!activeAttemptId && list.length > 0) {
          setActiveAttemptId(list[0].attemptId);
        } else if (!activeAttemptId && pend.length > 0) {
          setActiveAttemptId(pend[0].attemptId);
        } else if (list.length === 0 && pend.length === 0) {
          setLoading(false);
        }
      });
  }, [activeAttemptId]);

  useEffect(() => {
    if (!activeAttemptId) return;
    setLoading(true);
    setPendingDetail(null);
    fetch(`/api/attempts/${activeAttemptId}/result`)
      .then((r) => r.json())
      .then((d) => {
        if (d.pending) {
          setDetail(null);
          setPendingDetail({
            testTitle: d.testTitle || "Exam",
            releaseAtLabel: d.releaseAtLabel || "after the exam ends",
            message: d.message || "Result will be published automatically after the exam ends.",
          });
        } else if (d.attempt) {
          setPendingDetail(null);
          setDetail(d);
        }
      })
      .finally(() => setLoading(false));
  }, [activeAttemptId]);

  if (loading) return <LoadingState label={t("Generating detailed test analytics…", "विस्तृत परीक्षा विश्लेषण तैयार हो रहा है…")} />;

  if (pendingDetail) {
    return (
      <Card className="mx-auto max-w-xl p-8 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
          <Clock className="h-6 w-6" />
        </div>
        <h2 className="mt-4 text-lg font-bold text-[var(--fg)]">
          {t("Exam Submitted — Result Pending", "परीक्षा जमा हो गई — परिणाम प्रतीक्षित")}
        </h2>
        <p className="mt-1 text-sm font-semibold text-[#1E3A8A] dark:text-blue-300">
          {pendingDetail.testTitle}
        </p>
        <p className="mt-3 text-xs leading-relaxed text-[var(--fg-muted)]">
          {t(
            `Your answers are safely saved. Results, AIR rankings, and detailed solutions will publish automatically after the exam ends at ${pendingDetail.releaseAtLabel}. Your parent will receive 1 email or SMS once published.`,
            `आपके उत्तर सुरक्षित सहेज लिए गए हैं। परीक्षा समाप्त होने के बाद (${pendingDetail.releaseAtLabel}) परिणाम, रैंक और विस्तृत हल स्वतः प्रकाशित होंगे। परिणाम जारी होते ही आपके अभिभावक को 1 ईमेल या SMS भेजा जाएगा।`
          )}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Link href="/student/tests">
            <Button variant="outline">{t("Back to Tests", "परीक्षाओं पर लौटें")}</Button>
          </Link>
          {recentResults.length > 0 && (
            <Button onClick={() => setActiveAttemptId(recentResults[0].attemptId)}>
              {t("View Published Results", "प्रकाशित परिणाम देखें")}
            </Button>
          )}
        </div>
      </Card>
    );
  }

  if (!detail) {
    return (
      <EmptyState
        title={t("No evaluated test attempts yet", "अभी कोई मूल्यांकित परीक्षा नहीं है")}
        description={t("Launch a mock test from the Test Series center to unlock AIR rankings and solutions.", "AIR रैंक और विस्तृत हल देखने के लिए एक मॉक टेस्ट दें।")}
        action={<Link href="/student/tests"><Button>{t("Browse Tests", "परीक्षाएँ देखें")}</Button></Link>}
      />
    );
  }

  const r = detail.attempt.result;
  const ansMap = new Map(detail.attempt.answers.map((a) => [a.questionId, a]));
  const subjChart = Object.entries(r.subjectBreakdown || {}).map(([name, v]) => ({
    name,
    obtained: v.obtained,
    max: v.max,
  }));
  const compChart = [
    { label: t("Your Score", "आपका स्कोर"), score: r.totalMarks },
    { label: t("Batch Avg", "बैच औसत"), score: detail.comparison.batchAverage },
    { label: t("Topper", "टॉपर"), score: detail.comparison.topperScore },
  ];

  return (
    <>
      <PageHeader
        title={t("Test Result & Detailed Solutions", "परीक्षा परिणाम एवं विस्तृत हल")}
        description={detail.attempt.test.title}
        actions={
          <div className="flex flex-wrap gap-2">
            {recentResults.length > 1 && (
              <select
                value={activeAttemptId || ""}
                onChange={(e) => setActiveAttemptId(e.target.value)}
                className="h-9.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium"
              >
                {recentResults.map((rr) => (
                  <option key={rr.attemptId} value={rr.attemptId}>
                    {rr.test.title} ({rr.percentage}%)
                  </option>
                ))}
              </select>
            )}
            <a href={`/api/reports/export?type=student&format=xlsx&studentId=${detail.attempt.studentId}`}>
              <Button variant="outline" size="sm">
                <Download className="h-4 w-4" /> {t("Export Excel", "एक्सेल डाउनलोड")}
              </Button>
            </a>
          </div>
        }
      />

      {pendingList.length > 0 && (
        <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs font-semibold text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
          {pendingList.map((pr) => (
            <div key={pr.attemptId}>
              <strong>{pr.testTitle}</strong> —{" "}
              {t(
                `your result is available now. Answer key & detailed solutions unlock automatically after ${pr.releaseAtLabel}.`,
                `आपका परिणाम तुरंत उपलब्ध है। उत्तर-कुंजी और विस्तृत हल ${pr.releaseAtLabel} के बाद स्वतः खुलेंगे।`
              )}
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <StatCard label={t("Score", "अंक")} value={`${r.totalMarks}/${r.maxMarks}`} sublabel={formatPercent(r.percentage)} tone="cobalt" />
        <StatCard label={t("All India Rank", "अखिल भारतीय रैंक")} value={`#${r.airRank ?? "—"}`} sublabel={`${r.percentile ?? 0} ${t("percentile", "पर्सेंटाइल")}`} icon={<Trophy className="h-5 w-5" />} tone="amber" />
        <StatCard label={t("Batch Rank", "बैच रैंक")} value={`#${r.batchRank ?? "—"}`} sublabel={`${detail.comparison.participants} ${t("participants", "प्रतिभागी")}`} tone="teal" />
        <StatCard label={t("Accuracy", "सटीकता")} value={formatPercent(r.accuracy)} sublabel={t(`${r.correctCount} right · ${r.incorrectCount} wrong`, `${r.correctCount} सही · ${r.incorrectCount} गलत`)} tone="emerald" />
        <StatCard label={t("Time Used", "लिया गया समय")} value={formatDuration(r.totalTimeSec)} sublabel={`${r.unattemptedCount} ${t("unattempted", "छोड़े गए")}`} icon={<Clock className="h-5 w-5" />} />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <h3 className="mb-3 text-sm font-bold">{t("Subject-wise Marks", "विषय-वार अंक")}</h3>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={subjChart}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="obtained" name={t("Obtained", "प्राप्तांक")} fill="#1E3A8A" radius={[6, 6, 0, 0]} />
                <Bar dataKey="max" name={t("Max Marks", "पूर्णांक")} fill="#CBD5E1" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-5">
          <h3 className="mb-3 text-sm font-bold">{t("Peer & Topper Benchmark", "बैच औसत व टॉपर तुलना")}</h3>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={compChart}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="score" name={t("Marks", "अंक")} fill="#0D9488" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Step-by-step solutions (strictly locked until exam end time) */}
      <Card className="mt-6 p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold">{t("Question-wise Review & Solutions", "प्रश्न-वार समीक्षा एवं विस्तृत हल")}</h2>
          {detail.solutionsReleased === false && (
            <Badge variant="amber">
              <Clock className="h-3 w-3" />{" "}
              {t(`Unlocks after ${detail.releaseAtLabel || "exam ends"}`, `${detail.releaseAtLabel || "परीक्षा समाप्त होने"} के बाद खुलेगा`)}
            </Badge>
          )}
        </div>
        {detail.solutionsReleased === false ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-6 text-center dark:border-amber-900 dark:bg-amber-950/25">
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300">
              <Clock className="h-5 w-5" />
            </div>
            <p className="mt-3 text-sm font-bold text-amber-950 dark:text-amber-100">
              {t("Answer Key & Solutions Locked Until Exam Ends", "परीक्षा समाप्त होने तक उत्तर-कुंजी व हल लॉक हैं")}
            </p>
            <p className="mx-auto mt-1 max-w-lg text-xs leading-relaxed text-amber-900/80 dark:text-amber-200/80">
              {t(
                `Your score, accuracy, and ranking are displayed immediately above. To keep the exam fair for all students, correct answers and step-by-step solutions will unlock automatically after ${detail.releaseAtLabel || "the exam time is over"}.`,
                `आपका स्कोर, सटीकता और रैंक ऊपर तुरंत दिखा दिया गया है। परीक्षा की निष्पक्षता बनाए रखने के लिए सही उत्तर और विस्तृत हल ${detail.releaseAtLabel || "परीक्षा समय समाप्त होने"} के बाद स्वतः खुलेंगे।`
              )}
            </p>
          </div>
        ) : (
        <div className="space-y-4">
          {detail.attempt.test.sections.flatMap((sec) => sec.questions).map((tq, idx) => {
            const q = tq.question;
            const a = ansMap.get(q.id);
            const status = !a || a.isCorrect === null ? "SKIP" : a.isCorrect ? "RIGHT" : "WRONG";
            return (
              <div key={q.id} className="rounded-xl border border-[var(--border)] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold">Q{idx + 1}.</span>
                    <Badge variant="neutral">{q.subject.name} · {q.chapter.name}</Badge>
                    <Badge variant={status === "RIGHT" ? "emerald" : status === "WRONG" ? "crimson" : "neutral"}>
                      {status === "RIGHT" ? <><CheckCircle2 className="h-3 w-3" /> {t("Correct", "सही")} (+{a?.marksAwarded})</> : status === "WRONG" ? <><XCircle className="h-3 w-3" /> {t("Incorrect", "गलत")} ({a?.marksAwarded})</> : <><MinusCircle className="h-3 w-3" /> {t("Unattempted", "छोड़ा गया")}</>}
                    </Badge>
                  </div>
                  <span className="text-[11px] font-mono text-[var(--fg-muted)]">{a?.timeSpentSec ?? 0}s</span>
                </div>
                <p className="mt-2 whitespace-pre-line text-sm font-medium text-[var(--fg)]"><MathText text={q.prompt} /></p>
                {q.imageUrl && (
                  <div className="mt-2">
                    <QuestionAttachment url={q.imageUrl} alt="Question attachment" />
                  </div>
                )}
                {q.type === "INTEGER" || q.type === "NUMERICAL" ? (
                  <p className="mt-2 text-xs">
                    {t("Your answer", "आपका उत्तर")}: <span className="font-mono font-bold">{a?.numericAnswer ?? "—"}</span> · {t("Correct", "सही उत्तर")}: <span className="font-mono font-bold text-emerald-600">{q.numericalAnswer}</span>
                  </p>
                ) : (
                  <div className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {q.options.map((o) => {
                      const picked = a?.selectedOptions.includes(o.label);
                      return (
                        <div
                          key={o.label}
                          className={`rounded-lg border px-3 py-1.5 text-xs ${
                            o.isCorrect
                              ? "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                              : picked
                              ? "border-red-300 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/40"
                              : "border-[var(--border)]"
                          }`}
                        >
                          <span className="font-mono font-bold">{o.label}.</span> <MathText text={o.text} />
                        </div>
                      );
                    })}
                  </div>
                )}
                {q.solution && (
                  <div className="mt-3 rounded-lg bg-[var(--surface-muted)]/60 p-3 text-xs leading-relaxed text-[var(--fg)]">
                    <span className="font-bold text-[#1E3A8A] dark:text-blue-300">{t("Solution", "हल")}: </span>
                    <MathText text={q.solution.solutionText} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
        )}
      </Card>
    </>
  );
}

export default function StudentResultsPage() {
  return (
    <AppShell>
      <Suspense fallback={<LoadingState />}>
        <ResultsInner />
      </Suspense>
    </AppShell>
  );
}
