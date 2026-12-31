"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Building2,
  Users,
  GraduationCap,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Eye,
  Clock,
  Search,
  BarChart3,
  AlertCircle,
  X,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { Badge, Button, Card, Input, LoadingState, PageHeader, StatCard } from "@/components/ui";
import { shortDateTime, trackLabel } from "@/lib/utils";

interface SchoolSummary {
  id: string;
  name: string;
  code: string;
  city: string | null;
  state: string | null;
  isActive: boolean;
  approvalStatus: string;
  activeTeachers: number;
  pendingTeachers: number;
  activeStudents: number;
  pendingCbts: number;
  publishedCbts: number;
  liveConducted: number;
  hoursTaught: number;
  avgScorePct: number;
  attendancePct: number;
}

interface TeacherRecord {
  id: string;
  fullName: string;
  email: string;
  employeeCode: string;
  specialization: string;
  isActive: boolean;
  instituteId: string;
  instituteName: string;
  instituteCode: string;
  classesScheduled: number;
  classesConducted: number;
  onTimePct: number;
  hoursTaught: number;
  questionsCreated: number;
  testsCreated: number;
  homeworksCreated: number;
  correctionsDone: number;
}

interface StudentRecord {
  id: string;
  fullName: string;
  email: string;
  rollNumber: string;
  targetExam: string;
  medium: string;
  isActive: boolean;
  classLabel: string;
  instituteId: string;
  instituteName: string;
  instituteCode: string;
  reportedSchoolName: string | null;
  testsTaken: number;
  avgScorePct: number;
  avgAccuracyPct: number;
  bestAir: number | null;
  homeworksSubmitted: number;
  attendancePct: number;
  attendanceRecords: number;
}

interface CbtItem {
  id: string;
  title: string;
  code: string;
  examTrack: string;
  medium: string;
  durationMinutes: number;
  totalMarks: number;
  approvalStatus: string;
  createdByName: string;
  instituteId: string;
  instituteName: string;
  instituteCode: string;
  questionCount: number;
  attemptsCount: number;
  createdAt: string;
}

interface MonitorData {
  role: string;
  isSuperAdmin: boolean;
  isPlatformAdmin: boolean;
  schoolsList: Array<{ id: string; name: string; code: string; isActive: boolean }>;
  kpis: {
    totalSchools: number;
    activeTeachers: number;
    pendingTeachers: number;
    activeStudents: number;
    pendingCbts: number;
    publishedCbts: number;
    avgScorePct: number;
    avgAttendancePct: number;
    liveClassesConducted: number;
  };
  schoolSummaries: SchoolSummary[];
  teacherRecords: TeacherRecord[];
  studentRecords: StudentRecord[];
  cbtQueue: CbtItem[];
}

