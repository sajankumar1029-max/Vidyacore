"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";
import {
  Trophy,
  Target,
  TrendingUp,
  CheckCircle2,
  ClipboardList,
  Video,
  Sparkles,
  ArrowRight,
  RefreshCw,
  Megaphone,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageContext";
import { Badge, Button, Card, LoadingState, PageHeader, StatCard } from "@/components/ui";
import { localizeStatus, localizeTrack } from "@/lib/i18n";
import { formatMarks, formatPercent, shortDate, shortDateTime } from "@/lib/utils";

interface DashboardData {
  student: {
    id: string;
    fullName: string;
    rollNumber: string;
    targetExam: string;
    batchName: string;
    courseName: string;
  };
  kpis: {
    totalTestsAttempted: number;
    averagePercent: number;
    highestMarks: number;
    overallAccuracy: number;
    currentAir: number | null;
    batchRank: number | null;
    percentile: number | null;
    attendancePercentage: number;
    homeworkCompletionPercentage: number;
    pendingCount: number;
  };
  trendSeries: Array<{ name: string; percentage: number; accuracy: number; score: number; airRank: number | null }>;
  subjectPerformance: Array<{ subject: string; percent: number; accuracy: number; obtained: number; max: number }>;
  chapterPerformance: Array<{ chapter: string; subject: string; accuracy: number; correct: number; incorrect: number }>;
  upcomingTests: Array<{ id: string; title: string; examTrack: string; durationMinutes: number; totalMarks: number; isAllIndia: boolean; attempts: Array<{ id: string; status: string }> }>;
  pendingAssignments: Array<{ id: string; title: string; dueDate: string; maxMarks: number; subject: { name: string } }>;
  liveClasses: Array<{ id: string; title: string; scheduledAt: string; status: string; subject: { name: string }; teacher: { user: { fullName: string } } }>;
  announcements: Array<{ id: string; title: string; content: string; priority: string; createdAt: string }>;
  aiRecommendations: Array<{ id: string; title: string; summary: string; priority: string; category: string; actionItems?: string[] }>;
  teacherRemarks: Array<{ id: string; subject: string | null; remark: string; sentiment: string; author?: { fullName: string } | null }>;
}

export default function StudentDashboardPage() {
  return (
    <AppShell>
      <StudentDashboardInner />
    </AppShell>
  );
}

function StudentDashboardInner() {
  const { lang, t } = useLang();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshingAI, setRefreshingAI] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/student/dashboard");
      if (res.ok) setData(await res.json());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const refreshAI = async () => {
    if (!data) return;
    setRefreshingAI(true);
    try {
      await fetch("/api/ai/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ studentId: data.student.id }),
      });
      await load();
    } finally {
      setRefreshingAI(false);
    }
  };

  if (loading || !data) {
    return <LoadingState label={t("Syncing your academic profile…", "आपकी शैक्षणिक प्रोफ़ाइल लोड हो रही है…")} />;
  }

  return (
    <>
          <PageHeader
            title={t(`Welcome back, ${data.student.fullName.split(" ")[0]}`, `स्वागत है, ${data.student.fullName.split(" ")[0]}`)}
            description={`${data.student.rollNumber} · ${data.student.batchName} · ${localizeTrack(data.student.targetExam, lang)}`}
            actions={
              <>
                <Link href="/practice">
                  <Button variant="outline">{t("Practice Bank", "प्रश्न बैंक अभ्यास")}</Button>
                </Link>
                <Link href="/student/tests">
                  <Button>
                    {t("Launch CBT Test", "ऑनलाइन परीक्षा दें")} <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
              </>
            }
          />

          {/* Top KPI Grid */}
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatCard
              label={t("Current AIR", "वर्तमान AIR")}
              value={data.kpis.currentAir ? `#${data.kpis.currentAir}` : "—"}
              sublabel={
                data.kpis.percentile !== null
                  ? t(`${data.kpis.percentile} percentile · Batch #${data.kpis.batchRank ?? "—"}`, `${data.kpis.percentile} पर्सेंटाइल · बैच #${data.kpis.batchRank ?? "—"}`)
                  : t("Attempt a mock to rank", "रैंक के लिए मॉक टेस्ट दें")
              }
              icon={<Trophy className="h-5 w-5" />}
              tone="amber"
            />
            <StatCard
              label={t("Avg. Score", "औसत अंक")}
              value={formatPercent(data.kpis.averagePercent)}
              sublabel={t(`${data.kpis.totalTestsAttempted} tests · High ${formatMarks(data.kpis.highestMarks)}`, `${data.kpis.totalTestsAttempted} टेस्ट · उच्चतम ${formatMarks(data.kpis.highestMarks)}`)}
              icon={<TrendingUp className="h-5 w-5" />}
              tone="cobalt"
            />
            <StatCard
              label={t("Accuracy", "सटीकता")}
              value={formatPercent(data.kpis.overallAccuracy)}
              sublabel={t("Across attempted exam items", "हल किए गए सभी प्रश्नों में")}
              icon={<Target className="h-5 w-5" />}
              tone="emerald"
            />
            <StatCard
              label={t("Attendance / HW", "उपस्थिति / गृहकार्य")}
              value={`${data.kpis.attendancePercentage}%`}
              sublabel={t(`HW completion ${data.kpis.homeworkCompletionPercentage}% (${data.kpis.pendingCount} pending)`, `गृहकार्य पूर्ण ${data.kpis.homeworkCompletionPercentage}% (${data.kpis.pendingCount} लंबित)`)}
              icon={<CheckCircle2 className="h-5 w-5" />}
              tone="teal"
            />
          </div>

          {/* Analytics Charts */}
          <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
            <Card className="p-5 lg:col-span-7">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="text-base font-bold text-[var(--fg)]">{t("Performance Improvement Trend", "प्रदर्शन प्रगति ग्राफ़")}</h2>
                  <p className="text-xs text-[var(--fg-muted)]">{t("Score percentage and accuracy across recent examinations", "हाल की परीक्षाओं में अंक प्रतिशत एवं सटीकता")}</p>
                </div>
                <Link href="/student/results" className="text-xs font-semibold text-blue-600 hover:underline">
                  {t("Full Analysis", "पूर्ण विश्लेषण")}
                </Link>
              </div>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={data.trendSeries}>
                    <defs>
                      <linearGradient id="scoreGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#2563EB" stopOpacity={0.22} />
                        <stop offset="95%" stopColor="#2563EB" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#64748B" }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: "#64748B" }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "var(--surface)",
                        border: "1px solid var(--border)",
                        borderRadius: "12px",
                        fontSize: "12px",
                      }}
                    />
                    <Area type="monotone" dataKey="percentage" name={t("Score %", "अंक %")} stroke="#2563EB" strokeWidth={2.5} fill="url(#scoreGrad)" />
                    <Area type="monotone" dataKey="accuracy" name={t("Accuracy %", "सटीकता %")} stroke="#059669" strokeWidth={2} fill="transparent" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="p-5 lg:col-span-5">
              <div className="mb-4">
                <h2 className="text-base font-bold text-[var(--fg)]">{t("Subject-wise Mastery", "विषय-वार प्रदर्शन")}</h2>
                <p className="text-xs text-[var(--fg-muted)]">{t("Score percentage vs. accuracy per subject", "प्रत्येक विषय में अंक प्रतिशत बनाम सटीकता")}</p>
              </div>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.subjectPerformance} barGap={6}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                    <XAxis dataKey="subject" tick={{ fontSize: 11, fill: "#64748B" }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: "#64748B" }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "var(--surface)",
                        border: "1px solid var(--border)",
                        borderRadius: "12px",
                        fontSize: "12px",
                      }}
                    />
                    <Bar dataKey="percent" name={t("Score %", "अंक %")} fill="#1E3A8A" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="accuracy" name={t("Accuracy %", "सटीकता %")} fill="#0D9488" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>

          {/* AI Recommendations + Chapter Health */}
          <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
            <Card className="p-5 lg:col-span-7">
              <div className="mb-4 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4.5 w-4.5 text-amber-500" />
                  <h2 className="text-base font-bold text-[var(--fg)]">{t("AI Personalized Study Plan", "AI व्यक्तिगत अध्ययन योजना")}</h2>
                </div>
                <Button variant="ghost" size="sm" onClick={refreshAI} loading={refreshingAI}>
                  <RefreshCw className="h-3.5 w-3.5" /> {t("Re-analyze", "पुनः विश्लेषण")}
                </Button>
              </div>
              <div className="space-y-3">
                {data.aiRecommendations.map((rec) => (
                  <div
                    key={rec.id}
                    className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/40 p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-[var(--fg)]">{rec.title}</p>
                      <Badge variant={rec.priority === "HIGH" ? "crimson" : rec.priority === "MEDIUM" ? "amber" : "emerald"}>
                        {localizeStatus(rec.priority, lang)}
                      </Badge>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-[var(--fg-muted)]">{rec.summary}</p>
                    {Array.isArray(rec.actionItems) && rec.actionItems.length > 0 && (
                      <ul className="mt-2.5 space-y-1">
                        {rec.actionItems.map((it, idx) => (
                          <li key={idx} className="flex items-start gap-2 text-xs text-[var(--fg)]">
                            <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-blue-600" />
                            {it}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
              </div>
            </Card>

            <Card className="p-5 lg:col-span-5">
              <div className="mb-4">
                <h2 className="text-base font-bold text-[var(--fg)]">{t("Chapter-wise Diagnostics", "अध्याय-वार विश्लेषण")}</h2>
                <p className="text-xs text-[var(--fg-muted)]">{t("Lowest-accuracy chapters flagged for priority revision", "कम सटीकता वाले अध्याय प्राथमिक पुनरावलोकन हेतु")}</p>
              </div>
              <div className="space-y-3">
                {data.chapterPerformance.length === 0 ? (
                  <p className="py-8 text-center text-xs text-[var(--fg-muted)]">{t("Complete a test to unlock chapter insights.", "अध्याय-वार विश्लेषण देखने के लिए कोई टेस्ट दें।")}</p>
                ) : (
                  data.chapterPerformance.slice(0, 6).map((ch) => (
                    <div key={ch.chapter}>
                      <div className="mb-1 flex items-center justify-between text-xs">
                        <span className="font-medium text-[var(--fg)]">
                          {ch.chapter} <span className="text-[var(--fg-muted)]">· {ch.subject}</span>
                        </span>
                        <span className="font-mono font-semibold tabular-nums">{ch.accuracy}%</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-[var(--surface-muted)]">
                        <div
                          className={`h-full rounded-full transition-all ${
                            ch.accuracy >= 75 ? "bg-emerald-500" : ch.accuracy >= 50 ? "bg-amber-500" : "bg-red-500"
                          }`}
                          style={{ width: `${Math.max(4, ch.accuracy)}%` }}
                        />
                      </div>
                    </div>
                  ))
                )}
              </div>
            </Card>
          </div>

          {/* Upcoming Tests, Live Classes, Homework & Announcements */}
          <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
            <Card className="p-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-bold text-[var(--fg)]">{t("Active & Upcoming Tests", "सक्रिय एवं आगामी परीक्षाएँ")}</h3>
                <Link href="/student/tests" className="text-xs font-medium text-blue-600 hover:underline">
                  {t("View all", "सभी देखें")}
                </Link>
              </div>
              <div className="space-y-2.5">
                {data.upcomingTests.slice(0, 4).map((tst) => {
                  const att = tst.attempts?.[0];
                  return (
                    <div key={tst.id} className="rounded-xl border border-[var(--border)] p-3">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-semibold text-[var(--fg)]">{tst.title}</p>
                        {tst.isAllIndia && <Badge variant="amber">AIR</Badge>}
                      </div>
                      <p className="mt-1 text-[11px] text-[var(--fg-muted)]">
                        {localizeTrack(tst.examTrack, lang)} · {tst.durationMinutes} {t("min", "मिनट")} · {tst.totalMarks} {t("marks", "अंक")}
                      </p>
                      <div className="mt-2.5">
                        {att && att.status === "EVALUATED" ? (
                          <Link href={`/student/results?attemptId=${att.id}`}>
                            <Button size="sm" variant="outline" className="w-full">{t("View Result", "परिणाम देखें")}</Button>
                          </Link>
                        ) : (
                          <Link href={`/student/exam/${tst.id}`}>
                            <Button size="sm" className="w-full">{att ? t("Resume Test", "परीक्षा जारी रखें") : t("Attempt CBT", "परीक्षा शुरू करें")}</Button>
                          </Link>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>

            <Card className="p-5">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Video className="h-4 w-4 text-teal-600" />
                  <h3 className="text-sm font-bold text-[var(--fg)]">{t("Live Classes & Homework", "लाइव कक्षाएँ एवं गृहकार्य")}</h3>
                </div>
                <Link href="/classroom" className="text-xs font-medium text-blue-600 hover:underline">
                  {t("Classroom", "क्लासरूम")}
                </Link>
              </div>
              <div className="space-y-2.5">
                {data.liveClasses.slice(0, 2).map((lc) => (
                  <Link key={lc.id} href="/classroom" className="block rounded-xl border border-[var(--border)] p-3 hover:bg-[var(--surface-muted)]/50">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-xs font-semibold text-[var(--fg)]">{lc.title}</p>
                      <Badge variant={lc.status === "LIVE" ? "crimson" : "teal"}>{localizeStatus(lc.status, lang)}</Badge>
                    </div>
                    <p className="mt-1 text-[11px] text-[var(--fg-muted)]">
                      {lc.teacher.user.fullName} · {shortDateTime(lc.scheduledAt)}
                    </p>
                  </Link>
                ))}
                {data.pendingAssignments.slice(0, 2).map((hw) => (
                  <Link key={hw.id} href="/student/homework" className="block rounded-xl border border-[var(--border)] p-3 hover:bg-[var(--surface-muted)]/50">
                    <div className="flex items-center gap-2">
                      <ClipboardList className="h-3.5 w-3.5 text-amber-600" />
                      <p className="truncate text-xs font-semibold text-[var(--fg)]">{hw.title}</p>
                    </div>
                    <p className="mt-1 text-[11px] text-[var(--fg-muted)]">
                      {hw.subject.name} · {t("Due", "अंतिम तिथि")} {shortDate(hw.dueDate)} · {hw.maxMarks} {t("marks", "अंक")}
                    </p>
                  </Link>
                ))}
              </div>
            </Card>

            <Card className="p-5">
              <div className="mb-3 flex items-center gap-2">
                <Megaphone className="h-4 w-4 text-blue-600" />
                <h3 className="text-sm font-bold text-[var(--fg)]">{t("Announcements & Remarks", "सूचनाएँ एवं शिक्षक टिप्पणी")}</h3>
              </div>
              <div className="space-y-2.5">
                {data.announcements.slice(0, 2).map((a) => (
                  <div key={a.id} className="rounded-xl border border-[var(--border)] p-3">
                    <p className="text-xs font-semibold text-[var(--fg)]">{a.title}</p>
                    <p className="mt-1 line-clamp-2 text-[11px] text-[var(--fg-muted)]">{a.content}</p>
                  </div>
                ))}
                {data.teacherRemarks.slice(0, 2).map((rm) => (
                  <div key={rm.id} className="rounded-xl bg-blue-50/50 p-3 dark:bg-blue-950/30">
                    <p className="text-[11px] font-semibold text-[#1E3A8A] dark:text-blue-300">
                      {rm.author?.fullName ?? t("Faculty", "शिक्षक")} · {rm.subject ?? t("General", "सामान्य")}
                    </p>
                    <p className="mt-1 text-xs text-[var(--fg)]">{rm.remark}</p>
                  </div>
                ))}
              </div>
            </Card>
          </div>
    </>
  );
}
