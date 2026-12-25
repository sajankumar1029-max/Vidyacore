"use client";

import React, { useEffect, useState, useCallback, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  Clock,
  Flag,
  Maximize2,
  Minimize2,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  AlertTriangle,
  Save,
} from "lucide-react";
import { Badge, Button, Card, Input, LoadingState } from "@/components/ui";
import { formatDuration, questionTypeLabel, trackLabel } from "@/lib/utils";

interface CBTQuestion {
  id: string;
  type: string;
  difficulty: string;
  prompt: string;
  paragraphText?: string | null;
  matchPairs?: Array<{ left: string; right: string }> | null;
  positiveMarks: number;
  negativeMarks: number;
  subject: { name: string };
  chapter: { name: string };
  options: Array<{ id: string; label: string; text: string }>;
}

interface CBTSection {
  id: string;
  name: string;
  questions: Array<{ questionId: string; positiveMarks: number; negativeMarks: number; question: CBTQuestion }>;
}

interface CBTTest {
  id: string;
  title: string;
  examTrack: string;
  durationMinutes: number;
  totalMarks: number;
  instructions: string | null;
  sections: CBTSection[];
}

interface AnswerState {
  selectedOptions: string[];
  numericAnswer: string;
  markedForReview: boolean;
  timeSpentSec: number;
  visited: boolean;
}

