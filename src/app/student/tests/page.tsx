"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Clock, FileCheck2, Trophy, ArrowRight, BarChart3 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { Badge, Button, Card, EmptyState, LoadingState, PageHeader } from "@/components/ui";
import { trackLabel } from "@/lib/utils";

interface TestItem {
  id: string;
  title: string;
  code: string;
  description: string | null;
  examTrack: string;
  category: string;
  durationMinutes: number;
  totalMarks: number;
  isAllIndia: boolean;
  sections: Array<{ id: string; name: string; _count: { questions: number } }>;
  _count: { attempts: number };
  attempts?: Array<{
    id: string;
    status: string;
    result?: { totalMarks: number; maxMarks: number; percentage: number; airRank: number | null; batchRank: number | null; accuracy: number } | null;
  }>;
}

export default function StudentTestsPage() {
  const [tests, setTests] = useState<TestItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [track, setTrack] = useState("ALL");

  useEffect(() => {
    setLoading(true);
    fetch(`/api/tests?track=${track}`)
      .then((r) => r.json())
      .then((d) => setTests(d.tests || []))
      .finally(() => setLoading(false));
  }, [track]);

  return (
    <AppShell>
      <PageHeader
        title="Online Test Series & CBT Center"
        description="Attempt JEE Main, JEE Advanced, NEET, and All India Mock Examinations with instant AIR calculation."
        actions={
          <div className="flex flex-wrap gap-1.5 rounded-xl bg-[var(--surface-muted)] p-1">
            {["ALL", "JEE_MAIN", "JEE_ADVANCED", "NEET", "CBSE"].map((t) => (
              <button
                key={t}
                onClick={() => setTrack(t)}
                className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  track === t ? "bg-[var(--surface)] text-[var(--fg)] shadow-xs" : "text-[var(--fg-muted)]"
                }`}
              >
                {t === "ALL" ? "All Tracks" : trackLabel(t)}
              </button>
            ))}
          </div>
        }
      />

      {loading ? (
        <LoadingState label="Loading test series…" />
      ) : tests.length === 0 ? (
        <EmptyState
          icon={<FileCheck2 className="h-5 w-5" />}
          title="No tests found for this track"
          description="Try switching exam tracks or ask your batch coordinator for scheduled exams."
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
          {tests.map((test) => {
            const qCount = test.sections.reduce((s, sec) => s + sec._count.questions, 0);
            const attempt = test.attempts?.[0];
            const res = attempt?.result;
            return (
              <Card key={test.id} className="flex flex-col p-5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    <Badge variant="cobalt">{trackLabel(test.examTrack)}</Badge>
                    {test.isAllIndia && <Badge variant="amber"><Trophy className="h-3 w-3" /> All India</Badge>}
                  </div>
                  <span className="font-mono text-[10px] text-[var(--fg-muted)]">{test.code}</span>
                </div>

                <h3 className="mt-3 text-base font-bold text-[var(--fg)]">{test.title}</h3>
                <p className="mt-1 line-clamp-2 text-xs text-[var(--fg-muted)]">
                  {test.description || "Structured computer-based mock exam with negative marking and step-by-step solutions."}
                </p>

                <div className="mt-4 flex flex-wrap gap-3 text-xs text-[var(--fg-muted)]">
                  <span className="flex items-center gap-1"><Clock className="h-3.5 w-3.5" /> {test.durationMinutes} min</span>
                  <span>{qCount} Questions</span>
                  <span>{test.totalMarks} Marks</span>
                </div>

                {res && (
                  <div className="mt-4 rounded-xl bg-emerald-50/70 p-3 text-xs dark:bg-emerald-950/30">
                    <div className="flex justify-between font-semibold text-emerald-800 dark:text-emerald-300">
                      <span>Score: {res.totalMarks}/{res.maxMarks} ({res.percentage}%)</span>
                      <span>AIR #{res.airRank ?? "—"}</span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-emerald-700/80 dark:text-emerald-400">
                      Accuracy {res.accuracy}% · Batch Rank #{res.batchRank ?? "—"}
                    </p>
                  </div>
                )}

                <div className="mt-auto pt-4">
                  {attempt && attempt.status === "EVALUATED" ? (
                    <div className="flex gap-2">
                      <Link href={`/student/results?attemptId=${attempt.id}`} className="flex-1">
                        <Button variant="outline" className="w-full">
                          <BarChart3 className="h-4 w-4" /> Analysis &amp; Solutions
                        </Button>
                      </Link>
                    </div>
                  ) : (
                    <Link href={`/student/exam/${test.id}`}>
                      <Button className="w-full">
                        {attempt ? "Resume Exam" : "Start CBT Exam"} <ArrowRight className="h-4 w-4" />
                      </Button>
                    </Link>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </AppShell>
  );
}
