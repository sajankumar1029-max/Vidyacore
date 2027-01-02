"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, ClipboardList, Eye, FileCheck2, FileText, FolderOpen, Users, ImagePlus, Camera, FileUp, Trash2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import {
  ScreenshotDraftItem,
  ScreenshotQuestionUploader,
  safeReadJson,
} from "@/components/ScreenshotQuestionUploader";
import { QuestionAttachment } from "@/components/QuestionAttachment";
import { MathText } from "@/components/MathText";
import { PreSubmitReviewModal } from "@/components/PreSubmitReviewModal";
import { Badge, Button, Card, Input, PageHeader, Select, Textarea } from "@/components/ui";
import {
  ALL_EXAM_TRACK_OPTIONS,
  filterSubjectsForTrack,
  isSubjectAllowedForTrack,
  trackRuleLabel,
} from "@/lib/exam-tracks";

interface Catalog {
  subjects: Array<{ id: string; name: string; chapters: Array<{ id: string; name: string }> }>;
  batches: Array<{ id: string; name: string }>;
}
interface QLite {
  id: string;
  prompt: string;
  imageUrl?: string | null;
  type: string;
  difficulty: string;
  classLabel?: string | null;
  numericalAnswer?: number | null;
  subject: { name: string };
  chapter?: { name: string; classLabel?: string | null } | null;
  topic?: { name: string; subtopic?: string | null } | null;
  options?: Array<{ id: string; label: string; text: string; isCorrect?: boolean }>;
  solution?: { solutionText?: string | null } | null;
}
interface TestLite {
  id: string;
  title: string;
  code: string;
  examTrack: string;
  medium?: string;
  durationMinutes: number;
  totalMarks: number;
  approvalStatus: string;
  sections?: Array<{ _count?: { questions: number } }>;
}