export default function CBTExamPage() {
  const params = useParams<{ testId: string }>();
  const router = useRouter();
  const [phase, setPhase] = useState<"loading" | "instructions" | "exam" | "submitting">("loading");
  const [test, setTest] = useState<CBTTest | null>(null);
  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [activeSecIdx, setActiveSecIdx] = useState(0);
  const [activeQIdx, setActiveQIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, AnswerState>>({});
  const [remainingSec, setRemainingSec] = useState(1800);
  const [savedLabel, setSavedLabel] = useState<string>("Synced");
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [tabWarnings, setTabWarnings] = useState(0);
  const [agree, setAgree] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submittedRef = useRef(false);

  useEffect(() => {
    fetch(`/api/tests/${params.testId}/start`, { method: "POST" })
      .then(async (res) => {
        const d = await res.json();
        if (!res.ok) {
          setError(d.error || "Unable to open examination.");
          return;
        }
        if (d.attempt.status === "EVALUATED") {
          router.replace(`/student/results?attemptId=${d.attempt.id}`);
          return;
        }
        setTest(d.test);
        setAttemptId(d.attempt.id);
        const exp = new Date(d.attempt.expiresAt).getTime();
        setRemainingSec(Math.max(10, Math.round((exp - Date.now()) / 1000)));
        const initAns: Record<string, AnswerState> = {};
        for (const a of d.attempt.answers || []) {
          initAns[a.questionId] = {
            selectedOptions: a.selectedOptions || [],
            numericAnswer: a.numericAnswer !== null && a.numericAnswer !== undefined ? String(a.numericAnswer) : "",
            markedForReview: !!a.markedForReview,
            timeSpentSec: a.timeSpentSec || 0,
            visited: true,
          };
        }
        setAnswers(initAns);
        setTabWarnings(d.attempt.tabSwitchCount || 0);
        setPhase("instructions");
      })
      .catch(() => setError("Network error starting exam."));
  }, [params.testId, router]);

  const submitExam = useCallback(
    async (auto = false) => {
      if (!attemptId || submittedRef.current) return;
      submittedRef.current = true;
      setPhase("submitting");
      try {
        const res = await fetch(`/api/attempts/${attemptId}/submit`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ autoSubmitted: auto }),
        });
        if (res.ok) {
          router.replace(`/student/results?attemptId=${attemptId}`);
        } else {
          submittedRef.current = false;
          setPhase("exam");
          setError("Submission failed. Please retry.");
        }
      } catch {
        submittedRef.current = false;
        setPhase("exam");
        setError("Connection interrupted. Please retry submit.");
      }
    },
    [attemptId, router]
  );

  // Countdown Timer + per-question time tracker
  useEffect(() => {
    if (phase !== "exam") return;
    const timer = setInterval(() => {
      setRemainingSec((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          submitExam(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [phase, submitExam]);

  // Tab switch awareness
  useEffect(() => {
    if (phase !== "exam") return;
    const onVis = () => {
      if (document.hidden) setTabWarnings((w) => w + 1);
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [phase]);

  const saveAnswerRemote = async (questionId: string, state: AnswerState) => {
    if (!attemptId) return;
    setSavedLabel("Saving…");
    try {
      await fetch(`/api/attempts/${attemptId}/answer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          questionId,
          selectedOptions: state.selectedOptions,
          numericAnswer: state.numericAnswer.trim() === "" ? null : Number(state.numericAnswer),
          markedForReview: state.markedForReview,
          timeSpentSec: state.timeSpentSec + 5,
        }),
      });
      setSavedLabel("Auto-saved");
    } catch {
      setSavedLabel("Retry on next save");
    }
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().then(() => setIsFullscreen(true)).catch(() => {});
    } else {
      document.exitFullscreen?.().then(() => setIsFullscreen(false)).catch(() => {});
    }
  };

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] p-6">
        <Card className="max-w-md p-6 text-center">
          <AlertTriangle className="mx-auto h-8 w-8 text-red-600" />
          <p className="mt-3 text-sm font-semibold">{error}</p>
          <Button className="mt-4" onClick={() => router.push("/student/tests")}>Back to Test Series</Button>
        </Card>
      </div>
    );
  }

  if (phase === "loading" || !test) {
    return <div className="min-h-screen bg-[var(--bg)] p-8"><LoadingState label="Preparing secure examination room…" /></div>;
  }

  if (phase === "submitting") {
    return <div className="min-h-screen bg-[var(--bg)] p-8"><LoadingState label="Evaluating responses & calculating All India Rank…" /></div>;
  }

  const sections = test.sections;
  const curSection = sections[activeSecIdx];
  const curTQ = curSection?.questions[activeQIdx];
  const curQ = curTQ?.question;

  if (phase === "instructions") {
    const totalQ = sections.reduce((s, sec) => s + sec.questions.length, 0);
    return (
      <div className="min-h-screen bg-[var(--bg)] p-6 sm:p-10">
        <Card className="mx-auto max-w-3xl p-8">
          <Badge variant="cobalt">{trackLabel(test.examTrack)} · Computer-Based Test</Badge>
          <h1 className="mt-3 font-display text-2xl font-bold text-[var(--fg)]">{test.title}</h1>
          <div className="mt-4 grid grid-cols-3 gap-3 text-center">
            <div className="rounded-xl bg-[var(--surface-muted)] p-3">
              <p className="text-[11px] uppercase text-[var(--fg-muted)]">Duration</p>
              <p className="mt-1 font-mono text-lg font-bold">{test.durationMinutes} min</p>
            </div>
            <div className="rounded-xl bg-[var(--surface-muted)] p-3">
              <p className="text-[11px] uppercase text-[var(--fg-muted)]">Questions</p>
              <p className="mt-1 font-mono text-lg font-bold">{totalQ}</p>
            </div>
            <div className="rounded-xl bg-[var(--surface-muted)] p-3">
              <p className="text-[11px] uppercase text-[var(--fg-muted)]">Total Marks</p>
              <p className="mt-1 font-mono text-lg font-bold">{test.totalMarks}</p>
            </div>
          </div>

          <div className="mt-6 space-y-2 text-sm text-[var(--fg-muted)]">
            <h2 className="font-bold text-[var(--fg)]">General Instructions</h2>
            <p>1. {test.instructions || "Standard negative marking applies to MCQ items."}</p>
            <p>2. Every selection is automatically saved to the server. In case of interruption, reopen the test to resume.</p>
            <p>3. Question palette colors: <span className="font-semibold text-emerald-600">Green</span> = Answered, <span className="font-semibold text-amber-600">Amber</span> = Marked for Review, <span className="font-semibold text-slate-500">Slate</span> = Unanswered.</p>
            <p>4. The examination submits automatically when the countdown timer reaches <span className="font-mono font-bold">00:00</span>.</p>
          </div>

          <label className="mt-6 flex cursor-pointer items-center gap-3 rounded-xl border border-[var(--border)] p-3.5 text-sm">
            <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="h-4 w-4 accent-[#1E3A8A]" />
            <span>I have read and understood all examination rules and marking schemes.</span>
          </label>

          <div className="mt-6 flex justify-between gap-3">
            <Button variant="outline" onClick={() => router.push("/student/tests")}>Cancel</Button>
            <Button size="lg" disabled={!agree} onClick={() => setPhase("exam")}>
              Begin Examination
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  const state: AnswerState = answers[curQ.id] ?? {
    selectedOptions: [],
    numericAnswer: "",
    markedForReview: false,
    timeSpentSec: 0,
    visited: true,
  };

  const updateCurrent = (patch: Partial<AnswerState>, sync = true) => {
    const next = { ...state, ...patch, visited: true };
    setAnswers((prev) => ({ ...prev, [curQ.id]: next }));
    if (sync) saveAnswerRemote(curQ.id, next);
  };

  const handleOptionToggle = (label: string) => {
    if (curQ.type === "MULTIPLE_CHOICE") {
      const exists = state.selectedOptions.includes(label);
      const nextOpts = exists
        ? state.selectedOptions.filter((l) => l !== label)
        : [...state.selectedOptions, label];
      updateCurrent({ selectedOptions: nextOpts });
    } else {
      updateCurrent({ selectedOptions: [label] });
    }
  };

  const goNext = () => {
    if (activeQIdx < curSection.questions.length - 1) {
      setActiveQIdx(activeQIdx + 1);
    } else if (activeSecIdx < sections.length - 1) {
      setActiveSecIdx(activeSecIdx + 1);
      setActiveQIdx(0);
    }
  };

  const goPrev = () => {
    if (activeQIdx > 0) {
      setActiveQIdx(activeQIdx - 1);
    } else if (activeSecIdx > 0) {
      const prevSec = sections[activeSecIdx - 1];
      setActiveSecIdx(activeSecIdx - 1);
      setActiveQIdx(prevSec.questions.length - 1);
    }
  };

  const answeredCount = Object.values(answers).filter((a) => a.selectedOptions.length > 0 || a.numericAnswer.trim() !== "").length;
  const reviewCount = Object.values(answers).filter((a) => a.markedForReview).length;
  const isNumeric = curQ.type === "INTEGER" || curQ.type === "NUMERICAL";

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg)]">
      {/* Exam Top Bar */}
      <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--surface)] px-4 py-3 shadow-xs lg:px-6">
        <div className="min-w-0">
          <p className="truncate font-display text-sm font-bold text-[var(--fg)]">{test.title}</p>
          <div className="flex items-center gap-3 text-[11px] text-[var(--fg-muted)]">
            <span className="flex items-center gap-1 text-emerald-600"><Save className="h-3 w-3" /> {savedLabel}</span>
            {tabWarnings > 0 && <span className="text-amber-600 font-semibold">Tab switches: {tabWarnings}</span>}
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div
            className={`flex items-center gap-2 rounded-xl px-3.5 py-1.5 font-mono text-base font-bold tabular-nums ${
              remainingSec < 60
                ? "bg-red-100 text-red-700 animate-pulse"
                : remainingSec < 300
                ? "bg-amber-100 text-amber-800"
                : "bg-[#1E3A8A]/10 text-[#1E3A8A] dark:bg-blue-950 dark:text-blue-300"
            }`}
          >
            <Clock className="h-4 w-4" />
            {formatDuration(remainingSec)}
          </div>
          <Button variant="outline" size="sm" onClick={toggleFullscreen}>
            {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </Button>
          <Button
            variant="danger"
            size="sm"
            onClick={() => {
              if (confirm(`Submit test now? You have answered ${answeredCount} questions.`)) {
                submitExam(false);
              }
            }}
          >
            Submit Test
          </Button>
        </div>
      </header>

      {/* Section Tabs */}
      <div className="flex gap-2 overflow-x-auto border-b border-[var(--border)] bg-[var(--surface)] px-4 py-2 lg:px-6">
        {sections.map((sec, idx) => (
          <button
            key={sec.id}
            onClick={() => { setActiveSecIdx(idx); setActiveQIdx(0); }}
            className={`cursor-pointer whitespace-nowrap rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              idx === activeSecIdx ? "bg-[#1E3A8A] text-white" : "bg-[var(--surface-muted)] text-[var(--fg-muted)] hover:text-[var(--fg)]"
            }`}
          >
            {sec.name} ({sec.questions.length})
          </button>
        ))}
      </div>

      {/* Main Split Workspace */}
      <div className="mx-auto grid w-full max-w-[1440px] flex-1 grid-cols-1 gap-6 p-4 lg:grid-cols-12 lg:p-6">
        {/* Question Card */}
        <Card className="flex flex-col p-6 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-sm font-bold text-[#1E3A8A] dark:text-blue-400">
                Question {activeQIdx + 1} of {curSection.questions.length}
              </span>
              <Badge variant="neutral">{questionTypeLabel(curQ.type)}</Badge>
              <Badge variant={curQ.difficulty === "HARD" ? "crimson" : curQ.difficulty === "MEDIUM" ? "amber" : "emerald"}>
                {curQ.difficulty}
              </Badge>
            </div>
            <div className="text-xs font-semibold tabular-nums">
              <span className="text-emerald-600">+{curTQ.positiveMarks}</span>
              <span className="mx-1.5 text-slate-300">|</span>
              <span className="text-red-600">-{curTQ.negativeMarks}</span>
            </div>
          </div>

          <div className="flex-1 py-5">
            {curQ.paragraphText && (
              <div className="mb-4 rounded-xl border border-blue-200 bg-blue-50/50 p-4 text-sm leading-relaxed text-[var(--fg)] dark:border-blue-900 dark:bg-blue-950/30">
                <p className="mb-1 text-[11px] font-bold uppercase tracking-wider text-blue-700 dark:text-blue-300">Comprehension Passage</p>
                {curQ.paragraphText}
              </div>
            )}

            <p className="whitespace-pre-line text-base font-medium leading-relaxed text-[var(--fg)]">
              {curQ.prompt}
            </p>

            {Array.isArray(curQ.matchPairs) && curQ.matchPairs.length > 0 && (
              <div className="mt-4 overflow-hidden rounded-xl border border-[var(--border)]">
                <table className="w-full text-left text-sm">
                  <thead className="bg-[var(--surface-muted)] text-xs uppercase text-[var(--fg-muted)]">
                    <tr><th className="px-4 py-2">Column I</th><th className="px-4 py-2">Column II</th></tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {curQ.matchPairs.map((pair, i) => (
                      <tr key={i}>
                        <td className="px-4 py-2 font-medium">{pair.left}</td>
                        <td className="px-4 py-2">{pair.right}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="mt-6">
              {isNumeric ? (
                <div className="max-w-xs">
                  <label className="mb-2 block text-xs font-semibold text-[var(--fg-muted)]">
                    Enter {curQ.type === "INTEGER" ? "Integer" : "Numerical"} Answer
                  </label>
                  <Input
                    type="number"
                    step="any"
                    placeholder="Type value…"
                    value={state.numericAnswer}
                    onChange={(e) => updateCurrent({ numericAnswer: e.target.value }, false)}
                    onBlur={() => saveAnswerRemote(curQ.id, state)}
                    className="font-mono text-lg font-bold"
                  />
                  <Button size="sm" variant="secondary" className="mt-2" onClick={() => saveAnswerRemote(curQ.id, state)}>
                    Save Value
                  </Button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {curQ.options.map((opt) => {
                    const selected = state.selectedOptions.includes(opt.label);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => handleOptionToggle(opt.label)}
                        className={`flex w-full cursor-pointer items-center gap-3.5 rounded-xl border p-3.5 text-left text-sm transition-all ${
                          selected
                            ? "border-[#1E3A8A] bg-blue-50/80 font-medium text-[#1E3A8A] dark:border-blue-500 dark:bg-blue-950/50 dark:text-blue-200"
                            : "border-[var(--border)] bg-[var(--surface)] hover:border-slate-300 hover:bg-[var(--surface-muted)]/40"
                        }`}
                      >
                        <span
                          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg font-mono text-xs font-bold ${
                            selected ? "bg-[#1E3A8A] text-white dark:bg-blue-600" : "bg-[var(--surface-muted)] text-[var(--fg-muted)]"
                          }`}
                        >
                          {opt.label}
                        </span>
                        <span>{opt.text}</span>
                        {selected && <CheckCircle2 className="ml-auto h-4 w-4 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-4">
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => updateCurrent({ markedForReview: !state.markedForReview })}>
                <Flag className="h-3.5 w-3.5" /> {state.markedForReview ? "Unmark Review" : "Mark for Review"}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => updateCurrent({ selectedOptions: [], numericAnswer: "" })}>
                Clear Response
              </Button>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={goPrev} disabled={activeSecIdx === 0 && activeQIdx === 0}>
                <ChevronLeft className="h-4 w-4" /> Prev
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  saveAnswerRemote(curQ.id, state);
                  goNext();
                }}
              >
                Save &amp; Next <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </Card>

        {/* Right Question Palette */}
        <Card className="p-5 lg:col-span-4">
          <h3 className="text-sm font-bold text-[var(--fg)]">Question Palette</h3>
          <div className="mt-3 grid grid-cols-3 gap-2 text-center text-[11px]">
            <div className="rounded-lg bg-emerald-50 p-2 font-semibold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
              {answeredCount} Answered
            </div>
            <div className="rounded-lg bg-amber-50 p-2 font-semibold text-amber-700 dark:bg-amber-950/40 dark:text-amber-300">
              {reviewCount} Review
            </div>
            <div className="rounded-lg bg-[var(--surface-muted)] p-2 font-semibold text-[var(--fg-muted)]">
              {sections.reduce((s, x) => s + x.questions.length, 0) - answeredCount} Left
            </div>
          </div>

          <div className="mt-5 grid grid-cols-5 gap-2">
            {curSection.questions.map((tq, idx) => {
              const a = answers[tq.question.id];
              const isAnswered = a && (a.selectedOptions.length > 0 || a.numericAnswer.trim() !== "");
              const isReview = a?.markedForReview;
              const isCurrent = idx === activeQIdx;
              return (
                <button
                  key={tq.question.id}
                  onClick={() => setActiveQIdx(idx)}
                  className={`flex h-10 cursor-pointer items-center justify-center rounded-xl font-mono text-xs font-bold transition-all ${
                    isCurrent ? "ring-2 ring-[#1E3A8A] ring-offset-2 dark:ring-blue-400" : ""
                  } ${
                    isReview
                      ? "bg-amber-500 text-white"
                      : isAnswered
                      ? "bg-emerald-600 text-white"
                      : "bg-[var(--surface-muted)] text-[var(--fg)] hover:bg-slate-200"
                  }`}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>

          <div className="mt-6 border-t border-[var(--border)] pt-4">
            <p className="text-xs text-[var(--fg-muted)]">
              Ready to finish? Click below to evaluate immediately and generate your AIR &amp; chapter diagnostics.
            </p>
            <Button
              className="mt-3 w-full"
              onClick={() => {
                if (confirm("Submit examination and view results?")) submitExam(false);
              }}
            >
              Finish &amp; Submit Exam
            </Button>
          </div>
        </Card>
      </div>
    </div>
  );
}
