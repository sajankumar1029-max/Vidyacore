"use client";

import React, { useEffect, useState } from "react";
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
import {
  Users,
  ShieldCheck,
  Download,
  BookOpen,
  CreditCard,
  Activity,
  CheckCircle2,
  AlertTriangle,
  HardDrive,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { Badge, Button, Card, LoadingState, PageHeader, StatCard } from "@/components/ui";
import { formatINR, formatPercent, shortDateTime } from "@/lib/utils";

interface AdminData {
  kpis: {
    activeStudents: number;
    totalTeachers: number;
    totalParents: number;
    totalBatches: number;
    totalTests: number;
    pendingApprovals: number;
    totalQuestions: number;
    totalHomeworks: number;
    pendingCorrections: number;
    liveClasses: number;
    averagePercent: number;
    averageAccuracy: number;
    attendancePercentage: number;
    totalRevenueInr: number;
  };
  pendingTests: Array<{ id: string; title: string; code: string; examTrack: string; institute?: { id: string; name: string; code: string } | null; createdBy?: { user: { fullName: string } } | null }>;
  batchPerformance: Array<{ batch: string; avgPercent: number; avgAccuracy: number; attempts: number }>;
  topPerformers: Array<{ studentName: string; batchName: string; testTitle: string; score: number; maxMarks: number; percentage: number; airRank: number | null }>;
  atRiskStudents: Array<{ studentName: string; batchName: string; percentage: number; accuracy: number }>;
  institutes: Array<{ id: string; name: string; code: string; storageUsedMb: number; storageLimitMb: number; maxStudents: number }>;
  auditLogs: Array<{ id: string; action: string; entityType: string; createdAt: string; user?: { fullName: string; role: string } | null }>;
}

export default function AdminDashboardPage() {
  const [data, setData] = useState<AdminData | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    const res = await fetch("/api/admin/dashboard");
    if (res.ok) setData(await res.json());
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const approveTest = async (id: string) => {
    await fetch(`/api/tests/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ approvalStatus: "PUBLISHED" }),
    });
    load();
  };

  return (
    <AppShell>
      {loading || !data ? (
        <LoadingState label="Loading institute control panel…" />
      ) : (
        <>
          <PageHeader
            title="Institute Control Panel"
            description="Centralized academics, examination governance, rankings, commercial licensing & audit trail."
            actions={
              <>
                <Link href="/admin/monitor">
                  <Button variant="outline" size="sm">School-Wise Monitor</Button>
                </Link>
                <a href="/api/reports/export?type=institute&format=xlsx">
                  <Button variant="outline" size="sm"><Download className="h-4 w-4" /> Academic Excel</Button>
                </a>
                <a href="/api/reports/export?type=attendance&format=csv">
                  <Button variant="outline" size="sm"><Download className="h-4 w-4" /> Attendance CSV</Button>
                </a>
                <Link href="/admin/users">
                  <Button size="sm">Manage Users &amp; Batches</Button>
                </Link>
              </>
            }
          />

          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatCard label="Active Students" value={data.kpis.activeStudents} sublabel={`${data.kpis.totalTeachers} faculty · ${data.kpis.totalParents} parents`} icon={<Users className="h-5 w-5" />} tone="cobalt" />
            <StatCard label="Institute Avg" value={formatPercent(data.kpis.averagePercent)} sublabel={`Accuracy ${formatPercent(data.kpis.averageAccuracy)} · Att ${data.kpis.attendancePercentage}%`} icon={<Activity className="h-5 w-5" />} tone="emerald" />
            <StatCard label="Tests & Bank" value={`${data.kpis.totalTests} / ${data.kpis.totalQuestions}Q`} sublabel={`${data.kpis.pendingApprovals} awaiting approval`} icon={<BookOpen className="h-5 w-5" />} tone="amber" />
            <StatCard label="Annual Billing" value={formatINR(data.kpis.totalRevenueInr)} sublabel={`${data.kpis.totalBatches} batches · ${data.kpis.liveClasses} live sessions`} icon={<CreditCard className="h-5 w-5" />} tone="teal" />
          </div>

          <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
            <Card className="p-5 lg:col-span-7">
              <div className="mb-4">
                <h2 className="text-base font-bold">Batch-wise Performance Analytics</h2>
                <p className="text-xs text-[var(--fg-muted)]">Average score % and accuracy % across active batches</p>
              </div>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.batchPerformance} barGap={6}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                    <XAxis dataKey="batch" tick={{ fontSize: 11 }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="avgPercent" name="Avg Score %" fill="#1E3A8A" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="avgAccuracy" name="Avg Accuracy %" fill="#059669" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="p-5 lg:col-span-5">
              <div className="mb-4 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4.5 w-4.5 text-amber-500" />
                  <h2 className="text-base font-bold">Test Approval Queue</h2>
                </div>
                <Link href="/admin/exams" className="text-xs font-semibold text-blue-600 hover:underline">Manage All</Link>
              </div>
              {data.pendingTests.length === 0 ? (
                <div className="rounded-xl bg-emerald-50/60 p-6 text-center text-xs text-emerald-700 dark:bg-emerald-950/30">
                  <CheckCircle2 className="mx-auto mb-1 h-5 w-5" /> All submitted tests approved &amp; published.
                </div>
              ) : (
                <div className="space-y-3">
                  {data.pendingTests.map((t) => (
                    <div key={t.id} className="rounded-xl border border-[var(--border)] p-3.5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold">{t.title}</p>
                          <p className="text-[11px] text-[var(--fg-muted)]">
                            {t.institute ? `${t.institute.name} · ` : ""}
                            {t.code} · By {t.createdBy?.user.fullName ?? "Faculty"}
                          </p>
                        </div>
                        <Badge variant="amber">Pending</Badge>
                      </div>
                      <Button size="sm" className="mt-3 w-full" onClick={() => approveTest(t.id)}>
                        Approve &amp; Publish Test
                      </Button>
                    </div>
                  ))}
                </div>
              )}

              <div className="mt-5 border-t border-[var(--border)] pt-4">
                <p className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--fg-muted)]">
                  <HardDrive className="h-3.5 w-3.5" /> Multi-Institute Storage
                </p>
                {data.institutes.map((inst) => (
                  <div key={inst.id} className="mb-2.5">
                    <div className="flex justify-between text-xs">
                      <span className="font-medium">{inst.name}</span>
                      <span className="font-mono text-[var(--fg-muted)]">{Math.round(inst.storageUsedMb)} / {inst.storageLimitMb} MB</span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[var(--surface-muted)]">
                      <div className="h-full rounded-full bg-blue-600" style={{ width: `${Math.min(100, (inst.storageUsedMb / inst.storageLimitMb) * 100)}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
            <Card className="p-5">
              <h3 className="mb-3 text-sm font-bold">Top Performers</h3>
              <div className="space-y-2.5">
                {data.topPerformers.map((p, i) => (
                  <div key={i} className="flex items-center justify-between rounded-xl border border-[var(--border)] p-3 text-xs">
                    <div>
                      <p className="font-bold">{p.studentName}</p>
                      <p className="text-[11px] text-[var(--fg-muted)]">{p.batchName} · {p.testTitle}</p>
                    </div>
                    <div className="text-right font-mono">
                      <p className="font-bold text-emerald-600">{p.percentage}%</p>
                      <p className="text-[10px] text-[var(--fg-muted)]">AIR #{p.airRank ?? "—"}</p>
                    </div>
                  </div>
                ))}
              </div>
            </Card>

            <Card className="p-5">
              <h3 className="mb-3 text-sm font-bold">Support Required (&lt;55%)</h3>
              <div className="space-y-2.5">
                {data.atRiskStudents.length === 0 ? (
                  <p className="py-6 text-center text-xs text-[var(--fg-muted)]">No students flagged below threshold.</p>
                ) : (
                  data.atRiskStudents.map((s, i) => (
                    <div key={i} className="flex items-center justify-between rounded-xl border border-red-200 bg-red-50/40 p-3 text-xs dark:border-red-900 dark:bg-red-950/20">
                      <div className="flex items-center gap-2">
                        <AlertTriangle className="h-4 w-4 text-red-600" />
                        <div>
                          <p className="font-bold">{s.studentName}</p>
                          <p className="text-[11px] text-[var(--fg-muted)]">{s.batchName}</p>
                        </div>
                      </div>
                      <span className="font-mono font-bold text-red-600">{s.percentage}%</span>
                    </div>
                  ))
                )}
              </div>
            </Card>

            <Card className="p-5">
              <h3 className="mb-3 text-sm font-bold">Security &amp; Activity Audit Log</h3>
              <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                {data.auditLogs.map((log) => (
                  <div key={log.id} className="rounded-lg bg-[var(--surface-muted)]/50 px-3 py-2 text-[11px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-[#1E3A8A] dark:text-blue-300">{log.action}</span>
                      <span className="text-[10px] text-[var(--fg-muted)]">{shortDateTime(log.createdAt)}</span>
                    </div>
                    <p className="mt-0.5 text-[var(--fg-muted)]">{log.user?.fullName ?? "System"} · {log.entityType}</p>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </>
      )}
    </AppShell>
  );
}