export default function AdminMonitorPage() {
  const [data, setData] = useState<MonitorData | null>(null);
  const [schoolId, setSchoolId] = useState("ALL");
  const [tab, setTab] = useState<"SCHOOLS" | "TEACHERS" | "STUDENTS" | "CBTS">("SCHOOLS");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/monitor?instituteId=${encodeURIComponent(schoolId)}`);
      const d = await res.json();
      if (!res.ok) {
        setErr(d.error || "Could not load monitor data.");
      } else {
        setData(d);
      }
    } catch {
      setErr("Network error while loading monitoring data.");
    } finally {
      setLoading(false);
    }
  }, [schoolId]);

  useEffect(() => {
    load();
  }, [load]);

  const updateCbt = async (cbt: CbtItem, approvalStatus: "PUBLISHED" | "REJECTED") => {
    if (approvalStatus === "REJECTED" && !confirm(`Send back / reject CBT "${cbt.title}"?`)) {
      return;
    }
    setErr(null);
    setMsg(null);
    setBusyId(cbt.id);
    try {
      const res = await fetch(`/api/tests/${cbt.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ approvalStatus }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErr(d.error || "Could not update CBT status.");
        return;
      }
      setMsg(
        approvalStatus === "PUBLISHED"
          ? `Approved & published CBT "${cbt.title}" (${cbt.instituteName}).`
          : `Sent back CBT "${cbt.title}" for revision.`
      );
      await load();
    } finally {
      setBusyId(null);
    }
  };

  const q = query.trim().toLowerCase();
  const filteredSchools = (data?.schoolSummaries || []).filter(
    (s) => !q || s.name.toLowerCase().includes(q) || s.code.toLowerCase().includes(q)
  );
  const filteredTeachers = (data?.teacherRecords || []).filter(
    (t) =>
      !q ||
      t.fullName.toLowerCase().includes(q) ||
      t.email.toLowerCase().includes(q) ||
      t.instituteName.toLowerCase().includes(q) ||
      t.specialization.toLowerCase().includes(q)
  );
  const filteredStudents = (data?.studentRecords || []).filter(
    (s) =>
      !q ||
      s.fullName.toLowerCase().includes(q) ||
      s.rollNumber.toLowerCase().includes(q) ||
      s.instituteName.toLowerCase().includes(q) ||
      (s.reportedSchoolName || "").toLowerCase().includes(q)
  );
  const filteredCbts = (data?.cbtQueue || []).filter(
    (c) =>
      !q ||
      c.title.toLowerCase().includes(q) ||
      c.code.toLowerCase().includes(q) ||
      c.instituteName.toLowerCase().includes(q) ||
      c.createdByName.toLowerCase().includes(q)
  );

  return (
    <AppShell>
      <PageHeader
        title="School-Wise Operations Monitor"
        description="Track teachers, students, attendance & CBT approvals school/institute-wise under Super Admin supervision."
        actions={
          data && (
            <select
              value={schoolId}
              onChange={(e) => setSchoolId(e.target.value)}
              className="h-9 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-semibold"
            >
              <option value="ALL">All Schools / Institutes ({data.schoolsList.length})</option>
              {data.schoolsList.map((sc) => (
                <option key={sc.id} value={sc.id}>
                  {sc.name} ({sc.code}){!sc.isActive ? " · Pending" : ""}
                </option>
              ))}
            </select>
          )
        }
      />

      {msg && (
        <div className="mb-4 flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" /> {msg}
          </span>
          <button type="button" onClick={() => setMsg(null)} className="cursor-pointer">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      {err && (
        <div className="mb-4 flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" /> {err}
          </span>
          <button type="button" onClick={() => setErr(null)} className="cursor-pointer">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {loading || !data ? (
        <LoadingState label="Loading school-wise track records…" />
      ) : (
        <>
          <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatCard
              label="Schools Monitored"
              value={data.kpis.totalSchools}
              sublabel={`${data.kpis.liveClassesConducted} live classes taken`}
              icon={<Building2 className="h-5 w-5" />}
              tone="cobalt"
            />
            <StatCard
              label="Teachers Tracked"
              value={data.kpis.activeTeachers}
              sublabel={
                data.kpis.pendingTeachers > 0
                  ? `${data.kpis.pendingTeachers} pending Super Admin`
                  : "All active faculty"
              }
              icon={<Users className="h-5 w-5" />}
              tone="teal"
            />
            <StatCard
              label="Students Tracked"
              value={data.kpis.activeStudents}
              sublabel={`Avg ${data.kpis.avgScorePct}% · Att ${data.kpis.avgAttendancePct}%`}
              icon={<GraduationCap className="h-5 w-5" />}
              tone="emerald"
            />
            <StatCard
              label="CBT Approvals"
              value={data.kpis.pendingCbts}
              sublabel={`${data.kpis.publishedCbts} published CBTs`}
              icon={<ShieldCheck className="h-5 w-5" />}
              tone="amber"
            />
          </div>

          {/* Role authority notice */}
          {!data.isSuperAdmin && (
            <div className="mb-4 flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-2.5 text-xs font-medium text-[#1E3A8A] dark:border-blue-900/60 dark:bg-blue-950/30 dark:text-blue-200">
              <ShieldCheck className="h-4 w-4 shrink-0" />
              <span>
                <strong>Admin (Operations) Mode:</strong> You can monitor all schools&apos; teacher &amp; student track records and approve/reject CBTs. New school &amp; teacher account approvals remain exclusively with Super Admin.
              </span>
            </div>
          )}

          {/* Tab bar + Search */}
          <Card className="mb-4 p-3">
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div className="flex flex-wrap gap-1.5">
                {([
                  { key: "SCHOOLS", label: `Schools (${filteredSchools.length})`, icon: Building2 },
                  { key: "CBTS", label: `CBT Queue (${filteredCbts.length})`, icon: ShieldCheck },
                  { key: "TEACHERS", label: `Teachers (${filteredTeachers.length})`, icon: Users },
                  { key: "STUDENTS", label: `Students (${filteredStudents.length})`, icon: GraduationCap },
                ] as const).map((t) => {
                  const Icon = t.icon;
                  return (
                    <button
                      key={t.key}
                      type="button"
                      onClick={() => setTab(t.key)}
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-colors ${
                        tab === t.key
                          ? "bg-[#1E3A8A] text-white"
                          : "bg-[var(--surface-muted)] text-[var(--fg-muted)] hover:text-[var(--fg)]"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {t.label}
                    </button>
                  );
                })}
              </div>
              <div className="relative w-full md:w-72">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--fg-muted)]" />
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search school, teacher, student, CBT…"
                  className="h-9 pl-8 text-xs"
                />
              </div>
            </div>
          </Card>

          {/* TAB: SCHOOL SUMMARY */}
          {tab === "SCHOOLS" && (
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[var(--surface-muted)]/60 text-[11px] uppercase text-[var(--fg-muted)]">
                    <tr>
                      <th className="px-4 py-3">School / Institute</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-center">Teachers</th>
                      <th className="px-4 py-3 text-center">Students</th>
                      <th className="px-4 py-3 text-center">CBTs (Pend / Pub)</th>
                      <th className="px-4 py-3 text-center">Classes / Hrs</th>
                      <th className="px-4 py-3 text-center">Avg Score</th>
                      <th className="px-4 py-3 text-center">Attendance</th>
                      <th className="px-4 py-3 text-right">Drill Down</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {filteredSchools.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="px-4 py-8 text-center text-[var(--fg-muted)]">
                          No schools found.
                        </td>
                      </tr>
                    ) : (
                      filteredSchools.map((s) => (
                        <tr key={s.id} className="hover:bg-[var(--surface-muted)]/30">
                          <td className="px-4 py-3">
                            <p className="font-bold text-[var(--fg)]">{s.name}</p>
                            <p className="text-[11px] text-[var(--fg-muted)]">
                              {s.code}
                              {s.city ? ` · ${s.city}` : ""}
                            </p>
                          </td>
                          <td className="px-4 py-3">
                            <Badge variant={s.isActive ? "emerald" : "amber"}>
                              {s.isActive ? "Active" : "Pending"}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 text-center font-mono">
                            <span className="font-bold">{s.activeTeachers}</span>
                            {s.pendingTeachers > 0 && (
                              <span className="ml-1 text-[10px] text-amber-600">
                                (+{s.pendingTeachers})
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-center font-mono font-bold">
                            {s.activeStudents}
                          </td>
                          <td className="px-4 py-3 text-center font-mono">
                            <span className={s.pendingCbts > 0 ? "font-bold text-amber-600" : ""}>
                              {s.pendingCbts}
                            </span>{" "}
                            / <span className="text-emerald-700 dark:text-emerald-300">{s.publishedCbts}</span>
                          </td>
                          <td className="px-4 py-3 text-center font-mono">
                            {s.liveConducted} / {s.hoursTaught}h
                          </td>
                          <td className="px-4 py-3 text-center font-mono font-semibold text-[#1E3A8A] dark:text-blue-300">
                            {s.avgScorePct}%
                          </td>
                          <td className="px-4 py-3 text-center font-mono font-semibold text-teal-700 dark:text-teal-300">
                            {s.attendancePct}%
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex gap-1.5">
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  setSchoolId(s.id);
                                  setTab("TEACHERS");
                                }}
                              >
                                Track
                              </Button>
                              <Link href={`/admin/schools/${s.id}`}>
                                <Button size="sm" variant="ghost">
                                  <BarChart3 className="h-3.5 w-3.5" /> Profile
                                </Button>
                              </Link>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {/* TAB: CBT APPROVAL QUEUE */}
          {tab === "CBTS" && (
            <div className="space-y-3">
              {filteredCbts.length === 0 ? (
                <Card className="p-8 text-center text-xs text-[var(--fg-muted)]">
                  No CBT tests found for the selected school.
                </Card>
              ) : (
                filteredCbts.map((cbt) => (
                  <Card key={cbt.id} className="p-4">
                    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="neutral">{cbt.instituteName}</Badge>
                          <Badge variant="cobalt">{trackLabel(cbt.examTrack)}</Badge>
                          <Badge
                            variant={
                              cbt.approvalStatus === "PUBLISHED"
                                ? "emerald"
                                : cbt.approvalStatus === "PENDING_APPROVAL"
                                ? "amber"
                                : cbt.approvalStatus === "REJECTED"
                                ? "crimson"
                                : "neutral"
                            }
                          >
                            {cbt.approvalStatus.replace("_", " ")}
                          </Badge>
                          <span className="font-mono text-[11px] text-[var(--fg-muted)]">
                            {cbt.code}
                          </span>
                        </div>
                        <p className="mt-1.5 text-sm font-bold text-[var(--fg)]">{cbt.title}</p>
                        <p className="mt-0.5 text-xs text-[var(--fg-muted)]">
                          By {cbt.createdByName} · {cbt.questionCount} questions ·{" "}
                          {cbt.durationMinutes} min · {cbt.totalMarks} marks ·{" "}
                          {cbt.attemptsCount} attempts · {shortDateTime(cbt.createdAt)}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-wrap gap-2">
                        <Link href={`/teacher/tests/${cbt.id}/preview`}>
                          <Button size="sm" variant="outline">
                            <Eye className="h-3.5 w-3.5" /> Preview
                          </Button>
                        </Link>
                        {cbt.approvalStatus !== "PUBLISHED" && (
                          <Button
                            size="sm"
                            loading={busyId === cbt.id}
                            onClick={() => updateCbt(cbt, "PUBLISHED")}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" /> Approve &amp; Publish
                          </Button>
                        )}
                        {cbt.approvalStatus === "PENDING_APPROVAL" && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busyId === cbt.id}
                            onClick={() => updateCbt(cbt, "REJECTED")}
                            className="border-red-200 text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-300"
                          >
                            <XCircle className="h-3.5 w-3.5" /> Reject
                          </Button>
                        )}
                      </div>
                    </div>
                  </Card>
                ))
              )}
            </div>
          )}

          {/* TAB: TEACHER TRACK RECORD */}
          {tab === "TEACHERS" && (
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[var(--surface-muted)]/60 text-[11px] uppercase text-[var(--fg-muted)]">
                    <tr>
                      <th className="px-4 py-3">Teacher</th>
                      <th className="px-4 py-3">School / Institute</th>
                      <th className="px-4 py-3">Specialization</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-center">Classes</th>
                      <th className="px-4 py-3 text-center">On-Time</th>
                      <th className="px-4 py-3 text-center">Hours</th>
                      <th className="px-4 py-3 text-center">Q / Tests</th>
                      <th className="px-4 py-3 text-center">HW / Graded</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {filteredTeachers.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="px-4 py-8 text-center text-[var(--fg-muted)]">
                          No teacher records found.
                        </td>
                      </tr>
                    ) : (
                      filteredTeachers.map((t) => (
                        <tr key={t.id} className="hover:bg-[var(--surface-muted)]/30">
                          <td className="px-4 py-3">
                            <p className="font-bold text-[var(--fg)]">{t.fullName}</p>
                            <p className="text-[11px] text-[var(--fg-muted)]">
                              {t.employeeCode} · {t.email}
                            </p>
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-medium">{t.instituteName}</p>
                            <p className="text-[10px] text-[var(--fg-muted)]">{t.instituteCode}</p>
                          </td>
                          <td className="px-4 py-3 text-[11px] text-[var(--fg-muted)]">
                            {t.specialization}
                          </td>
                          <td className="px-4 py-3">
                            <Badge variant={t.isActive ? "emerald" : "amber"}>
                              {t.isActive ? "Active" : "Pending"}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 text-center font-mono">
                            {t.classesConducted}/{t.classesScheduled}
                          </td>
                          <td className="px-4 py-3 text-center font-mono font-semibold">
                            <span className={t.onTimePct >= 85 ? "text-emerald-700" : "text-amber-600"}>
                              {t.onTimePct}%
                            </span>
                          </td>
                          <td className="px-4 py-3 text-center font-mono">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="h-3 w-3 text-[var(--fg-muted)]" />
                              {t.hoursTaught}h
                            </span>
                          </td>
                          <td className="px-4 py-3 text-center font-mono">
                            {t.questionsCreated}Q / {t.testsCreated}T
                          </td>
                          <td className="px-4 py-3 text-center font-mono">
                            {t.homeworksCreated} / {t.correctionsDone}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {/* TAB: STUDENT TRACK RECORD */}
          {tab === "STUDENTS" && (
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[var(--surface-muted)]/60 text-[11px] uppercase text-[var(--fg-muted)]">
                    <tr>
                      <th className="px-4 py-3">Student</th>
                      <th className="px-4 py-3">School / Institute</th>
                      <th className="px-4 py-3">Class / Exam</th>
                      <th className="px-4 py-3">Medium</th>
                      <th className="px-4 py-3 text-center">Tests Taken</th>
                      <th className="px-4 py-3 text-center">Avg Score</th>
                      <th className="px-4 py-3 text-center">Accuracy</th>
                      <th className="px-4 py-3 text-center">Best AIR</th>
                      <th className="px-4 py-3 text-center">HW Done</th>
                      <th className="px-4 py-3 text-center">Attendance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {filteredStudents.length === 0 ? (
                      <tr>
                        <td colSpan={10} className="px-4 py-8 text-center text-[var(--fg-muted)]">
                          No student records found.
                        </td>
                      </tr>
                    ) : (
                      filteredStudents.map((s) => (
                        <tr key={s.id} className="hover:bg-[var(--surface-muted)]/30">
                          <td className="px-4 py-3">
                            <p className="font-bold text-[var(--fg)]">{s.fullName}</p>
                            <p className="font-mono text-[10px] text-[var(--fg-muted)]">
                              {s.rollNumber} · {s.email}
                            </p>
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-medium text-[var(--fg)]">
                              {s.reportedSchoolName || s.instituteName}
                            </p>
                            {s.reportedSchoolName &&
                              s.reportedSchoolName.toLowerCase() !==
                                s.instituteName.toLowerCase() && (
                                <p className="text-[10px] text-[var(--fg-muted)]">
                                  Portal: {s.instituteName}
                                </p>
                              )}
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-medium">{s.classLabel}</p>
                            <p className="text-[10px] text-[var(--fg-muted)]">
                              {trackLabel(s.targetExam)}
                            </p>
                          </td>
                          <td className="px-4 py-3">
                            <Badge variant={s.medium === "HINDI" ? "amber" : "cobalt"}>
                              {s.medium === "HINDI" ? "हिंदी" : "EN"}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 text-center font-mono font-semibold">
                            {s.testsTaken}
                          </td>
                          <td className="px-4 py-3 text-center font-mono font-bold text-[#1E3A8A] dark:text-blue-300">
                            {s.avgScorePct}%
                          </td>
                          <td className="px-4 py-3 text-center font-mono">
                            {s.avgAccuracyPct}%
                          </td>
                          <td className="px-4 py-3 text-center font-mono">
                            {s.bestAir ? `#${s.bestAir}` : "—"}
                          </td>
                          <td className="px-4 py-3 text-center font-mono">
                            {s.homeworksSubmitted}
                          </td>
                          <td className="px-4 py-3 text-center font-mono font-semibold text-teal-700 dark:text-teal-300">
                            {s.attendanceRecords > 0 ? `${s.attendancePct}%` : "—"}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </>
      )}
    </AppShell>
  );
}
