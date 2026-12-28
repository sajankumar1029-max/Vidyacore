"use client";

import React, { useEffect, useState, useCallback } from "react";
import { Video, CalendarClock, ExternalLink, Plus, CheckCircle2, Copy, XCircle } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageContext";
import { Badge, Button, Card, EmptyState, Input, LoadingState, PageHeader, Select, Textarea } from "@/components/ui";
import { localizeStatus } from "@/lib/i18n";
import { shortDateTime } from "@/lib/utils";

interface MeetingItem {
  id: string;
  title: string;
  agenda: string | null;
  meetingUrl: string;
  scheduledAt: string;
  durationMin: number;
  status: string;
  notes: string | null;
  teacher: { user: { fullName: string; avatarUrl: string | null } };
  parent?: { user: { fullName: string } } | null;
  student?: { user: { fullName: string } } | null;
  batch?: { name: string } | null;
}

export default function MeetingsPage() {
  return (
    <AppShell>
      <MeetingsInner />
    </AppShell>
  );
}

function MeetingsInner() {
  const { lang, t } = useLang();
  const [meetings, setMeetings] = useState<MeetingItem[]>([]);
  const [teachers, setTeachers] = useState<Array<{ id: string; fullName: string }>>([]);
  const [parents, setParents] = useState<Array<{ id: string; fullName: string; children: Array<{ id: string; fullName: string }> }>>([]);
  const [batches, setBatches] = useState<Array<{ id: string; name: string }>>([]);
  const [role, setRole] = useState("");
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Schedule form
  const [title, setTitle] = useState("");
  const [teacherId, setTeacherId] = useState("");
  const [parentId, setParentId] = useState("");
  const [studentId, setStudentId] = useState("");
  const [batchId, setBatchId] = useState("");
  const [scheduledAt, setScheduledAt] = useState(() => new Date(Date.now() + 86400000).toISOString().slice(0, 16));
  const [durationMin, setDurationMin] = useState(30);
  const [customUrl, setCustomUrl] = useState("");
  const [agenda, setAgenda] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const [mRes, meRes] = await Promise.all([
      fetch("/api/meetings").then((r) => r.json()),
      fetch("/api/auth/me").then((r) => r.json()),
    ]);
    setMeetings(mRes.meetings || []);
    setTeachers(mRes.teachers || []);
    setParents(mRes.parents || []);
    setBatches(mRes.batches || []);
    setRole(meRes.user?.role || "");
    if (!teacherId && mRes.teachers?.[0]) setTeacherId(mRes.teachers[0].id);
    if (!parentId && mRes.parents?.[0]) {
      setParentId(mRes.parents[0].id);
      if (mRes.parents[0].children?.[0]) setStudentId(mRes.parents[0].children[0].id);
    }
    setLoading(false);
  }, [teacherId, parentId]);

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const canSchedule = ["TEACHER", "SUPER_ADMIN", "INSTITUTE_ADMIN", "ACADEMIC_COORDINATOR"].includes(role);

  const submitMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/meetings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          teacherId,
          parentId: parentId || undefined,
          studentId: studentId || undefined,
          batchId: batchId || undefined,
          scheduledAt,
          durationMin: Number(durationMin),
          meetingUrl: customUrl || undefined,
          agenda,
        }),
      });
      if (res.ok) {
        setNotice("Parent-Teacher meeting scheduled! Both parent and teacher have been notified with the meeting link.");
        setShowForm(false);
        setTitle("");
        setCustomUrl("");
        setAgenda("");
        await load();
      }
    } finally {
      setSaving(false);
    }
  };

  const updateStatus = async (id: string, status: string) => {
    await fetch("/api/meetings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status }),
    });
    load();
  };

  const copyLink = async (m: MeetingItem) => {
    try {
      await navigator.clipboard.writeText(m.meetingUrl);
      setCopiedId(m.id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {}
  };

  const selectedParent = parents.find((p) => p.id === parentId);

  return (
    <>
      <PageHeader
        title={t("Scheduled Parent-Teacher Meetings (PTM)", "शिक्षक-अभिभावक बैठक (PTM)")}
        description={t(
          "Schedule video meetings between parents and faculty with instant Jitsi Meet links (or custom Google Meet / Zoom URLs).",
          "अभिभावकों और शिक्षकों के लिए वीडियो मीटिंग लिंक यहाँ देखें और जुड़ें।"
        )}
        actions={
          canSchedule && (
            <Button size="sm" onClick={() => setShowForm(!showForm)}>
              <Plus className="h-4 w-4" /> {t("Schedule Meeting", "बैठक निर्धारित करें")}
            </Button>
          )
        }
      />

      {notice && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="h-4 w-4" /> {notice}
        </div>
      )}

      {showForm && canSchedule && (
        <Card className="mb-6 p-6">
          <h2 className="mb-4 text-base font-bold">New Parent-Teacher Meeting</h2>
          <form onSubmit={submitMeeting} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold">Meeting Title</label>
                <Input required placeholder="e.g. Monthly Progress Discussion" value={title} onChange={(e) => setTitle(e.target.value)} />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold">Date &amp; Time</label>
                <Input type="datetime-local" required value={scheduledAt} onChange={(e) => setScheduledAt(e.target.value)} />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
              {role !== "TEACHER" && (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold">Teacher</label>
                  <Select value={teacherId} onChange={(e) => setTeacherId(e.target.value)}>
                    {teachers.map((t) => <option key={t.id} value={t.id}>{t.fullName}</option>)}
                  </Select>
                </div>
              )}
              <div>
                <label className="mb-1.5 block text-xs font-semibold">Parent</label>
                <Select value={parentId} onChange={(e) => {
                  setParentId(e.target.value);
                  const p = parents.find((x) => x.id === e.target.value);
                  setStudentId(p?.children?.[0]?.id || "");
                }}>
                  <option value="">All / Batch PTM</option>
                  {parents.map((p) => <option key={p.id} value={p.id}>{p.fullName}</option>)}
                </Select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold">Student</label>
                <Select value={studentId} onChange={(e) => setStudentId(e.target.value)}>
                  <option value="">Optional</option>
                  {(selectedParent?.children || []).map((c) => <option key={c.id} value={c.id}>{c.fullName}</option>)}
                </Select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold">Duration (min)</label>
                <Input type="number" min={10} max={180} value={durationMin} onChange={(e) => setDurationMin(Number(e.target.value))} />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold">Custom Meeting Link (optional — auto-generates Jitsi link if blank)</label>
                <Input placeholder="https://meet.google.com/... or leave blank" value={customUrl} onChange={(e) => setCustomUrl(e.target.value)} />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold">Batch (optional)</label>
                <Select value={batchId} onChange={(e) => setBatchId(e.target.value)}>
                  <option value="">All / Individual</option>
                  {batches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </Select>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold">Agenda / Discussion Notes</label>
              <Textarea rows={2} placeholder="Test results review, attendance, study plan…" value={agenda} onChange={(e) => setAgenda(e.target.value)} />
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setShowForm(false)}>Cancel</Button>
              <Button type="submit" loading={saving}>Schedule &amp; Send Invite Link</Button>
            </div>
          </form>
        </Card>
      )}

      {loading ? (
        <LoadingState label={t("Loading scheduled meetings…", "निर्धारित बैठकें लोड हो रही हैं…")} />
      ) : meetings.length === 0 ? (
        <EmptyState
          icon={<CalendarClock className="h-5 w-5" />}
          title={t("No parent-teacher meetings scheduled yet", "अभी कोई शिक्षक-अभिभावक बैठक निर्धारित नहीं है")}
          description={
            canSchedule
              ? t("Click 'Schedule Meeting' above to create a video meeting link.", "वीडियो मीटिंग लिंक बनाने के लिए ऊपर 'बैठक निर्धारित करें' पर क्लिक करें।")
              : t("Your child's teachers will post upcoming meeting links here.", "शिक्षक आगामी बैठक के लिंक यहाँ साझा करेंगे।")
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {meetings.map((m) => (
            <Card key={m.id} className="flex flex-col p-5">
              <div className="flex items-start justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  <Badge variant={m.status === "LIVE" ? "crimson" : m.status === "COMPLETED" ? "emerald" : m.status === "CANCELLED" ? "neutral" : "cobalt"}>
                    {localizeStatus(m.status, lang)}
                  </Badge>
                  {m.batch && <Badge variant="neutral">{m.batch.name}</Badge>}
                </div>
                <span className="font-mono text-[11px] text-[var(--fg-muted)]">{m.durationMin} {t("min", "मिनट")}</span>
              </div>

              <h3 className="mt-2.5 text-base font-bold text-[var(--fg)]">{m.title}</h3>
              {m.agenda && <p className="mt-1 text-xs text-[var(--fg-muted)]">{m.agenda}</p>}

              <div className="mt-3 space-y-1 text-xs text-[var(--fg-muted)]">
                <p><strong className="text-[var(--fg)]">{t("Teacher", "शिक्षक")}:</strong> {m.teacher.user.fullName}</p>
                {m.parent && (
                  <p>
                    <strong className="text-[var(--fg)]">{t("Parent", "अभिभावक")}:</strong> {m.parent.user.fullName}
                    {m.student ? ` (${t("Student", "विद्यार्थी")}: ${m.student.user.fullName})` : ""}
                  </p>
                )}
                <p className="flex items-center gap-1.5 font-mono text-[11px]"><CalendarClock className="h-3.5 w-3.5 text-blue-600" /> {shortDateTime(m.scheduledAt)}</p>
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                {m.status !== "CANCELLED" && (
                  <a href={m.meetingUrl} target="_blank" rel="noreferrer" className="flex-1">
                    <Button size="sm" className="w-full">
                      <Video className="h-4 w-4" /> {t("Join Meeting", "बैठक में जुड़ें")} <ExternalLink className="h-3.5 w-3.5" />
                    </Button>
                  </a>
                )}
                <Button size="sm" variant="outline" onClick={() => copyLink(m)}>
                  <Copy className="h-3.5 w-3.5" /> {copiedId === m.id ? t("Copied!", "कॉपी हो गया!") : t("Copy Link", "लिंक कॉपी करें")}
                </Button>
              </div>

              {canSchedule && m.status !== "COMPLETED" && m.status !== "CANCELLED" && (
                <div className="mt-3 flex gap-2 border-t border-[var(--border)] pt-3">
                  <Button size="sm" variant="secondary" onClick={() => updateStatus(m.id, "COMPLETED")}>
                    <CheckCircle2 className="h-3.5 w-3.5" /> {t("Mark Completed", "पूर्ण चिह्नित करें")}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => updateStatus(m.id, "CANCELLED")}>
                    <XCircle className="h-3.5 w-3.5" /> {t("Cancel", "रद्द करें")}
                  </Button>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
