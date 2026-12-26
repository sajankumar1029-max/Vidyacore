"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Video, FileCheck2, PenTool, Languages, ArrowRight, ClipboardList } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { Badge, Button, Card, EmptyState, LoadingState, PageHeader } from "@/components/ui";
import { shortDate, shortDateTime } from "@/lib/utils";

interface HindiData {
  batches: Array<{ id: string; name: string; code: string; classLevel?: { level: number } | null }>;
  liveClasses: Array<{ id: string; title: string; description: string | null; scheduledAt: string; durationMin: number; status: string; meetingUrl: string | null; batch: { name: string; code: string }; subject: { name: string }; teacher: { user: { fullName: string } } }>;
  tests: Array<{ id: string; title: string; code: string; description: string | null; durationMinutes: number; totalMarks: number; sections: Array<{ _count: { questions: number } }>; attempts?: Array<{ id: string; status: string }> }>;
  homeworks: Array<{ id: string; title: string; description: string; dueDate: string; maxMarks: number; batch?: { name: string; code: string } | null; subject: { name: string }; teacher: { user: { fullName: string } }; submissions: Array<{ id: string; status: string; marksAwarded: number | null; student: { user: { fullName: string } } }> }>;
  questions: Array<{ id: string; prompt: string; classLabel: string | null; type: string; difficulty: string; subject: { name: string } }>;
}

