"use client";

import React, { useEffect, useState } from "react";
import { CalendarDays, FileText, Download, CheckCircle2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { Badge, Button, Card, LoadingState, PageHeader, Select } from "@/components/ui";
import { shortDate } from "@/lib/utils";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

interface Slot {
  id: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  room: string | null;
  batch: { name: string };
  subject: { name: string; color: string };
  teacher: { user: { fullName: string } };
}
interface Material {
  id: string;
  title: string;
  materialType: string;
  fileUrl: string;
  fileSizeKb: number;
  subject: { name: string };
  chapter?: { name: string } | null;
}

export default function TimetablePage() {
  const [slots, setSlots] = useState<Slot[]>([]);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [attRecords, setAttRecords] = useState<Array<{ id: string; date: string; status: string; batch: { name: string }; student?: { user: { fullName: string } } | null }>>([]);
  const [batches, setBatches] = useState<Array<{ id: string; name: string }>>([]);
  const [selectedBatch, setSelectedBatch] = useState("");
  const [students, setStudents] = useState<Array<{ id: string; fullName: string }>>([]);
  const [userRole, setUserRole] = useState("");
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      fetch("/api/timetable").then((r) => r.json()),
      fetch("/api/classroom").then((r) => r.json()),
      fetch("/api/attendance").then((r) => r.json()),
      fetch("/api/catalog").then((r) => r.json()),
      fetch("/api/auth/me").then((r) => r.json()),
    ]).then(([tt, cls, att, cat, me]) => {
      setSlots(tt.slots || []);
      setMaterials(cls.materials || []);
      setAttRecords(att.records || []);
      setBatches(cat.batches || []);
      if (cat.batches?.[0]) setSelectedBatch(cat.batches[0].id);
      setUserRole(me.user?.role || "");
      setLoading(false);
    });
  }, []);

  useEffect(() => {
    if (["TEACHER", "SUPER_ADMIN", "INSTITUTE_ADMIN", "ACADEMIC_COORDINATOR"].includes(userRole)) {
      fetch("/api/teacher/dashboard")
        .then((r) => r.ok ? r.json() : { students: [] })
        .then((d) => setStudents((d.students || []).map((s: { id: string; fullName: string }) => ({ id: s.id, fullName: s.fullName }))));
    }
  }, [userRole]);

  const markBatchStatus = async (studentId: string, status: "PRESENT" | "ABSENT" | "LATE") => {
    const res = await fetch("/api/attendance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        batchId: selectedBatch,
        entries: [{ studentId, status }],
        sessionTag: "Daily Lecture",
      }),
    });
    if (res.ok) {
      setNotice(`Marked ${status}${status === "ABSENT" ? " — parent notified automatically!" : "."}`);
      const r = await fetch("/api/attendance").then((x) => x.json());
      setAttRecords(r.records || []);
    }
  };

  const canMark = ["TEACHER", "SUPER_ADMIN", "INSTITUTE_ADMIN", "ACADEMIC_COORDINATOR"].includes(userRole);

  return (
    <AppShell>
      <PageHeader
        title="Timetable, Attendance & Study Library"
        description="Weekly batch schedules, real-time attendance tracking with parent alerts, DPPs, formula sheets, and PYQ compilations."
      />

      {notice && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="h-4 w-4" /> {notice}
        </div>
      )}

      {loading ? (
        <LoadingState />
      ) : (
        <>
          <Card className="overflow-hidden">
            <div className="flex items-center gap-2 border-b border-[var(--border)] p-5">
              <CalendarDays className="h-4.5 w-4.5 text-blue-600" />
              <h2 className="text-base font-bold">Weekly Academic Timetable</h2>
            </div>
            <div className="grid grid-cols-1 divide-y divide-[var(--border)] md:grid-cols-6 md:divide-x md:divide-y-0">
              {[1, 2, 3, 4, 5, 6].map((day) => {
                const daySlots = slots.filter((s) => s.dayOfWeek === day);
                return (
                  <div key={day} className="p-3.5">
                    <p className="mb-2.5 text-xs font-bold uppercase tracking-wider text-[var(--fg-muted)]">{DAYS[day]}</p>
                    <div className="space-y-2">
                      {daySlots.length === 0 ? (
                        <p className="text-[11px] text-slate-400">Self-study</p>
                      ) : (
                        daySlots.map((sl) => (
                          <div key={sl.id} className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/40 p-2.5 text-[11px]">
                            <p className="font-mono font-bold text-[#1E3A8A] dark:text-blue-300">{sl.startTime}–{sl.endTime}</p>
                            <p className="mt-0.5 font-semibold text-[var(--fg)]">{sl.subject.name}</p>
                            <p className="text-[var(--fg-muted)]">{sl.teacher.user.fullName}</p>
                            <p className="mt-0.5 text-[10px] text-[var(--fg-muted)]">{sl.batch.name}</p>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>

          <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Study Material Library */}
            <Card className="p-5 lg:col-span-7">
              <div className="mb-4 flex items-center gap-2">
                <FileText className="h-4.5 w-4.5 text-teal-600" />
                <h2 className="text-base font-bold">Study Material Library</h2>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {materials.map((m) => (
                  <div key={m.id} className="flex flex-col justify-between rounded-xl border border-[var(--border)] p-4">
                    <div>
                      <div className="flex flex-wrap gap-1.5">
                        <Badge variant="cobalt">{m.subject.name}</Badge>
                        <Badge variant="neutral">{m.materialType.replace("_", " ")}</Badge>
                      </div>
                      <h3 className="mt-2 text-sm font-bold">{m.title}</h3>
                      <p className="mt-0.5 text-[11px] text-[var(--fg-muted)]">
                        {m.chapter?.name ?? "All chapters"} · {m.fileSizeKb} KB
                      </p>
                    </div>
                    <a href={m.fileUrl} target="_blank" rel="noreferrer" className="mt-3">
                      <Button variant="outline" size="sm" className="w-full">
                        <Download className="h-3.5 w-3.5" /> Open / Download
                      </Button>
                    </a>
                  </div>
                ))}
              </div>
            </Card>

            {/* Attendance Panel */}
            <Card className="p-5 lg:col-span-5">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="text-base font-bold">Attendance Log</h2>
                {canMark && (
                  <Select value={selectedBatch} onChange={(e) => setSelectedBatch(e.target.value)} className="w-40 h-8 text-xs">
                    {batches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </Select>
                )}
              </div>

              {canMark && students.length > 0 && (
                <div className="mb-4 space-y-2 border-b border-[var(--border)] pb-4">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">Quick Mark Today</p>
                  {students.slice(0, 4).map((st) => (
                    <div key={st.id} className="flex items-center justify-between gap-2 rounded-lg bg-[var(--surface-muted)]/50 px-3 py-2 text-xs">
                      <span className="font-semibold">{st.fullName}</span>
                      <div className="flex gap-1">
                        <button onClick={() => markBatchStatus(st.id, "PRESENT")} className="cursor-pointer rounded bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white">P</button>
                        <button onClick={() => markBatchStatus(st.id, "LATE")} className="cursor-pointer rounded bg-amber-500 px-2 py-0.5 text-[10px] font-bold text-white">L</button>
                        <button onClick={() => markBatchStatus(st.id, "ABSENT")} className="cursor-pointer rounded bg-red-600 px-2 py-0.5 text-[10px] font-bold text-white">A</button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
                {attRecords.slice(0, 10).map((a) => (
                  <div key={a.id} className="flex items-center justify-between rounded-lg border border-[var(--border)] px-3 py-2 text-xs">
                    <div>
                      <p className="font-semibold">{a.student?.user.fullName ?? "Student"}</p>
                      <p className="text-[10px] text-[var(--fg-muted)]">{shortDate(a.date)} · {a.batch.name}</p>
                    </div>
                    <Badge variant={a.status === "PRESENT" ? "emerald" : a.status === "LATE" ? "amber" : "crimson"}>{a.status}</Badge>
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
