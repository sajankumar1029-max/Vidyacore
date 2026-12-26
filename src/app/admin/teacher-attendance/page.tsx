"use client";

import React, { useEffect, useState, useCallback } from "react";
import { Clock, CheckCircle2, AlertTriangle, XCircle, Download, RefreshCw, Timer } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { Badge, Button, Card, EmptyState, LoadingState, PageHeader, Select, StatCard } from "@/components/ui";
import { shortDateTime } from "@/lib/utils";

interface TeacherSummary {
  teacherId: string;
  teacherName: string;
  teacherCode: string;
  avatarUrl: string | null;
  totalClasses: number;
  conducted: number;
  lateCount: number;
  missedCount: number;
  totalMinutesTaught: number;
  avgDurationMin: number;
  onTimePct: number;
}

interface ClassRow {
  id: string;
  title: string;
  status: string;
  batchName: string;
  subjectName: string;
  teacherId: string;
  teacherName: string;
  teacherCode: string;
  teacherAvatarUrl: string | null;
  scheduledAt: string;
  scheduledDurationMin: number;
  teacherJoinedAt: string | null;
  teacherEndedAt: string | null;
  actualDurationMin: number | null;
  lateByMin: number | null;
  punctuality: "ON_TIME" | "LATE" | "EARLY_EXIT" | "IN_PROGRESS" | "MISSED" | "SCHEDULED";
  sessionsCount: number;
}

interface DataPayload {
  kpis: {
    totalClasses: number;
    conductedClasses: number;
    missedClasses: number;
    lateJoins: number;
    avgDurationMin: number;
    totalHoursTaught: number;
  };
  summaries: TeacherSummary[];
  classes: ClassRow[];
}

function punctualityBadge(p: ClassRow["punctuality"], lateByMin: number | null) {
  switch (p) {
    case "ON_TIME":
      return <Badge variant="emerald"><CheckCircle2 className="h-3 w-3" /> On Time</Badge>;
    case "LATE":
      return <Badge variant="amber"><AlertTriangle className="h-3 w-3" /> Late {lateByMin ? `+${lateByMin}m` : ""}</Badge>;
    case "EARLY_EXIT":
      return <Badge variant="amber">Early Exit</Badge>;
    case "IN_PROGRESS":
      return <Badge variant="teal">Live Now</Badge>;
    case "MISSED":
      return <Badge variant="crimson"><XCircle className="h-3 w-3" /> Missed</Badge>;
    default:
      return <Badge variant="neutral">Scheduled</Badge>;
  }
}