export default function HindiMediumPage() {
  const [data, setData] = useState<HindiData | null>(null);
  const [loading, setLoading] = useState(true);
  const [lang, setLang] = useState<"HI" | "EN">("HI");
  const [clsFilter, setClsFilter] = useState<"ALL" | "10" | "12">("ALL");

  useEffect(() => {
    fetch("/api/hindi-medium")
      .then((r) => r.json())
      .then(setData)
      .finally(() => setLoading(false));
  }, []);

  const matchClass = (text?: string | null) => {
    if (clsFilter === "ALL") return true;
    const t = (text || "").toLowerCase();
    return clsFilter === "10" ? t.includes("10") : t.includes("12");
  };

  const t = (hi: string, en: string) => (lang === "HI" ? hi : en);

  return (
    <AppShell>
      <PageHeader
        title={t("हिंदी माध्यम पोर्टल (कक्षा 10 एवं 12)", "Hindi Medium Portal (Classes 10 & 12)")}
        description={t(
          "कक्षा 10 और कक्षा 12 के विद्यार्थियों के लिए हिंदी माध्यम लाइव कक्षाएँ, ऑनलाइन परीक्षाएँ और हस्तलिखित उत्तर-पुस्तिका जाँच।",
          "Dedicated Hindi-medium live classes, online CBT exams, and handwritten answer-sheet evaluation for Class 10 & 12 board students."
        )}
        actions={
          <div className="flex flex-wrap gap-2">
            <div className="flex rounded-xl bg-[var(--surface-muted)] p-1 text-xs font-semibold">
              {(["ALL", "10", "12"] as const).map((c) => (
                <button
                  key={c}
                  onClick={() => setClsFilter(c)}
                  className={`cursor-pointer rounded-lg px-3 py-1.5 ${clsFilter === c ? "bg-[var(--surface)] shadow-xs" : "text-[var(--fg-muted)]"}`}
                >
                  {c === "ALL" ? t("सभी कक्षाएँ", "All") : t(`कक्षा ${c}`, `Class ${c}`)}
                </button>
              ))}
            </div>
            <Button variant="outline" size="sm" onClick={() => setLang(lang === "HI" ? "EN" : "HI")}>
              <Languages className="h-4 w-4" /> {lang === "HI" ? "English" : "हिंदी"}
            </Button>
          </div>
        }
      />

      {loading || !data ? (
        <LoadingState label={t("हिंदी माध्यम सामग्री लोड हो रही है…", "Loading Hindi medium portal…")} />
      ) : (
        <div className="space-y-6">
          {/* Hindi Medium Batches */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {data.batches
              .filter((b) => matchClass(b.code) || matchClass(b.name))
              .map((b) => (
                <Card key={b.id} className="flex items-center justify-between p-4">
                  <div>
                    <Badge variant="amber">{t("हिंदी माध्यम", "Hindi Medium")}</Badge>
                    <p className="mt-1.5 text-base font-bold text-[var(--fg)]">{b.name}</p>
                    <p className="font-mono text-[11px] text-[var(--fg-muted)]">{b.code}</p>
                  </div>
                  <Link href="/classroom">
                    <Button size="sm" variant="outline">{t("कक्षा खोलें", "Open Class")}</Button>
                  </Link>
                </Card>
              ))}
          </div>

          {/* Hindi Live Classes */}
          <Card className="p-5">
            <div className="mb-4 flex items-center gap-2">
              <Video className="h-4.5 w-4.5 text-teal-600" />
              <h2 className="text-base font-bold">{t("हिंदी माध्यम कक्षाएँ (Live Classes)", "Hindi Medium Live Classes")}</h2>
            </div>
            {data.liveClasses.filter((lc) => matchClass(lc.title) || matchClass(lc.batch.code)).length === 0 ? (
              <EmptyState title={t("कोई कक्षा नहीं मिली", "No classes found")} description={t("चयनित कक्षा के लिए अभी लाइव कक्षा निर्धारित नहीं है।", "No classes scheduled for this filter yet.")} />
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {data.liveClasses
                  .filter((lc) => matchClass(lc.title) || matchClass(lc.batch.code))
                  .map((lc) => (
                    <div key={lc.id} className="rounded-xl border border-[var(--border)] p-4">
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant={lc.status === "LIVE" ? "crimson" : lc.status === "ENDED" ? "emerald" : "teal"}>{lc.status}</Badge>
                        <span className="font-mono text-[11px] text-[var(--fg-muted)]">{lc.durationMin} min</span>
                      </div>
                      <h3 className="mt-2 text-sm font-bold">{lc.title}</h3>
                      <p className="mt-1 text-xs text-[var(--fg-muted)]">{lc.teacher.user.fullName} · {shortDateTime(lc.scheduledAt)}</p>
                      <div className="mt-3">
                        <Link href="/classroom">
                          <Button size="sm" className="w-full">
                            {t("क्लासरूम में जुड़ें", "Open Classroom")} <ArrowRight className="h-3.5 w-3.5" />
                          </Button>
                        </Link>
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </Card>

          {/* Hindi Exams */}
          <Card className="p-5">
            <div className="mb-4 flex items-center gap-2">
              <FileCheck2 className="h-4.5 w-4.5 text-blue-600" />
              <h2 className="text-base font-bold">{t("हिंदी माध्यम ऑनलाइन परीक्षाएँ (CBT Exams)", "Hindi Medium Online Exams")}</h2>
            </div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {data.tests
                .filter((tx) => matchClass(tx.title) || matchClass(tx.code))
                .map((tx) => (
                  <div key={tx.id} className="rounded-xl border border-[var(--border)] p-4">
                    <div className="flex items-center justify-between">
                      <Badge variant="cobalt">{tx.code}</Badge>
                      <span className="font-mono text-[11px] text-[var(--fg-muted)]">{tx.durationMinutes} min · {tx.totalMarks} अंक</span>
                    </div>
                    <h3 className="mt-2 text-sm font-bold">{tx.title}</h3>
                    {tx.description && <p className="mt-1 text-xs text-[var(--fg-muted)]">{tx.description}</p>}
                    <div className="mt-3">
                      <Link href={`/student/exam/${tx.id}`}>
                        <Button size="sm" className="w-full">{t("परीक्षा शुरू करें", "Start Exam")} <ArrowRight className="h-3.5 w-3.5" /></Button>
                      </Link>
                    </div>
                  </div>
                ))}
            </div>
          </Card>

          {/* Hindi Homework & Answer-Sheet Correction */}
          <Card className="p-5">
            <div className="mb-4 flex items-center gap-2">
              <PenTool className="h-4.5 w-4.5 text-amber-600" />
              <h2 className="text-base font-bold">{t("हिंदी माध्यम गृहकार्य एवं उत्तर-पुस्तिका जाँच", "Hindi Homework & Answer-Sheet Correction")}</h2>
            </div>
            <div className="space-y-3">
              {data.homeworks
                .filter((hw) => matchClass(hw.title) || matchClass(hw.batch?.code))
                .map((hw) => (
                  <div key={hw.id} className="rounded-xl border border-[var(--border)] p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap gap-1.5">
                          <Badge variant="amber">{t("हिंदी माध्यम", "Hindi")}</Badge>
                          <Badge variant="neutral">{hw.subject.name}</Badge>
                          {hw.batch && <Badge variant="neutral">{hw.batch.name}</Badge>}
                        </div>
                        <h3 className="mt-2 text-sm font-bold">{hw.title}</h3>
                        <p className="mt-1 text-xs text-[var(--fg-muted)]">{hw.description}</p>
                        <p className="mt-1 text-[11px] text-[var(--fg-muted)]">
                          {hw.teacher.user.fullName} · {t("अंतिम तिथि", "Due")}: {shortDate(hw.dueDate)} · {hw.maxMarks} {t("अंक", "marks")}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Link href="/student/homework">
                          <Button size="sm" variant="outline"><ClipboardList className="h-3.5 w-3.5" /> {t("उत्तर अपलोड", "Submit Sheet")}</Button>
                        </Link>
                        {hw.submissions[0] && (
                          <Link href={`/teacher/grading?submissionId=${hw.submissions[0].id}`}>
                            <Button size="sm"><PenTool className="h-3.5 w-3.5" /> {t("उत्तर-पुस्तिका जाँचें", "Grade Sheet")}</Button>
                          </Link>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
            </div>
          </Card>

          {/* Hindi Question Preview */}
          <Card className="p-5">
            <h2 className="mb-3 text-base font-bold">{t("हिंदी माध्यम प्रश्न बैंक झलक", "Hindi Medium Question Bank")}</h2>
            <div className="space-y-2.5">
              {data.questions
                .filter((q) => matchClass(q.classLabel))
                .map((q) => (
                  <div key={q.id} className="rounded-xl bg-[var(--surface-muted)]/50 p-3.5 text-xs">
                    <div className="mb-1.5 flex flex-wrap gap-1.5">
                      <Badge variant="cobalt">{q.classLabel || "Hindi"}</Badge>
                      <Badge variant="neutral">{q.subject.name}</Badge>
                      <Badge variant="amber">{q.difficulty}</Badge>
                    </div>
                    <p className="whitespace-pre-line font-medium text-[var(--fg)]">{q.prompt}</p>
                  </div>
                ))}
            </div>
          </Card>
        </div>
      )}
    </AppShell>
  );
}
