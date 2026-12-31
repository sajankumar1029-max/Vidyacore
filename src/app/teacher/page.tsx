"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Users,
  BookOpen,
  PenTool,
  CalendarClock,
  CheckCircle2,
  AlertTriangle,
  Plus,
  Sparkles,
  Eye,
  FileText,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { Badge, Button, Card, LoadingState, PageHeader, StatCard } from "@/components/ui";
import { shortDateTime } from "@/lib/utils";

interface TeacherData {
  teacher: { fullName: string; employeeCode: string; qualification: string; specialization: string };
  kpis: {
    assignedStudents: number;
    assignedBatches: number;
    assignedSubjects: number;
    pendingCorrections: number;
    upcomingClasses: number;
    attendanceSummary: number;
  };
  batches: Array<{ batchId: string; batchName: string; courseName: string; subjectName: string; studentCount: number }>;
  pendingSubmissions: Array<{
    id: string;
    submittedAt: string;
    student: { user: { fullName: string } };
    homework: { title: string; maxMarks: number; subject: { name: string }; batch?: { name: string } | null };
  }>;
  liveClasses: Array<{ id: string; title: string; scheduledAt: string; status: string; batch: { name: string }; subject: { name: string } }>;
  tests: Array<{ id: string; title: string; code: string; approvalStatus: string; _count: { attempts: number } }>;
  students: Array<{ id: string; fullName: string; rollNumber: string; batchName: string; avgPercent: number; avgAccuracy: number; attendancePct: number; needsAttention: boolean; airRank: number | null }>;
}