export default function TeacherAttendancePage() {
  const [data, setData] = useState<DataPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [teacherFilter, setTeacherFilter] = useState("ALL");

  const load = useCallback(async () => {
    setLoading(true);
    const qs = new URLSearchParams({ status: statusFilter, teacherId: teacherFilter });
    const res = await fetch(`/api/admin/teacher-attendance?${qs}`);
    if (res.ok) setData(await res.json());
    setLoading(false);
  }, [statusFilter, teacherFilter]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <AppShell>
      <PageHeader
        title="Teacher Attendance & Class Duration"
        description="Monitor exact join time, exit time, delay, and total duration each faculty member taught every class."
        actions={
          <>
            <Button variant="ghost" size="sm" onClick={load}>
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </Button>
            <a href="/api/reports/export?type=teacher-attendance&format=xlsx">
              <Button variant="outline" size="sm"><Download className="h-4 w-4" /> Export Excel</Button>
            </a>
            <a href="/api/reports/export?type=teacher-attendance&format=csv">
              <Button variant="outline" size="sm"><Download className="h-4 w-4" /> CSV</Button>
            </a>
          </>
        }
      />

      {loading || !data ? (
        <LoadingState label="Loading teacher attendance logs…" />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatCard label="Total Classes" value={data.kpis.totalClasses} sublabel={`${data.kpis.conductedClasses} conducted`} icon={<Clock className="h-5 w-5" />} tone="cobalt" />
            <StatCard label="Total Teaching Time" value={`${data.kpis.totalHoursTaught}h`} sublabel={`Avg ${data.kpis.avgDurationMin} min / class`} icon={<Timer className="h-5 w-5" />} tone="emerald" />
            <StatCard label="Late Joins (>5 min)" value={data.kpis.lateJoins} sublabel="Compared against schedule" icon={<AlertTriangle className="h-5 w-5" />} tone="amber" />
            <StatCard label="Missed Classes" value={data.kpis.missedClasses} sublabel="Scheduled without teacher join" icon={<XCircle className="h-5 w-5" />} tone="crimson" />
          </div>

          {/* Per-teacher summary cards */}
          {data.summaries.length > 0 && (
            <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
              {data.summaries.map((s) => (
                <Card key={s.teacherId} className="p-4">
                  <div className="flex items-center gap-3">
                    {s.avatarUrl ? (
                      <img src={s.avatarUrl} alt={s.teacherName} className="h-11 w-11 rounded-xl object-cover border border-[var(--border)]" />
                    ) : (
                      <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#1E3A8A] text-xs font-bold text-white">
                        {s.teacherName.split(" ").map((p) => p[0]).join("").slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-[var(--fg)]">{s.teacherName}</p>
                      <p className="font-mono text-[11px] text-[var(--fg-muted)]">{s.teacherCode}</p>
                    </div>
                  </div>
                  <div className="mt-4 grid grid-cols-3 gap-2 text-center text-xs">
                    <div className="rounded-lg bg-[var(--surface-muted)]/60 p-2">
                      <p className="font-mono font-bold text-[var(--fg)]">{s.conducted}/{s.totalClasses}</p>
                      <p className="text-[10px] text-[var(--fg-muted)]">Taken</p>
                    </div>
                    <div className="rounded-lg bg-[var(--surface-muted)]/60 p-2">
                      <p className="font-mono font-bold text-[var(--fg)]">{s.avgDurationMin}m</p>
                      <p className="text-[10px] text-[var(--fg-muted)]">Avg Time</p>
                    </div>
                    <div className="rounded-lg bg-[var(--surface-muted)]/60 p-2">
                      <p className="font-mono font-bold text-emerald-600">{s.onTimePct}%</p>
                      <p className="text-[10px] text-[var(--fg-muted)]">On Time</p>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          )}

          {/* Filters */}
          <Card className="mt-6 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] p-4">
              <h2 className="text-sm font-bold">Class-by-Class Attendance Log</h2>
              <div className="flex flex-wrap gap-2">
                <Select value={teacherFilter} onChange={(e) => setTeacherFilter(e.target.value)} className="h-9 w-48 text-xs">
                  <option value="ALL">All Teachers</option>
                  {data.summaries.map((s) => (
                    <option key={s.teacherId} value={s.teacherId}>{s.teacherName}</option>
                  ))}
                </Select>
                <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-9 w-40 text-xs">
                  <option value="ALL">All Status</option>
                  <option value="ON_TIME">On Time</option>
                  <option value="LATE">Late</option>
                  <option value="EARLY_EXIT">Early Exit</option>
                  <option value="IN_PROGRESS">Live Now</option>
                  <option value="MISSED">Missed</option>
                  <option value="SCHEDULED">Scheduled</option>
                </Select>
              </div>
            </div>

            {data.classes.length === 0 ? (
              <div className="p-6">
                <EmptyState title="No classes match this filter" description="Adjust filters or schedule a live class in Classroom." />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[var(--surface-muted)]/70 text-[11px] uppercase tracking-wider text-[var(--fg-muted)]">
                    <tr>
                      <th className="px-4 py-3">Teacher</th>
                      <th className="px-4 py-3">Class &amp; Batch</th>
                      <th className="px-4 py-3">Scheduled</th>
                      <th className="px-4 py-3">Teacher Joined</th>
                      <th className="px-4 py-3">Ended / Left</th>
                      <th className="px-4 py-3">Time Taken</th>
                      <th className="px-4 py-3">Punctuality</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {data.classes.map((c) => (
                      <tr key={c.id} className="hover:bg-[var(--surface-muted)]/30">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2.5">
                            {c.teacherAvatarUrl ? (
                              <img src={c.teacherAvatarUrl} alt={c.teacherName} className="h-8 w-8 rounded-lg object-cover border border-[var(--border)]" />
                            ) : (
                              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-200 text-[10px] font-bold text-slate-700">
                                {c.teacherName.split(" ").map((p) => p[0]).join("").slice(0, 2).toUpperCase()}
                              </div>
                            )}
                            <div>
                              <p className="font-semibold text-[var(--fg)]">{c.teacherName}</p>
                              <p className="font-mono text-[10px] text-[var(--fg-muted)]">{c.teacherCode}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-[var(--fg)]">{c.title}</p>
                          <p className="text-[11px] text-[var(--fg-muted)]">{c.subjectName} · {c.batchName}</p>
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px]">{shortDateTime(c.scheduledAt)}<br /><span className="text-[var(--fg-muted)]">{c.scheduledDurationMin} min planned</span></td>
                        <td className="px-4 py-3 font-mono text-[11px]">
                          {c.teacherJoinedAt ? shortDateTime(c.teacherJoinedAt) : <span className="text-slate-400">Not joined yet</span>}
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px]">
                          {c.teacherEndedAt ? shortDateTime(c.teacherEndedAt) : c.status === "LIVE" ? <span className="text-teal-600 font-semibold">Ongoing…</span> : "—"}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs font-bold">
                          {c.actualDurationMin !== null ? (
                            <span className={c.actualDurationMin < c.scheduledDurationMin - 10 ? "text-amber-600" : "text-emerald-700 dark:text-emerald-400"}>
                              {c.actualDurationMin} / {c.scheduledDurationMin} min
                            </span>
                          ) : "—"}
                        </td>
                        <td className="px-4 py-3">{punctualityBadge(c.punctuality, c.lateByMin)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}
    </AppShell>
  );
}
