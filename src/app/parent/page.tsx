"use client";

import React, { useEffect, useState, useCallback } from "react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";
import {
  Trophy,
  CheckCircle2,
  ClipboardList,
  Download,
  Send,
  TrendingUp,
  MessageSquare,
  UserPlus,
  Trash2,
  X,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { Badge, Button, Card, Input, LoadingState, PageHeader, Select, StatCard, Textarea } from "@/components/ui";
import { formatPercent, shortDate, shortDateTime, trackLabel } from "@/lib/utils";

interface ParentData {
  children: Array<{ id: string; fullName: string; rollNumber: string; targetExam: string; batchName: string; relationship: string }>;
  activeChild: { id: string; fullName: string; rollNumber: string; targetExam: string; batchName: string; courseName: string } | null;
  kpis: {
    totalTests: number;
    averagePercent: number;
    highestMarks: number;
    currentAir: number | null;
    batchRank: number | null;
    attendancePercentage: number;
    homeworkCompleted: number;
    homeworkTotal: number;
    pendingHomework: number;
  };
  trendSeries: Array<{ name: string; percentage: number; accuracy: number; airRank: number | null }>;
  subjectProgress: Array<{ subject: string; percent: number; accuracy: number }>;
  recentResults: Array<{ id: string; totalMarks: number; maxMarks: number; percentage: number; accuracy: number; airRank: number | null; batchRank: number | null; test: { title: string } }>;
  pendingResults?: Array<{ testTitle: string; examTrack: string; releaseAt: string | null; releaseAtLabel: string }>;
  attendanceHistory: Array<{ id: string; date: string; status: string; sessionTag: string | null }>;
  homeworkStatus: Array<{ id: string; title: string; maxMarks: number; dueDate: string; subject: { name: string }; submissions: Array<{ status: string; marksAwarded: number | null }> }>;
  teacherRemarks: Array<{ id: string; subject: string | null; remark: string; createdAt: string; author?: { fullName: string } | null }>;
  aiRecommendations: Array<{ id: string; title: string; summary: string; priority: string }>;
  assignedTeachers: Array<{ userId: string; fullName: string; email: string; subjects: string[] }>;
}

export default function ParentDashboardPage() {
  const [data, setData] = useState<ParentData | null>(null);
  const [childId, setChildId] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [msgTo, setMsgTo] = useState("");
  const [msgSubject, setMsgSubject] = useState("");
  const [msgBody, setMsgBody] = useState("");
  const [sentNotice, setSentNotice] = useState<string | null>(null);
  const [thread, setThread] = useState<Array<{ id: string; subject: string | null; body: string; createdAt: string; sender: { fullName: string; role: string } }>>([]);

  // Add / manage multiple children inside Parent account
  const [showAddChild, setShowAddChild] = useState(false);
  const [addStudentName, setAddStudentName] = useState("");
  const [addStudentId, setAddStudentId] = useState("");
  const [addRelationship, setAddRelationship] = useState("Parent");
  const [linkingChild, setLinkingChild] = useState(false);
  const [linkMsg, setLinkMsg] = useState<string | null>(null);
  const [linkErr, setLinkErr] = useState<string | null>(null);

  const load = useCallback(async (selected?: string) => {
    setLoading(true);
    const qs = selected ? `?studentId=${selected}` : "";
    const [pRes, mRes] = await Promise.all([
      fetch(`/api/parent/dashboard${qs}`).then((r) => r.json()),
      fetch("/api/messages").then((r) => r.json()),
    ]);
    setData(pRes);
    if (pRes.activeChild) setChildId(pRes.activeChild.id);
    if (!msgTo && pRes.assignedTeachers?.[0]) setMsgTo(pRes.assignedTeachers[0].userId);
    setThread(mRes.messages || []);
    setLoading(false);
  }, [msgTo]);

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleLinkChild = async (e: React.FormEvent) => {
    e.preventDefault();
    setLinkErr(null);
    setLinkMsg(null);
    if (!addStudentName.trim() || !addStudentId.trim()) {
      setLinkErr("Enter both Student Name and Student ID / Roll Number.");
      return;
    }
    setLinkingChild(true);
    try {
      const res = await fetch("/api/parent/children", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentName: addStudentName.trim(),
          studentId: addStudentId.trim(),
          relationship: addRelationship,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setLinkErr(String(d.error || "Could not verify and link student."));
        return;
      }
      const linked = d.child as { id: string; fullName: string; rollNumber: string };
      setLinkMsg(`Linked ${linked.fullName} (${linked.rollNumber})!`);
      setAddStudentName("");
      setAddStudentId("");
      setShowAddChild(false);
      setChildId(linked.id);
      await load(linked.id);
    } finally {
      setLinkingChild(false);
    }
  };

  const handleUnlinkChild = async (studentId: string, name: string) => {
    if (!confirm(`Remove ${name} from your parent account? You can re-add them anytime using their Name & Student ID.`)) {
      return;
    }
    const res = await fetch(`/api/parent/children?studentId=${studentId}`, { method: "DELETE" });
    if (res.ok) {
      setLinkMsg(`Removed ${name} from your linked children.`);
      await load();
    }
  };

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!msgTo || !msgBody.trim()) return;
    const res = await fetch("/api/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ receiverId: msgTo, subject: msgSubject || `Regarding ${data?.activeChild?.fullName}`, body: msgBody }),
    });
    if (res.ok) {
      setSentNotice("Message sent to faculty!");
      setMsgBody("");
      setMsgSubject("");
      load(childId);
    }
  };

  return (
    <AppShell>
      {loading || !data ? (
        <LoadingState label="Loading your child's progress…" />
      ) : !data.activeChild ? (
        <Card className="mx-auto max-w-md p-6">
          <div className="text-center">
            <UserPlus className="mx-auto h-8 w-8 text-[#1E3A8A]" />
            <p className="mt-3 text-base font-bold text-[var(--fg)]">Link your child&apos;s account</p>
            <p className="mt-1 text-xs text-[var(--fg-muted)]">
              Enter your child&apos;s exact Student Name and Student ID / Roll Number (shown on their dashboard) to view their live results, attendance, and homework.
            </p>
          </div>
          {linkErr && (
            <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
              {linkErr}
            </div>
          )}
          <form onSubmit={handleLinkChild} className="mt-4 space-y-3">
            <div>
              <label className="mb-1 block text-xs font-semibold">Student Full Name</label>
              <Input
                required
                value={addStudentName}
                onChange={(e) => setAddStudentName(e.target.value)}
                placeholder="e.g. Aarav Sharma"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Student ID / Roll Number</label>
              <Input
                required
                value={addStudentId}
                onChange={(e) => setAddStudentId(e.target.value)}
                placeholder="e.g. VC27-1001"
                className="font-mono"
              />
            </div>
            <Select value={addRelationship} onChange={(e) => setAddRelationship(e.target.value)}>
              <option value="Parent">Parent</option>
              <option value="Father">Father</option>
              <option value="Mother">Mother</option>
              <option value="Guardian">Guardian</option>
            </Select>
            <Button type="submit" loading={linkingChild} className="w-full">
              <UserPlus className="h-4 w-4" /> Verify &amp; Link Child
            </Button>
          </form>
        </Card>
      ) : (
        <>
          <PageHeader
            title={`Parent Portal · ${data.activeChild.fullName}`}
            description={`${data.activeChild.rollNumber} · ${data.activeChild.batchName} · ${trackLabel(data.activeChild.targetExam)}`}
            actions={
              <div className="flex flex-wrap items-center gap-2">
                {data.children.length > 0 && (
                  <Select
                    value={childId}
                    onChange={(e) => {
                      setChildId(e.target.value);
                      load(e.target.value);
                    }}
                    className="w-48 text-xs font-semibold"
                  >
                    {data.children.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.fullName} ({c.rollNumber})
                      </option>
                    ))}
                  </Select>
                )}
                <Button
                  size="sm"
                  onClick={() => {
                    setLinkErr(null);
                    setShowAddChild(true);
                  }}
                >
                  <UserPlus className="h-4 w-4" /> Add Child
                </Button>
                <a href={`/api/reports/export?type=student&format=xlsx&studentId=${data.activeChild.id}`}>
                  <Button variant="outline" size="sm">
                    <Download className="h-4 w-4" /> Progress Report
                  </Button>
                </a>
              </div>
            }
          />

          {linkMsg && (
            <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
              <CheckCircle2 className="h-4 w-4 shrink-0" /> {linkMsg}
            </div>
          )}

          {Array.isArray(data.pendingResults) && data.pendingResults.length > 0 && (
            <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs font-semibold text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
              {data.pendingResults.map((pr, idx) => (
                <div key={idx}>
                  Exam submitted: <strong>{pr.testTitle}</strong> — result will publish automatically after {pr.releaseAtLabel}. You will receive 1 email or SMS once published.
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatCard label="Current AIR" value={data.kpis.currentAir ? `#${data.kpis.currentAir}` : "—"} sublabel={`Batch Rank #${data.kpis.batchRank ?? "—"}`} icon={<Trophy className="h-5 w-5" />} tone="amber" />
            <StatCard label="Avg Score" value={formatPercent(data.kpis.averagePercent)} sublabel={`${data.kpis.totalTests} evaluated tests`} icon={<TrendingUp className="h-5 w-5" />} tone="cobalt" />
            <StatCard label="Attendance" value={`${data.kpis.attendancePercentage}%`} sublabel="Recent classroom sessions" icon={<CheckCircle2 className="h-5 w-5" />} tone="emerald" />
            <StatCard label="Homework" value={`${data.kpis.homeworkCompleted}/${data.kpis.homeworkTotal}`} sublabel={`${data.kpis.pendingHomework} pending submission`} icon={<ClipboardList className="h-5 w-5" />} tone="teal" />
          </div>

          <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
            <Card className="p-5 lg:col-span-7">
              <h2 className="mb-1 text-base font-bold">Test Score Trend</h2>
              <p className="mb-4 text-xs text-[var(--fg-muted)]">Consistent view of exam performance over time</p>
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={data.trendSeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Area type="monotone" dataKey="percentage" name="Score %" stroke="#1E3A8A" strokeWidth={2.5} fill="rgba(30,58,138,0.12)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="p-5 lg:col-span-5">
              <h2 className="mb-3 text-base font-bold">Subject-wise Progress</h2>
              <div className="space-y-4">
                {data.subjectProgress.length === 0 ? (
                  <p className="py-8 text-center text-xs text-[var(--fg-muted)]">No subject evaluations yet.</p>
                ) : (
                  data.subjectProgress.map((sp) => (
                    <div key={sp.subject}>
                      <div className="mb-1 flex justify-between text-xs font-semibold">
                        <span>{sp.subject}</span>
                        <span className="font-mono">{sp.percent}% score · {sp.accuracy}% acc</span>
                      </div>
                      <div className="h-2.5 overflow-hidden rounded-full bg-[var(--surface-muted)]">
                        <div className="h-full rounded-full bg-[#1E3A8A] dark:bg-blue-500" style={{ width: `${Math.max(5, sp.percent)}%` }} />
                      </div>
                    </div>
                  ))
                )}
              </div>
              <div className="mt-5 border-t border-[var(--border)] pt-4">
                <p className="mb-2 text-xs font-bold uppercase tracking-wider text-[var(--fg-muted)]">Recent Attendance</p>
                <div className="flex flex-wrap gap-1.5">
                  {data.attendanceHistory.slice(0, 14).map((a) => (
                    <span
                      key={a.id}
                      title={`${shortDate(a.date)} · ${a.status}`}
                      className={`flex h-7 w-7 items-center justify-center rounded-lg text-[10px] font-bold text-white ${
                        a.status === "PRESENT" ? "bg-emerald-600" : a.status === "LATE" ? "bg-amber-500" : "bg-red-500"
                      }`}
                    >
                      {a.status[0]}
                    </span>
                  ))}
                </div>
              </div>
            </Card>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
            <Card className="p-5 lg:col-span-6">
              <h2 className="mb-3 text-base font-bold">Teacher Remarks &amp; Homework Status</h2>
              <div className="space-y-3">
                {data.teacherRemarks.map((rm) => (
                  <div key={rm.id} className="rounded-xl bg-blue-50/50 p-3.5 text-xs dark:bg-blue-950/30">
                    <div className="flex justify-between">
                      <span className="font-bold text-[#1E3A8A] dark:text-blue-300">{rm.author?.fullName ?? "Faculty"} · {rm.subject}</span>
                      <span className="text-[10px] text-[var(--fg-muted)]">{shortDate(rm.createdAt)}</span>
                    </div>
                    <p className="mt-1 text-[var(--fg)]">{rm.remark}</p>
                  </div>
                ))}
                {data.homeworkStatus.map((hw) => {
                  const sub = hw.submissions[0];
                  return (
                    <div key={hw.id} className="flex items-center justify-between rounded-xl border border-[var(--border)] p-3 text-xs">
                      <div>
                        <p className="font-semibold">{hw.title}</p>
                        <p className="text-[11px] text-[var(--fg-muted)]">{hw.subject.name} · Due {shortDate(hw.dueDate)}</p>
                      </div>
                      <Badge variant={sub?.status === "EVALUATED" ? "emerald" : sub?.status === "SUBMITTED" ? "teal" : "amber"}>
                        {sub?.marksAwarded !== null && sub?.marksAwarded !== undefined ? `${sub.marksAwarded}/${hw.maxMarks}` : sub?.status ?? "PENDING"}
                      </Badge>
                    </div>
                  );
                })}
              </div>
            </Card>

            <Card className="p-5 lg:col-span-6">
              <h2 className="mb-3 flex items-center gap-2 text-base font-bold">
                <MessageSquare className="h-4.5 w-4.5 text-blue-600" /> Contact Faculty
              </h2>
              {sentNotice && (
                <div className="mb-3 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700">{sentNotice}</div>
              )}
              <form onSubmit={sendMessage} className="space-y-2.5">
                <Select value={msgTo} onChange={(e) => setMsgTo(e.target.value)}>
                  {data.assignedTeachers.map((t) => (
                    <option key={t.userId} value={t.userId}>
                      {t.fullName} ({t.subjects.join(", ")})
                    </option>
                  ))}
                </Select>
                <Input placeholder="Subject" value={msgSubject} onChange={(e) => setMsgSubject(e.target.value)} />
                <Textarea rows={2} required placeholder="Write a message to your child's teacher…" value={msgBody} onChange={(e) => setMsgBody(e.target.value)} />
                <Button type="submit" size="sm"><Send className="h-3.5 w-3.5" /> Send Message</Button>
              </form>

              <div className="mt-4 max-h-48 space-y-2 overflow-y-auto border-t border-[var(--border)] pt-3">
                {thread.slice(0, 6).map((m) => (
                  <div key={m.id} className="rounded-xl bg-[var(--surface-muted)]/60 p-3 text-xs">
                    <div className="flex justify-between font-semibold">
                      <span>{m.sender.fullName}</span>
                      <span className="text-[10px] font-normal text-[var(--fg-muted)]">{shortDateTime(m.createdAt)}</span>
                    </div>
                    <p className="mt-1 text-[var(--fg-muted)]">{m.body}</p>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </>
      )}

      {showAddChild && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-[var(--fg)]">Add / Manage Children</h3>
                <p className="text-xs text-[var(--fg-muted)]">
                  Link another child using their exact Student Name and Student ID / Roll Number.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddChild(false)}
                className="cursor-pointer rounded-lg p-1 text-[var(--fg-muted)] hover:bg-[var(--surface-muted)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {data && data.children.length > 0 && (
              <div className="mb-4 space-y-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/35 p-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
                  Linked Children ({data.children.length})
                </p>
                {data.children.map((c) => (
                  <div
                    key={c.id}
                    className="flex items-center justify-between gap-2 rounded-lg bg-[var(--surface)] px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-[var(--fg)]">{c.fullName}</p>
                      <p className="font-mono text-[10px] text-[var(--fg-muted)]">
                        {c.rollNumber} · {c.batchName}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleUnlinkChild(c.id, c.fullName)}
                      className="cursor-pointer rounded p-1.5 text-red-500 hover:bg-red-50"
                      title="Remove child"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {linkErr && (
              <div className="mb-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                {linkErr}
              </div>
            )}

            <form onSubmit={handleLinkChild} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold">Student Full Name</label>
                <Input
                  required
                  value={addStudentName}
                  onChange={(e) => setAddStudentName(e.target.value)}
                  placeholder="e.g. Diya Sharma"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Student ID / Roll Number</label>
                <Input
                  required
                  value={addStudentId}
                  onChange={(e) => setAddStudentId(e.target.value)}
                  placeholder="e.g. VC27-1002"
                  className="font-mono"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Relationship</label>
                <Select value={addRelationship} onChange={(e) => setAddRelationship(e.target.value)}>
                  <option value="Parent">Parent</option>
                  <option value="Father">Father</option>
                  <option value="Mother">Mother</option>
                  <option value="Guardian">Guardian</option>
                </Select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setShowAddChild(false)}>
                  Cancel
                </Button>
                <Button type="submit" loading={linkingChild}>
                  <UserPlus className="h-4 w-4" /> Verify &amp; Link
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
