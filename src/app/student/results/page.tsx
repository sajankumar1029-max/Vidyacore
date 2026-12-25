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
import { Badge, Button, Card, EmptyState, LoadingState, PageHeader, StatCard } from "@/components/ui";
import { formatDuration, formatPercent } from "@/lib/utils";

function ResultsInner() {
  const sp = useSearchParams();
  const attemptIdParam = sp.get("attemptId");
  const [recentResults, setRecentResults] = useState<Array<{ attemptId: string; test: { title: string }; totalMarks: number; maxMarks: number; percentage: number; airRank: number | null }>>([]);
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
  } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/student/dashboard")
      .then((r) => r.json())
      .then((d) => {
        const list = d.recentResults || [];
        setRecentResults(list);
        if (!activeAttemptId && list.length > 0) {
          setActiveAttemptId(list[0].attemptId);
        } else if (list.length === 0) {
          setLoading(false);
        }
      });
  }, [activeAttemptId]);

  useEffect(() => {
    if (!activeAttemptId) return;
    setLoading(true);
    fetch(`/api/attempts/${activeAttemptId}/result`)
      .then((r) => r.json())
      .then((d) => {
        if (d.attempt) setDetail(d);
      })
      .finally(() => setLoading(false));
  }, [activeAttemptId]);

  if (loading) return <LoadingState label="Generating detailed test analytics…" />;
  if (!detail) {
    return (
      <EmptyState
        title="No evaluated test attempts yet"
        description="Launch a mock test from the Test Series center to unlock AIR rankings and solutions."
        action={<Link href="/student/tests"><Button>Browse Tests</Button></Link>}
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
    { label: "Your Score", score: r.totalMarks },
    { label: "Batch Avg", score: detail.comparison.batchAverage },
    { label: "Topper", score: detail.comparison.topperScore },
  ];

  return (
    <>
      <PageHeader
        title="Test Result & Detailed Solutions"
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
                <Download className="h-4 w-4" /> Export Excel
              </Button>
            </a>
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <StatCard label="Score" value={`${r.totalMarks}/${r.maxMarks}`} sublabel={formatPercent(r.percentage)} tone="cobalt" />
        <StatCard label="All India Rank" value={`#${r.airRank ?? "—"}`} sublabel={`${r.percentile ?? 0} percentile`} icon={<Trophy className="h-5 w-5" />} tone="amber" />
        <StatCard label="Batch Rank" value={`#${r.batchRank ?? "—"}`} sublabel={`${detail.comparison.participants} participants`} tone="teal" />
        <StatCard label="Accuracy" value={formatPercent(r.accuracy)} sublabel={`${r.correctCount} right · ${r.incorrectCount} wrong`} tone="emerald" />
        <StatCard label="Time Used" value={formatDuration(r.totalTimeSec)} sublabel={`${r.unattemptedCount} unattempted`} icon={<Clock className="h-5 w-5" />} />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <h3 className="mb-3 text-sm font-bold">Subject-wise Marks</h3>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={subjChart}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="obtained" name="Obtained" fill="#1E3A8A" radius={[6, 6, 0, 0]} />
                <Bar dataKey="max" name="Max Marks" fill="#CBD5E1" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-5">
          <h3 className="mb-3 text-sm font-bold">Peer &amp; Topper Benchmark</h3>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={compChart}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="score" name="Marks" fill="#0D9488" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Step-by-step solutions */}
      <Card className="mt-6 p-5">
        <h2 className="mb-4 text-base font-bold">Question-wise Review &amp; Solutions</h2>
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
                      {status === "RIGHT" ? <><CheckCircle2 className="h-3 w-3" /> Correct (+{a?.marksAwarded})</> : status === "WRONG" ? <><XCircle className="h-3 w-3" /> Incorrect ({a?.marksAwarded})</> : <><MinusCircle className="h-3 w-3" /> Unattempted</>}
                    </Badge>
                  </div>
                  <span className="text-[11px] font-mono text-[var(--fg-muted)]">{a?.timeSpentSec ?? 0}s spent</span>
                </div>
                <p className="mt-2 whitespace-pre-line text-sm font-medium text-[var(--fg)]">{q.prompt}</p>
                {q.type === "INTEGER" || q.type === "NUMERICAL" ? (
                  <p className="mt-2 text-xs">
                    Your answer: <span className="font-mono font-bold">{a?.numericAnswer ?? "—"}</span> · Correct: <span className="font-mono font-bold text-emerald-600">{q.numericalAnswer}</span>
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
                          <span className="font-mono font-bold">{o.label}.</span> {o.text}
                        </div>
                      );
                    })}
                  </div>
                )}
                {q.solution && (
                  <div className="mt-3 rounded-lg bg-[var(--surface-muted)]/60 p-3 text-xs leading-relaxed text-[var(--fg)]">
                    <span className="font-bold text-[#1E3A8A] dark:text-blue-300">Solution: </span>
                    {q.solution.solutionText}
                  </div>
                )}
              </div>
            );
          })}
        </div>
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