export default function TeacherDashboardPage() {
  const [data, setData] = useState<TeacherData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/teacher/dashboard")
      .then((r) => r.json())
      .then(setData)
      .finally(() => setLoading(false));
  }, []);

  return (
    <AppShell>
      {loading || !data ? (
        <LoadingState label="Loading faculty workspace…" />
      ) : (
        <>
          <PageHeader
            title={`Faculty Workspace · ${data.teacher.fullName}`}
            description={`${data.teacher.employeeCode} · ${data.teacher.qualification}`}
            actions={
              <>
                <Link href="/practice?tab=ai">
                  <Button variant="outline"><Sparkles className="h-4 w-4 text-amber-500" /> AI Question Assistant</Button>
                </Link>
                <Link href="/teacher/manage">
                  <Button><Plus className="h-4 w-4" /> Create Test / Homework</Button>
                </Link>
              </>
            }
          />

          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatCard label="Assigned Students" value={data.kpis.assignedStudents} sublabel={`${data.kpis.assignedBatches} active batches`} icon={<Users className="h-5 w-5" />} tone="cobalt" />
            <StatCard label="Pending Corrections" value={data.kpis.pendingCorrections} sublabel="Handwritten sheets awaiting grading" icon={<PenTool className="h-5 w-5" />} tone="amber" />
            <StatCard label="Upcoming Classes" value={data.kpis.upcomingClasses} sublabel={`${data.kpis.assignedSubjects} subjects assigned`} icon={<CalendarClock className="h-5 w-5" />} tone="teal" />
            <StatCard label="Attendance Avg." value={`${data.kpis.attendanceSummary}%`} sublabel="Recent batch attendance rate" icon={<CheckCircle2 className="h-5 w-5" />} tone="emerald" />
          </div>

          <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Digital Grading Queue */}
            <Card className="p-5 lg:col-span-7">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="text-base font-bold">Answer-Sheet Evaluation Queue</h2>
                  <p className="text-xs text-[var(--fg-muted)]">Open scanned submissions to annotate &amp; award step-wise marks</p>
                </div>
                <Link href="/teacher/grading" className="text-xs font-semibold text-blue-600 hover:underline">
                  Open Grader
                </Link>
              </div>
              {data.pendingSubmissions.length === 0 ? (
                <p className="rounded-xl bg-[var(--surface-muted)]/50 p-6 text-center text-xs text-[var(--fg-muted)]">
                  All submitted answer sheets have been evaluated!
                </p>
              ) : (
                <div className="space-y-3">
                  {data.pendingSubmissions.map((s) => (
                    <div key={s.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border)] p-4">
                      <div>
                        <p className="text-sm font-semibold text-[var(--fg)]">{s.student.user.fullName}</p>
                        <p className="text-xs text-[var(--fg-muted)]">{s.homework.title}</p>
                        <p className="mt-1 text-[11px] text-[var(--fg-muted)]">
                          {s.homework.subject.name} · {s.homework.batch?.name} · Submitted {shortDateTime(s.submittedAt)}
                        </p>
                      </div>
                      <Link href={`/teacher/grading?submissionId=${s.id}`}>
                        <Button size="sm"><PenTool className="h-3.5 w-3.5" /> Grade Sheet</Button>
                      </Link>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            {/* Assigned Batches & Classes */}
            <Card className="p-5 lg:col-span-5">
              <h2 className="mb-4 text-base font-bold">Assigned Batches &amp; Live Classes</h2>
              <div className="space-y-2.5">
                {data.batches.map((b, i) => (
                  <div key={i} className="flex items-center justify-between rounded-xl border border-[var(--border)] p-3">
                    <div className="flex items-center gap-2.5">
                      <BookOpen className="h-4 w-4 text-blue-600" />
                      <div>
                        <p className="text-xs font-bold text-[var(--fg)]">{b.batchName}</p>
                        <p className="text-[11px] text-[var(--fg-muted)]">{b.subjectName} · {b.courseName}</p>
                      </div>
                    </div>
                    <Badge variant="neutral">{b.studentCount} students</Badge>
                  </div>
                ))}
              </div>
              <div className="mt-4 border-t border-[var(--border)] pt-4">
                <p className="mb-2 text-xs font-bold uppercase tracking-wider text-[var(--fg-muted)]">Scheduled Live Sessions</p>
                {data.liveClasses.slice(0, 3).map((lc) => (
                  <Link key={lc.id} href="/classroom" className="mb-2 block rounded-xl bg-[var(--surface-muted)]/50 p-3 hover:bg-[var(--surface-muted)]">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-xs font-semibold">{lc.title}</p>
                      <Badge variant={lc.status === "LIVE" ? "crimson" : "teal"}>{lc.status}</Badge>
                    </div>
                    <p className="mt-0.5 text-[11px] text-[var(--fg-muted)]">{lc.batch.name} · {shortDateTime(lc.scheduledAt)}</p>
                  </Link>
                ))}
              </div>
            </Card>
          </div>

          {/* Recent CBT Tests with 1-tap Preview */}
          {data.tests && data.tests.length > 0 && (
            <Card className="mt-6 p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold">Your CBT Tests</h2>
                  <p className="text-xs text-[var(--fg-muted)]">Preview equations, diagrams, options &amp; answer keys before students take the exam</p>
                </div>
                <Link href="/teacher/manage?tab=test">
                  <Button size="sm" variant="outline"><Plus className="h-3.5 w-3.5" /> New CBT Test</Button>
                </Link>
              </div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                {data.tests.slice(0, 6).map((t) => (
                  <div key={t.id} className="flex flex-col justify-between gap-3 rounded-xl border border-[var(--border)] p-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="cobalt">{t.code}</Badge>
                        <Badge variant={t.approvalStatus === "PUBLISHED" ? "emerald" : t.approvalStatus === "PENDING_APPROVAL" ? "amber" : "neutral"}>
                          {t.approvalStatus.replace("_", " ")}
                        </Badge>
                      </div>
                      <p className="mt-2 line-clamp-2 text-sm font-semibold text-[var(--fg)]">{t.title}</p>
                      <p className="mt-0.5 text-[11px] text-[var(--fg-muted)]">{t._count.attempts} attempt(s)</p>
                    </div>
                    <div className="flex gap-2">
                      <Link href={`/teacher/tests/${t.id}/preview`} className="flex-1">
                        <Button size="sm" variant="outline" className="w-full"><Eye className="h-3.5 w-3.5" /> Preview CBT</Button>
                      </Link>
                      <Link href={`/teacher/tests/${t.id}/preview?mode=paper`}>
                        <Button size="sm" variant="outline" title="Full printable paper"><FileText className="h-3.5 w-3.5" /></Button>
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {/* Student Performance Monitoring Table */}
          <Card className="mt-6 overflow-hidden">
            <div className="border-b border-[var(--border)] p-5">
              <h2 className="text-base font-bold">Student Performance Monitoring</h2>
              <p className="text-xs text-[var(--fg-muted)]">Identify high-performers and students needing remedial attention</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-[var(--surface-muted)]/70 text-[11px] uppercase tracking-wider text-[var(--fg-muted)]">
                  <tr>
                    <th className="px-5 py-3">Student</th>
                    <th className="px-5 py-3">Batch</th>
                    <th className="px-5 py-3">Avg Score</th>
                    <th className="px-5 py-3">Accuracy</th>
                    <th className="px-5 py-3">Attendance</th>
                    <th className="px-5 py-3">Latest AIR</th>
                    <th className="px-5 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {data.students.map((st) => (
                    <tr key={st.id} className="hover:bg-[var(--surface-muted)]/30">
                      <td className="px-5 py-3">
                        <p className="font-semibold text-[var(--fg)]">{st.fullName}</p>
                        <p className="font-mono text-[11px] text-[var(--fg-muted)]">{st.rollNumber}</p>
                      </td>
                      <td className="px-5 py-3 text-xs">{st.batchName}</td>
                      <td className="px-5 py-3 font-mono text-xs font-semibold tabular-nums">{st.avgPercent}%</td>
                      <td className="px-5 py-3 font-mono text-xs tabular-nums">{st.avgAccuracy}%</td>
                      <td className="px-5 py-3 font-mono text-xs tabular-nums">{st.attendancePct}%</td>
                      <td className="px-5 py-3 font-mono text-xs font-bold">{st.airRank ? `#${st.airRank}` : "—"}</td>
                      <td className="px-5 py-3">
                        {st.needsAttention ? (
                          <Badge variant="crimson"><AlertTriangle className="h-3 w-3" /> Needs Support</Badge>
                        ) : (
                          <Badge variant="emerald">On Track</Badge>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </AppShell>
  );
}
