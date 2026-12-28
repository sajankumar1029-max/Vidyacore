"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Clock, FileCheck2, Trophy, ArrowRight, BarChart3 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageContext";
import { Badge, Button, Card, EmptyState, LoadingState, PageHeader } from "@/components/ui";
import { localizeMediumBadge, localizeTrack } from "@/lib/i18n";
import { isJeeTrack, isNeetTrack } from "@/lib/exam-tracks";

interface TestItem {
  id: string;
  title: string;
  code: string;
  description: string | null;
  examTrack: string;
  category: string;
  medium?: string;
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

function StudentTestsInner() {
  const { lang, t } = useLang();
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

  const renderCard = (test: TestItem) => {
    const qCount = test.sections.reduce((s, sec) => s + sec._count.questions, 0);
    const attempt = test.attempts?.[0];
    const res = attempt?.result;
    return (
      <Card key={test.id} className="flex flex-col p-5">
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            <Badge variant="cobalt">{localizeTrack(test.examTrack, lang)}</Badge>
            {test.medium && (
              <Badge variant={test.medium === "HINDI" ? "amber" : "teal"}>
                {localizeMediumBadge(test.medium, lang)}
              </Badge>
            )}
            {test.isAllIndia && <Badge variant="amber"><Trophy className="h-3 w-3" /> {t("All India", "अखिल भारतीय")}</Badge>}
          </div>
          <span className="font-mono text-[10px] text-[var(--fg-muted)]">{test.code}</span>
        </div>

        <h3 className="mt-3 text-base font-bold text-[var(--fg)]">{test.title}</h3>
        <p className="mt-1 line-clamp-2 text-xs text-[var(--fg-muted)]">
          {test.description || t("Structured computer-based mock exam with negative marking and step-by-step solutions.", "नकारात्मक अंकन और विस्तृत हल के साथ कंप्यूटर आधारित ऑनलाइन मॉक परीक्षा।")}
        </p>

        <div className="mt-4 flex flex-wrap gap-3 text-xs text-[var(--fg-muted)]">
          <span className="flex items-center gap-1"><Clock className="h-3.5 w-3.5" /> {test.durationMinutes} {t("min", "मिनट")}</span>
          <span>{qCount} {t("Questions", "प्रश्न")}</span>
          <span>{test.totalMarks} {t("Marks", "अंक")}</span>
        </div>

        {res && (
          <div className="mt-4 rounded-xl bg-emerald-50/70 p-3 text-xs dark:bg-emerald-950/30">
            <div className="flex justify-between font-semibold text-emerald-800 dark:text-emerald-300">
              <span>{t("Score", "अंक")}: {res.totalMarks}/{res.maxMarks} ({res.percentage}%)</span>
              <span>AIR #{res.airRank ?? "—"}</span>
            </div>
            <p className="mt-0.5 text-[11px] text-emerald-700/80 dark:text-emerald-400">
              {t("Accuracy", "सटीकता")} {res.accuracy}% · {t("Batch Rank", "बैच रैंक")} #{res.batchRank ?? "—"}
            </p>
          </div>
        )}

        <div className="mt-auto pt-4">
          {attempt && attempt.status === "EVALUATED" ? (
            <div className="flex gap-2">
              <Link href={`/student/results?attemptId=${attempt.id}`} className="flex-1">
                <Button variant="outline" className="w-full">
                  <BarChart3 className="h-4 w-4" /> {t("Analysis & Solutions", "विश्लेषण एवं हल")}
                </Button>
              </Link>
            </div>
          ) : (
            <Link href={`/student/exam/${test.id}`}>
              <Button className="w-full">
                {attempt ? t("Resume Exam", "परीक्षा जारी रखें") : t("Start CBT Exam", "परीक्षा शुरू करें")} <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
          )}
        </div>
      </Card>
    );
  };

  const jeeTests = tests.filter((x) => isJeeTrack(x.examTrack));
  const neetTests = tests.filter((x) => isNeetTrack(x.examTrack));
  const otherTests = tests.filter((x) => !isJeeTrack(x.examTrack) && !isNeetTrack(x.examTrack));

  return (
    <>
      <PageHeader
        title={t("Online Test Series & CBT Center", "ऑनलाइन टेस्ट सीरीज़ एवं परीक्षा केंद्र")}
        description={t(
          "Separate JEE (Physics, Chemistry, Mathematics) and NEET (Physics, Chemistry, Biology) test series with instant AIR calculation.",
          "अलग-अलग JEE (भौतिकी, रसायन, गणित) और NEET (भौतिकी, रसायन, जीव विज्ञान) टेस्ट सीरीज़।"
        )}
        actions={
          <div className="flex flex-wrap gap-1.5 rounded-xl bg-[var(--surface-muted)] p-1">
            {["ALL", "JEE", "JEE_MAIN", "JEE_ADVANCED", "NEET", "CBSE"].map((tr) => (
              <button
                key={tr}
                onClick={() => setTrack(tr)}
                className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  track === tr ? "bg-[var(--surface)] text-[var(--fg)] shadow-xs" : "text-[var(--fg-muted)]"
                }`}
              >
                {tr === "ALL" ? t("All Tracks", "सभी") : tr === "JEE" ? "JEE" : localizeTrack(tr, lang)}
              </button>
            ))}
          </div>
        }
      />

      {loading ? (
        <LoadingState label={t("Loading test series…", "टेस्ट सीरीज़ लोड हो रही है…")} />
      ) : tests.length === 0 ? (
        <EmptyState
          icon={<FileCheck2 className="h-5 w-5" />}
          title={t("No tests found for this track", "इस श्रेणी में कोई परीक्षा उपलब्ध नहीं है")}
          description={t(
            "Try switching exam tracks or ask your batch coordinator for scheduled exams.",
            "अन्य श्रेणी चुनें या अपने शिक्षक से आगामी परीक्षा की जानकारी लें।"
          )}
        />
      ) : track === "ALL" ? (
        <div className="space-y-8">
          {jeeTests.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between border-b border-[var(--border)] pb-2">
                <h2 className="font-display text-base font-bold text-[#1E3A8A] dark:text-blue-300">
                  {t("JEE Section — Physics · Chemistry · Mathematics", "JEE अनुभाग — भौतिकी · रसायन · गणित")}
                </h2>
                <Badge variant="cobalt">{jeeTests.length}</Badge>
              </div>
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
                {jeeTests.map(renderCard)}
              </div>
            </section>
          )}
          {neetTests.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between border-b border-[var(--border)] pb-2">
                <h2 className="font-display text-base font-bold text-emerald-700 dark:text-emerald-300">
                  {t("NEET Section — Physics · Chemistry · Biology", "NEET अनुभाग — भौतिकी · रसायन · जीव विज्ञान")}
                </h2>
                <Badge variant="emerald">{neetTests.length}</Badge>
              </div>
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
                {neetTests.map(renderCard)}
              </div>
            </section>
          )}
          {otherTests.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between border-b border-[var(--border)] pb-2">
                <h2 className="font-display text-base font-bold text-[var(--fg)]">
                  {t("CBSE / Foundation & Other Exams", "CBSE / बोर्ड व अन्य परीक्षाएँ")}
                </h2>
                <Badge variant="neutral">{otherTests.length}</Badge>
              </div>
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
                {otherTests.map(renderCard)}
              </div>
            </section>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
          {tests.map(renderCard)}
        </div>
      )}
    </>
  );
}

export default function StudentTestsPage() {
  return (
    <AppShell>
      <StudentTestsInner />
    </AppShell>
  );
}