export default function TeacherManagePage() {
  const [tab, setTab] = useState<"homework" | "test">("homework");
  const [catalog, setCatalog] = useState<Catalog>({ subjects: [], batches: [] });
  const [allowedTracks, setAllowedTracks] = useState<string[]>(["JEE_MAIN", "JEE_ADVANCED", "NEET", "CBSE"]);
  const [questions, setQuestions] = useState<QLite[]>([]);
  const [recentTests, setRecentTests] = useState<TestLite[]>([]);
  const [lastCreatedTest, setLastCreatedTest] = useState<TestLite | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [inlineNumVals, setInlineNumVals] = useState<Record<string, string>>({});
  const [savingAnsId, setSavingAnsId] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // HW form
  const [hwTitle, setHwTitle] = useState("");
  const [hwDesc, setHwDesc] = useState("");
  const [hwSubj, setHwSubj] = useState("");
  const [hwChap, setHwChap] = useState("");
  const [hwBatch, setHwBatch] = useState("");
  const [hwMarks, setHwMarks] = useState(20);
  const [hwMedium, setHwMedium] = useState("ENGLISH");
  const [hwDue, setHwDue] = useState(() => new Date(Date.now() + 4 * 86400000).toISOString().slice(0, 10));
  const [hwFileUrl, setHwFileUrl] = useState<string | null>(null);
  const [hwFileName, setHwFileName] = useState<string | null>(null);
  const [hwUploading, setHwUploading] = useState(false);

  // Test form
  const [tTitle, setTTitle] = useState("");
  const [tTrack, setTTrack] = useState("JEE_MAIN");
  const [tCat, setTCat] = useState("WEEKLY");
  const [tMedium, setTMedium] = useState("ENGLISH");
  const [tDur, setTDur] = useState(30);
  const [tStartAt, setTStartAt] = useState(() => {
    const d = new Date();
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 16);
  });
  const [tEndAt, setTEndAt] = useState(() => {
    const d = new Date(Date.now() + 30 * 60_000);
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 16);
  });
  const [tBatch, setTBatch] = useState("");
  const [tPos, setTPos] = useState(4);
  const [tNeg, setTNeg] = useState(1);
  const [tAllIndia, setTAllIndia] = useState(false);
  const [tPublish, setTPublish] = useState(true);
  const [selectedQs, setSelectedQs] = useState<string[]>([]);

  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const urlTab = sp.get("tab");
    const urlQIds = (sp.get("qIds") || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (urlTab === "test" || urlQIds.length > 0) {
      setTab("test");
    }
    if (urlQIds.length > 0) {
      setSelectedQs(urlQIds);
      setMsg(`Loaded ${urlQIds.length} question(s) from the shared Question Library — set test details & schedule below!`);
    }

    Promise.all([
      fetch("/api/catalog").then((r) => r.json()),
      fetch("/api/questions?limit=250").then((r) => r.json()),
      fetch("/api/tests").then((r) => r.json()),
    ]).then(([cat, qRes, tRes]) => {
      setCatalog({ subjects: cat.subjects || [], batches: cat.batches || [] });
      setQuestions(qRes.questions || []);
      setRecentTests(tRes.tests || []);
      const tAllowed: string[] =
        Array.isArray(cat.currentTeacherAllowedTracks) && cat.currentTeacherAllowedTracks.length > 0
          ? cat.currentTeacherAllowedTracks
          : ["JEE_MAIN", "JEE_ADVANCED", "NEET", "CBSE"];
      setAllowedTracks(tAllowed);
      setTTrack((prev) => (tAllowed.includes(prev) ? prev : tAllowed[0]));
      if (cat.subjects?.[0]) setHwSubj(cat.subjects[0].id);
      if (cat.batches?.[0]) {
        setHwBatch(cat.batches[0].id);
        setTBatch(cat.batches[0].id);
      }
    });
  }, []);

  const activeSubject = catalog.subjects.find((s) => s.id === hwSubj);

  const handleHwFileUpload = async (file?: File | null) => {
    if (!file) return;
    setHwUploading(true);
    setErr(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("folder", "homework");
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const d = await safeReadJson(res);
      if (!res.ok || !d.fileUrl) {
        setErr(String(d.error || "Failed to upload homework file."));
      } else {
        setHwFileUrl(String(d.fileUrl));
        setHwFileName(file.name);
      }
    } catch {
      setErr("Network error while uploading homework file.");
    } finally {
      setHwUploading(false);
    }
  };

  const createHomework = async (e: React.FormEvent) => {
    e.preventDefault();
    const descFinal =
      hwDesc.trim() ||
      (hwFileUrl ? `Please solve the attached question sheet (${hwFileName || "file"}).` : "");
    if (descFinal.length < 5) {
      setErr("Add homework instructions or attach a photo / PDF question sheet.");
      return;
    }
    setSaving(true);
    setMsg(null);
    setErr(null);
    try {
      const res = await fetch("/api/homework", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: hwTitle,
          description: descFinal,
          subjectId: hwSubj,
          chapterId: hwChap || undefined,
          batchId: hwBatch || undefined,
          medium: hwMedium,
          maxMarks: Number(hwMarks),
          dueDate: hwDue,
          questionPaperUrl: hwFileUrl || undefined,
        }),
      });
      const d = await safeReadJson(res);
      if (!res.ok) setErr(String(d.error || "Failed to create homework"));
      else {
        const createdTitle = (d.homework as { title?: string } | undefined)?.title || hwTitle;
        setMsg(`Homework "${createdTitle}" created & batch students notified.`);
        setHwTitle("");
        setHwDesc("");
        setHwFileUrl(null);
        setHwFileName(null);
      }
    } finally {
      setSaving(false);
    }
  };

  const isQAnswered = (q: QLite) => {
    const isNum = q.type === "INTEGER" || q.type === "NUMERICAL";
    if (isNum) {
      if (q.numericalAnswer === null || q.numericalAnswer === undefined) return false;
      if (!Number.isFinite(q.numericalAnswer)) return false;
      if (q.type === "INTEGER" && !Number.isInteger(q.numericalAnswer)) return false;
      return true;
    }
    return Boolean(q.options?.some((o) => o.isCorrect));
  };

  const saveQAnswer = async (
    q: QLite,
    payload: { correctOptions?: string[]; numericalAnswer?: number | null }
  ) => {
    setSavingAnsId(q.id);
    setErr(null);
    try {
      const res = await fetch(`/api/questions/${q.id}/answer`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const d = await safeReadJson(res);
      if (!res.ok) {
        setErr(String(d.error || "Unable to save answer."));
        return;
      }
      const updated = d.question as QLite | undefined;
      if (updated) {
        setQuestions((prev) =>
          prev.map((item) =>
            item.id === q.id
              ? { ...item, numericalAnswer: updated.numericalAnswer, options: updated.options }
              : item
          )
        );
      }
      setInlineNumVals((prev) => {
        const copy = { ...prev };
        delete copy[q.id];
        return copy;
      });
      setMsg("Answer marked and saved!");
    } finally {
      setSavingAnsId(null);
    }
  };

  const formatScheduleWindow = () => {
    const fmt = (raw: string) => {
      const d = new Date(raw);
      return Number.isNaN(d.getTime())
        ? ""
        : d.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
    };
    const s = tStartAt ? fmt(tStartAt) : "";
    const e = tEndAt ? fmt(tEndAt) : "";
    if (!s && !e) return "";
    return `${s || "—"} → ${e || "—"}`;
  };

  const openReviewForSchedule = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!tTitle.trim()) {
      setErr("Enter a Test Title before reviewing & scheduling the CBT exam.");
      return;
    }
    if (!tStartAt || !tEndAt) {
      setErr("Set both Exam Start Time and Exam End Time before reviewing.");
      return;
    }
    const startMs = new Date(tStartAt).getTime();
    const endMs = new Date(tEndAt).getTime();
    if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
      setErr("Exam End Time must be later than Exam Start Time.");
      return;
    }
    if (selectedQs.length === 0) {
      setErr("Select at least one question to review.");
      return;
    }
    setErr(null);
    setReviewOpen(true);
  };

  const createTest = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (selectedQs.length === 0) {
      setErr("Select at least one question from the bank.");
      return;
    }
    setSaving(true);
    setMsg(null);
    setErr(null);
    try {
      const res = await fetch("/api/tests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: tTitle,
          examTrack: tTrack,
          category: tCat,
          medium: tMedium,
          durationMinutes: Number(tDur),
          batchIds: tBatch ? [tBatch] : [],
          questionIds: selectedQs,
          positiveMarks: Number(tPos),
          negativeMarks: Number(tNeg),
          isAllIndia: tAllIndia,
          publishNow: tPublish,
          scheduledStartAt: tStartAt ? new Date(tStartAt).toISOString() : undefined,
          scheduledEndAt: tEndAt ? new Date(tEndAt).toISOString() : undefined,
        }),
      });
      const d = await res.json();
      if (!res.ok) setErr(d.error || "Failed to create test");
      else {
        const created: TestLite = {
          id: d.test.id,
          title: d.test.title,
          code: d.test.code,
          examTrack: d.test.examTrack || tTrack,
          medium: d.test.medium || tMedium,
          durationMinutes: Number(d.test.durationMinutes || tDur),
          totalMarks: Number(d.test.totalMarks || selectedQs.length * tPos),
          approvalStatus: d.test.approvalStatus,
        };
        setLastCreatedTest(created);
        setRecentTests((prev) => [created, ...prev.filter((t) => t.id !== created.id)]);
        setMsg(`Test "${d.test.title}" saved with status ${d.test.approvalStatus}.`);
        setTTitle("");
        setSelectedQs([]);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell>
      <PageHeader
        title="Create Homework & Online Tests"
        description="Assign subjective homework to batches or assemble CBT examinations directly from the centralized question bank."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/teacher/combined-tests">
              <Button variant="outline" size="sm">
                <Users className="h-3.5 w-3.5" /> Combined Paper (Multi-Teacher)
              </Button>
            </Link>
            <div className="flex rounded-xl bg-[var(--surface-muted)] p-1 text-xs font-semibold">
              <button onClick={() => setTab("homework")} className={`cursor-pointer rounded-lg px-4 py-1.5 ${tab === "homework" ? "bg-[var(--surface)] shadow-xs" : "text-[var(--fg-muted)]"}`}>
                <ClipboardList className="mr-1.5 inline h-3.5 w-3.5" /> Homework
              </button>
              <button onClick={() => setTab("test")} className={`cursor-pointer rounded-lg px-4 py-1.5 ${tab === "test" ? "bg-[var(--surface)] shadow-xs" : "text-[var(--fg-muted)]"}`}>
                <FileCheck2 className="mr-1.5 inline h-3.5 w-3.5" /> CBT Test
              </button>
            </div>
          </div>
        }
      />

      {msg && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" /> {msg}
        </div>
      )}
      {lastCreatedTest && (
        <Card className="mb-5 flex flex-wrap items-center justify-between gap-4 border-2 border-[#1E3A8A]/30 bg-blue-50/50 p-4 dark:bg-blue-950/25">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="emerald">CBT Created</Badge>
              <Badge variant="cobalt">{lastCreatedTest.code}</Badge>
              <Badge variant="neutral">{lastCreatedTest.approvalStatus.replace("_", " ")}</Badge>
            </div>
            <p className="mt-1.5 text-sm font-bold text-[var(--fg)]">{lastCreatedTest.title}</p>
            <p className="text-[11px] text-[var(--fg-muted)]">
              {lastCreatedTest.durationMinutes} min · {lastCreatedTest.totalMarks} marks — check equations, diagrams, options &amp; answer key before students attempt it.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href={`/teacher/combined-tests?testId=${lastCreatedTest.id}`}>
              <Button type="button" variant="outline">
                <Users className="h-4 w-4" /> + Add Subject Teachers
              </Button>
            </Link>
            <Link href={`/teacher/tests/${lastCreatedTest.id}/preview`}>
              <Button type="button">
                <Eye className="h-4 w-4" /> Preview CBT Exam
              </Button>
            </Link>
            <Link href={`/teacher/tests/${lastCreatedTest.id}/preview?mode=paper`}>
              <Button type="button" variant="outline">
                <FileText className="h-4 w-4" /> Full Paper View
              </Button>
            </Link>
          </div>
        </Card>
      )}
      {err && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700">{err}</div>
      )}

      {tab === "homework" ? (
        <Card className="max-w-3xl p-6">
          <form onSubmit={createHomework} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold">Assignment Title</label>
              <Input required value={hwTitle} onChange={(e) => setHwTitle(e.target.value)} placeholder="e.g. Electrostatics Numerical Sheet 03" />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1.5 block text-xs font-semibold">Subject</label>
                <Select value={hwSubj} onChange={(e) => { setHwSubj(e.target.value); setHwChap(""); }}>
                  {catalog.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </Select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold">Chapter</label>
                <Select value={hwChap} onChange={(e) => setHwChap(e.target.value)}>
                  <option value="">All / General</option>
                  {(activeSubject?.chapters || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </Select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold">Assign Batch</label>
                <Select value={hwBatch} onChange={(e) => setHwBatch(e.target.value)}>
                  {catalog.batches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1.5 block text-xs font-semibold">Max Marks</label>
                <Input type="number" min={1} value={hwMarks} onChange={(e) => setHwMarks(Number(e.target.value))} />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold">Submission Deadline</label>
                <Input type="date" value={hwDue} onChange={(e) => setHwDue(e.target.value)} />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold">Medium</label>
                <Select value={hwMedium} onChange={(e) => setHwMedium(e.target.value)}>
                  <option value="ENGLISH">English Medium</option>
                  <option value="HINDI">हिंदी माध्यम (Hindi)</option>
                  <option value="BILINGUAL">Bilingual (HI + EN)</option>
                </Select>
              </div>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold">
                Questions &amp; Instructions {hwFileUrl ? <span className="font-normal text-[var(--fg-muted)]">(optional — file attached)</span> : null}
              </label>
              <Textarea
                rows={4}
                required={!hwFileUrl}
                value={hwDesc}
                onChange={(e) => setHwDesc(e.target.value)}
                placeholder="Describe assignment prompts, required diagrams, and submission rules — or just attach a photo / PDF below…"
              />
            </div>

            {/* Attach Photo / Camera / PDF / Word / Any File to Homework */}
            <div className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface-muted)]/35 p-4">
              <p className="text-xs font-bold text-[var(--fg)]">
                Attach Question Paper (Photo, Screenshot, PDF, Word, Excel or Any File)
              </p>
              <p className="mt-0.5 text-[11px] text-[var(--fg-muted)]">
                Students in this batch will see your attached photo/PDF directly inside their Homework dashboard.
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2.5">
                <label className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-xl bg-[#1E3A8A] px-3.5 text-xs font-semibold text-white hover:bg-[#1E40AF]">
                  <FileUp className="h-4 w-4" />
                  {hwUploading ? "Uploading…" : "Choose Photo / PDF / File"}
                  <input
                    type="file"
                    className="hidden"
                    accept=".pdf,.png,.jpg,.jpeg,.webp,.gif,.doc,.docx,.ppt,.pptx,.xlsx,.xls,.csv,.txt,.rtf,.odt,image/*,application/pdf"
                    onChange={(e) => {
                      handleHwFileUpload(e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                </label>
                <label className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 text-xs font-semibold text-[var(--fg)] hover:bg-[var(--surface-muted)]">
                  <Camera className="h-4 w-4" /> Take Photo
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={(e) => {
                      handleHwFileUpload(e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                </label>
              </div>
              {hwFileUrl && (
                <div className="mt-3 space-y-2 rounded-xl border border-emerald-200 bg-white p-2.5 dark:border-emerald-900/50">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-emerald-700">
                    <span className="truncate">Attached: {hwFileName || "Homework file"}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setHwFileUrl(null);
                        setHwFileName(null);
                      }}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-0.5 text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Remove
                    </button>
                  </div>
                  <QuestionAttachment url={hwFileUrl} alt={hwFileName || "Homework attachment"} compact />
                </div>
              )}
            </div>

            <Button type="submit" loading={saving} disabled={hwUploading}>Assign Homework &amp; Notify Batch</Button>
          </form>
        </Card>
      ) : (
        <Card className="p-6">
          <form onSubmit={openReviewForSchedule} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="md:col-span-2">
                <label className="mb-1.5 block text-xs font-semibold">Test Title</label>
                <Input required value={tTitle} onChange={(e) => setTTitle(e.target.value)} placeholder="e.g. Monthly Physics & Maths Mock" />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold">Target Batch</label>
                <Select value={tBatch} onChange={(e) => setTBatch(e.target.value)}>
                  {catalog.batches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 md:grid-cols-6">
              <div>
                <label className="mb-1.5 block text-xs font-semibold">Track</label>
                <Select
                  value={tTrack}
                  onChange={(e) => {
                    const nextTrack = e.target.value;
                    setTTrack(nextTrack);
                    setSelectedQs((prev) =>
                      prev.filter((id) => {
                        const q = questions.find((x) => x.id === id);
                        return !q || isSubjectAllowedForTrack(q.subject.name, nextTrack);
                      })
                    );
                  }}
                >
                  {ALL_EXAM_TRACK_OPTIONS.filter((opt) => allowedTracks.includes(opt.value)).map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold">Category</label>
                <Select value={tCat} onChange={(e) => setTCat(e.target.value)}>
                  <option value="WEEKLY">Weekly</option>
                  <option value="MONTHLY">Monthly</option>
                  <option value="CHAPTER_WISE">Chapter-wise</option>
                  <option value="FULL_SYLLABUS">Full Syllabus</option>
                  <option value="ALL_INDIA">All India</option>
                </Select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold">Medium</label>
                <Select value={tMedium} onChange={(e) => setTMedium(e.target.value)}>
                  <option value="ENGLISH">English</option>
                  <option value="HINDI">हिंदी (Hindi)</option>
                  <option value="BILINGUAL">Bilingual</option>
                </Select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold">Duration (min)</label>
                <Input type="number" min={5} value={tDur} onChange={(e) => setTDur(Number(e.target.value))} />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold">+ Marks</label>
                <Input type="number" min={1} value={tPos} onChange={(e) => setTPos(Number(e.target.value))} />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold">− Negative</label>
                <Input type="number" min={0} value={tNeg} onChange={(e) => setTNeg(Number(e.target.value))} />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold">Exam Start Time</label>
                <Input type="datetime-local" value={tStartAt} onChange={(e) => setTStartAt(e.target.value)} required />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold">Exam End Time (Result publishes after this)</label>
                <Input type="datetime-local" value={tEndAt} onChange={(e) => setTEndAt(e.target.value)} required />
              </div>
            </div>
            <p className="-mt-2 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
              Results stay hidden until the Exam End Time passes. Once the exam ends, results auto-publish and each parent receives 1 email or SMS.
            </p>

            <div className="flex flex-wrap gap-6 text-xs">
              <label className="flex cursor-pointer items-center gap-2">
                <input type="checkbox" checked={tAllIndia} onChange={(e) => setTAllIndia(e.target.checked)} className="h-4 w-4 accent-[#1E3A8A]" />
                <span>Include in All India Test Series (AIR)</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input type="checkbox" checked={tPublish} onChange={(e) => setTPublish(e.target.checked)} className="h-4 w-4 accent-[#1E3A8A]" />
                <span>Submit for immediate approval / publish</span>
              </label>
            </div>

            <div className="rounded-xl border border-blue-200/70 bg-blue-50/40 px-3.5 py-2 text-xs font-semibold text-[#1E3A8A] dark:border-blue-900/50 dark:bg-blue-950/25 dark:text-blue-200">
              {trackRuleLabel(tTrack)}
            </div>

            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)]/30 p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-[var(--fg)]">
                    <ImagePlus className="mr-1.5 inline h-4 w-4 text-blue-600" />
                    Add Questions via Photo, PDF, Word (.docx), Excel/CSV or Any File (Auto-Arrange)
                  </p>
                  <p className="text-[11px] text-[var(--fg-muted)]">
                    Upload screenshots, question paper PDFs, Word docs, spreadsheets, or paste text/images — VidyaCore extracts &amp; separates Question and Options cleanly.
                  </p>
                </div>
              </div>
              <ScreenshotQuestionUploader
                subjects={filterSubjectsForTrack(catalog.subjects, tTrack)}
                defaultMedium={tMedium}
                examTrack={tTrack}
                saveLabel="Save Files & Auto-Add to Test"
                onSave={async (items: ScreenshotDraftItem[], onProgress) => {
                  const trackSubjs = filterSubjectsForTrack(catalog.subjects, tTrack);
                  const CHUNK = 5;
                  const newIds: string[] = [];
                  let totalSaved = 0;
                  let totalReused = 0;
                  const errs: string[] = [];

                  for (let start = 0; start < items.length; start += CHUNK) {
                    const chunk = items.slice(start, start + CHUNK).map((item) => {
                      const subj =
                        trackSubjs.find((s) => s.id === item.subjectId) ||
                        trackSubjs[0];
                      const chapId = item.chapterId || subj?.chapters[0]?.id || "";
                      return {
                        ...item,
                        subjectId: subj?.id || item.subjectId,
                        chapterId: chapId,
                        medium: item.medium || tMedium,
                        positiveMarks: Number(tPos),
                        negativeMarks: Number(tNeg),
                      };
                    });

                    onProgress?.(start, items.length);
                    const res = await fetch("/api/questions/bulk-save", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        questions: chunk,
                        examTrack: tTrack,
                        defaultMedium: tMedium,
                        positiveMarks: Number(tPos),
                        negativeMarks: Number(tNeg),
                      }),
                    });
                    const data = await safeReadJson(res);
                    if (!res.ok) {
                      throw new Error(
                        String(
                          data.error ||
                            `Failed saving batch ${start + 1}–${start + chunk.length} (${newIds.length} saved so far).`
                        )
                      );
                    }
                    if (Array.isArray(data.ids)) {
                      newIds.push(...data.ids.map(String));
                    }
                    totalSaved += Number(data.saved || 0);
                    totalReused += Number(data.reused || 0);
                    if (Array.isArray(data.errors) && data.errors.length > 0) {
                      errs.push(...data.errors.map(String));
                    }
                    onProgress?.(Math.min(start + CHUNK, items.length), items.length);
                  }

                  if (newIds.length === 0) {
                    throw new Error(errs[0] || "Could not save any uploaded questions.");
                  }

                  const qRes = await safeReadJson(await fetch("/api/questions?limit=250"));
                  setQuestions((qRes.questions as QLite[]) || []);
                  setSelectedQs((prev) => Array.from(new Set([...prev, ...newIds])));
                  setMsg(
                    `Saved ${totalSaved} new${totalReused ? ` (${totalReused} reused)` : ""} question(s) and added to this test!${errs.length ? ` (${errs.length} failed: ${errs[0]})` : ""}`
                  );
                }}
              />
            </div>

            <div className="border-t border-[var(--border)] pt-4">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-wider text-[var(--fg-muted)]">
                  Select Questions ({selectedQs.length} selected · {selectedQs.length * tPos} total marks · filtered for {tTrack.replace("_", " ")})
                </p>
                <Link href="/teacher/library">
                  <Button type="button" size="sm" variant="outline" className="h-7 gap-1.5 text-[11px]">
                    <FolderOpen className="h-3.5 w-3.5" />
                    Browse Question Library
                  </Button>
                </Link>
              </div>
              <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
                {questions
                  .filter((q) => isSubjectAllowedForTrack(q.subject.name, tTrack))
                  .map((q) => {
                  const checked = selectedQs.includes(q.id);
                  const isNum = q.type === "INTEGER" || q.type === "NUMERICAL";
                  const answered = isQAnswered(q);
                  const correctOpts = (q.options || []).filter((o) => o.isCorrect).map((o) => o.label);
                  const draftNum =
                    inlineNumVals[q.id] !== undefined
                      ? inlineNumVals[q.id]
                      : q.numericalAnswer !== null && q.numericalAnswer !== undefined
                      ? String(q.numericalAnswer)
                      : "";
                  const clsLabel = q.classLabel || q.chapter?.classLabel;
                  const crumbs = [
                    clsLabel,
                    q.chapter?.name,
                    q.topic?.name,
                    q.topic?.subtopic,
                  ].filter(Boolean);
                  return (
                    <div
                      key={q.id}
                      className={`rounded-xl border p-3 text-xs transition-colors ${
                        checked
                          ? answered
                            ? "border-[#1E3A8A] bg-blue-50/40 dark:bg-blue-950/25"
                            : "border-amber-400 bg-amber-50/30 dark:bg-amber-950/20"
                          : "border-[var(--border)]"
                      }`}
                    >
                      <label className="flex cursor-pointer items-start gap-3">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => setSelectedQs((prev) => (checked ? prev.filter((id) => id !== q.id) : [...prev, q.id]))}
                          className="mt-0.5 h-4 w-4 accent-[#1E3A8A]"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="mb-1 flex flex-wrap gap-1.5">
                            <Badge variant="cobalt">{q.subject.name}</Badge>
                            <Badge variant="neutral">{q.type}</Badge>
                            <Badge variant={q.difficulty === "HARD" ? "crimson" : "emerald"}>{q.difficulty}</Badge>
                            <Badge variant={answered ? "emerald" : "amber"}>
                              {answered
                                ? isNum
                                  ? `Ans: ${q.numericalAnswer}`
                                  : `Ans: ${correctOpts.join(", ")}`
                                : "Answer Optional"}
                            </Badge>
                            {q.imageUrl && <Badge variant="amber">Attachment</Badge>}
                          </div>
                          {crumbs.length > 0 && (
                            <p className="mb-1 text-[10px] font-medium text-[var(--fg-muted)]">
                              {crumbs.join(" › ")}
                            </p>
                          )}
                          <p className="line-clamp-2 text-[var(--fg)]"><MathText text={q.prompt} /></p>
                          {q.imageUrl && (
                            <div className="mt-1.5 max-w-xs">
                              <QuestionAttachment url={q.imageUrl} alt="Question preview" compact />
                            </div>
                          )}
                        </div>
                      </label>

                      {/* Direct inline answer marking when question is checked */}
                      {checked && (
                        <div className="mt-2.5 border-t border-[var(--border)]/70 pt-2 pl-7">
                          {isNum ? (
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                                {q.type === "INTEGER" ? "Integer Value (No Options):" : "Numerical Value (No Options):"}
                              </span>
                              <Input
                                type="number"
                                step={q.type === "INTEGER" ? "1" : "any"}
                                value={draftNum}
                                onChange={(e) => setInlineNumVals((p) => ({ ...p, [q.id]: e.target.value }))}
                                placeholder={q.type === "INTEGER" ? "e.g. 5" : "e.g. 12.5"}
                                className="h-7 w-28 bg-[var(--surface)] font-mono text-xs font-bold"
                              />
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={savingAnsId === q.id || draftNum.trim() === ""}
                                onClick={() => saveQAnswer(q, { numericalAnswer: Number(draftNum) })}
                                className="h-7 px-2.5 text-[11px]"
                              >
                                {savingAnsId === q.id ? "Saving…" : "Save Answer"}
                              </Button>
                            </div>
                          ) : (q.options || []).length > 0 ? (
                            <div className="space-y-1.5">
                              <span className="block text-[10px] font-semibold uppercase text-[var(--fg-muted)]">
                                Options (Tap correct answer):
                              </span>
                              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                                {(q.options || []).map((o) => {
                                  const isMulti = q.type === "MULTIPLE_CHOICE";
                                  const nextLabels = isMulti
                                    ? o.isCorrect
                                      ? correctOpts.filter((l) => l !== o.label)
                                      : [...correctOpts, o.label]
                                    : [o.label];
                                  return (
                                    <button
                                      key={o.id}
                                      type="button"
                                      disabled={savingAnsId === q.id}
                                      onClick={() => {
                                        if (nextLabels.length === 0) return;
                                        saveQAnswer(q, { correctOptions: nextLabels });
                                      }}
                                      className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left text-[11px] transition-colors ${
                                        o.isCorrect
                                          ? "border-emerald-600 bg-emerald-50 font-semibold text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200"
                                          : "border-[var(--border)] bg-[var(--surface)] text-[var(--fg)] hover:border-[#1E3A8A]"
                                      }`}
                                    >
                                      <span
                                        className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded font-mono text-[10px] font-bold ${
                                          o.isCorrect
                                            ? "bg-emerald-600 text-white"
                                            : "bg-[var(--surface-muted)] text-[var(--fg-muted)]"
                                        }`}
                                      >
                                        {o.label}
                                      </span>
                                      <span className="min-w-0 flex-1 truncate">
                                        <MathText text={o.text} />
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          ) : null}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="submit"
                disabled={saving || selectedQs.length === 0}
              >
                <Eye className="h-4 w-4" /> Review Questions ({selectedQs.length})
              </Button>
              <span className="text-[11px] text-[var(--fg-muted)]">
                The <strong>Save &amp; Schedule CBT Exam</strong> option appears after you review the questions.
              </span>
            </div>
          </form>
        </Card>
      )}

      {tab === "test" && recentTests.length > 0 && (
        <Card className="mt-6 max-w-4xl p-5">
          <div className="mb-3">
            <h2 className="text-base font-bold text-[var(--fg)]">Recent CBT Tests — Preview</h2>
            <p className="text-xs text-[var(--fg-muted)]">
              Open any created CBT exam as a student would see it, or switch to Full Paper view with Answer Key toggle.
            </p>
          </div>
          <div className="divide-y divide-[var(--border)]">
            {recentTests.slice(0, 12).map((t) => {
              const qCount = (t.sections || []).reduce((sum, s) => sum + (s._count?.questions || 0), 0);
              return (
                <div key={t.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="cobalt">{t.code}</Badge>
                      <Badge
                        variant={
                          t.approvalStatus === "PUBLISHED"
                            ? "emerald"
                            : t.approvalStatus === "PENDING_APPROVAL"
                            ? "amber"
                            : "neutral"
                        }
                      >
                        {t.approvalStatus.replace("_", " ")}
                      </Badge>
                      {t.medium && <Badge variant="neutral">{t.medium}</Badge>}
                    </div>
                    <p className="mt-1 truncate text-sm font-semibold text-[var(--fg)]">{t.title}</p>
                    <p className="text-[11px] text-[var(--fg-muted)]">
                      {t.examTrack.replace("_", " ")} · {t.durationMinutes} min · {t.totalMarks} marks
                      {qCount > 0 ? ` · ${qCount} Qs` : ""}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-2">
                    <Link href={`/teacher/combined-tests?testId=${t.id}`}>
                      <Button type="button" size="sm" variant="outline" title="Invite other subject teachers to add questions">
                        <Users className="h-3.5 w-3.5" /> + Teachers
                      </Button>
                    </Link>
                    <Link href={`/teacher/tests/${t.id}/preview`}>
                      <Button type="button" size="sm" variant="outline">
                        <Eye className="h-3.5 w-3.5" /> Preview CBT
                      </Button>
                    </Link>
                    <Link href={`/teacher/tests/${t.id}/preview?mode=paper`}>
                      <Button type="button" size="sm" variant="outline" title="Full printable paper">
                        <FileText className="h-3.5 w-3.5" /> Paper
                      </Button>
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      <PreSubmitReviewModal
        open={reviewOpen}
        onClose={() => setReviewOpen(false)}
        title={tTitle.trim() || "Untitled CBT Exam"}
        subtitle={`${tTrack.replace("_", " ")} · ${tMedium} · ${catalog.batches.find((b) => b.id === tBatch)?.name || "All / Selected Batch"}${formatScheduleWindow() ? ` · ${formatScheduleWindow()}` : ""}`}
        metaChips={[tCat.replace("_", " "), tPublish ? "Submit / Publish" : "Draft"]}
        durationMinutes={Number(tDur)}
        totalMarks={selectedQs.length * Number(tPos)}
        questions={selectedQs
          .map((id) => questions.find((q) => q.id === id))
          .filter((q): q is QLite => Boolean(q))
          .map((q) => ({
            key: q.id,
            subjectName: q.subject.name,
            type: q.type,
            difficulty: q.difficulty,
            prompt: q.prompt,
            imageUrl: q.imageUrl,
            positiveMarks: Number(tPos),
            negativeMarks: Number(tNeg),
            numericalAnswer: q.numericalAnswer,
            options: q.options?.map((o) => ({ label: o.label, text: o.text, isCorrect: o.isCorrect })),
            solutionText: q.solution?.solutionText || null,
          }))}
        confirmLabel="Save & Schedule CBT Exam"
        confirmLoading={saving}
        onRemoveQuestion={(qId) => setSelectedQs((prev) => prev.filter((id) => id !== qId))}
        onConfirm={async () => {
          if (!tTitle.trim()) {
            setReviewOpen(false);
            setErr("Enter a Test Title before saving the CBT exam.");
            return;
          }
          setReviewOpen(false);
          await createTest();
        }}
        isHindi={tMedium === "HINDI"}
      />
    </AppShell>
  );
}
