"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, ClipboardList, FileCheck2, Users, ImagePlus } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import {
  ScreenshotDraftItem,
  ScreenshotQuestionUploader,
} from "@/components/ScreenshotQuestionUploader";
import { QuestionAttachment } from "@/components/QuestionAttachment";
import { Badge, Button, Card, Input, PageHeader, Select, Textarea } from "@/components/ui";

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
  subject: { name: string };
}

export default function TeacherManagePage() {
  const [tab, setTab] = useState<"homework" | "test">("homework");
  const [catalog, setCatalog] = useState<Catalog>({ subjects: [], batches: [] });
  const [questions, setQuestions] = useState<QLite[]>([]);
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

  // Test form
  const [tTitle, setTTitle] = useState("");
  const [tTrack, setTTrack] = useState("JEE_MAIN");
  const [tCat, setTCat] = useState("WEEKLY");
  const [tMedium, setTMedium] = useState("ENGLISH");
  const [tDur, setTDur] = useState(30);
  const [tBatch, setTBatch] = useState("");
  const [tPos, setTPos] = useState(4);
  const [tNeg, setTNeg] = useState(1);
  const [tAllIndia, setTAllIndia] = useState(false);
  const [tPublish, setTPublish] = useState(true);
  const [selectedQs, setSelectedQs] = useState<string[]>([]);

  useEffect(() => {
    Promise.all([
      fetch("/api/catalog").then((r) => r.json()),
      fetch("/api/questions").then((r) => r.json()),
    ]).then(([cat, qRes]) => {
      setCatalog({ subjects: cat.subjects || [], batches: cat.batches || [] });
      setQuestions(qRes.questions || []);
      if (cat.subjects?.[0]) setHwSubj(cat.subjects[0].id);
      if (cat.batches?.[0]) {
        setHwBatch(cat.batches[0].id);
        setTBatch(cat.batches[0].id);
      }
    });
  }, []);

  const activeSubject = catalog.subjects.find((s) => s.id === hwSubj);

  const createHomework = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    setErr(null);
    try {
      const res = await fetch("/api/homework", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: hwTitle,
          description: hwDesc,
          subjectId: hwSubj,
          chapterId: hwChap || undefined,
          batchId: hwBatch || undefined,
          medium: hwMedium,
          maxMarks: Number(hwMarks),
          dueDate: hwDue,
        }),
      });
      const d = await res.json();
      if (!res.ok) setErr(d.error || "Failed to create homework");
      else {
        setMsg(`Homework "${d.homework.title}" created & batch students notified.`);
        setHwTitle("");
        setHwDesc("");
      }
    } finally {
      setSaving(false);
    }
  };

  const createTest = async (e: React.FormEvent) => {
    e.preventDefault();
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
        }),
      });
      const d = await res.json();
      if (!res.ok) setErr(d.error || "Failed to create test");
      else {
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
          <CheckCircle2 className="h-4 w-4" /> {msg}
        </div>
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
              <label className="mb-1.5 block text-xs font-semibold">Questions &amp; Instructions</label>
              <Textarea rows={4} required value={hwDesc} onChange={(e) => setHwDesc(e.target.value)} placeholder="Describe assignment prompts, required diagrams, and submission rules…" />
            </div>
            <Button type="submit" loading={saving}>Assign Homework &amp; Notify Batch</Button>
          </form>
        </Card>
      ) : (
        <Card className="p-6">
          <form onSubmit={createTest} className="space-y-4">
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
                <Select value={tTrack} onChange={(e) => setTTrack(e.target.value)}>
                  <option value="JEE_MAIN">JEE Main</option>
                  <option value="JEE_ADVANCED">JEE Advanced</option>
                  <option value="NEET">NEET</option>
                  <option value="CBSE">CBSE</option>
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

            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)]/30 p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-[var(--fg)]">
                    <ImagePlus className="mr-1.5 inline h-4 w-4 text-blue-600" />
                    Add Questions via Photo, PDF, Word (.docx), Excel/CSV or Any File (Auto-Arrange)
                  </p>
                  <p className="text-[11px] text-[var(--fg-muted)]">
                    Upload screenshots, question paper PDFs, Word docs, spreadsheets, or paste text/images — VidyaCore extracts &amp; arranges questions in exam order automatically.
                  </p>
                </div>
              </div>
              <ScreenshotQuestionUploader
                subjects={catalog.subjects}
                defaultMedium={tMedium}
                examTrack={tTrack}
                saveLabel="Save Files & Auto-Add to Test"
                onSave={async (items: ScreenshotDraftItem[]) => {
                  const newIds: string[] = [];
                  for (const item of items) {
                    const subj = catalog.subjects.find((s) => s.id === item.subjectId) || catalog.subjects[0];
                    const chapId = item.chapterId || subj?.chapters[0]?.id;
                    if (!subj || !chapId) continue;
                    const res = await fetch("/api/questions", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        subjectId: subj.id,
                        chapterId: chapId,
                        examTrack: tTrack,
                        medium: item.medium || tMedium,
                        type: item.type,
                        difficulty: item.difficulty,
                        prompt: item.prompt,
                        imageUrl: item.imageUrl || undefined,
                        options: item.options,
                        numericalAnswer: item.numericalAnswer,
                        positiveMarks: Number(tPos),
                        negativeMarks: Number(tNeg),
                      }),
                    });
                    if (res.ok) {
                      const created = await res.json();
                      if (created.question?.id) newIds.push(created.question.id);
                    }
                  }
                  if (newIds.length > 0) {
                    const qRes = await fetch("/api/questions").then((r) => r.json());
                    setQuestions(qRes.questions || []);
                    setSelectedQs((prev) => Array.from(new Set([...prev, ...newIds])));
                    setMsg(`Saved & auto-arranged ${newIds.length} question(s) into this test!`);
                  }
                }}
              />
            </div>

            <div className="border-t border-[var(--border)] pt-4">
              <p className="mb-2 text-xs font-bold uppercase tracking-wider text-[var(--fg-muted)]">
                Select Questions ({selectedQs.length} selected · {selectedQs.length * tPos} total marks · auto-arranged by subject, type &amp; difficulty)
              </p>
              <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                {questions.map((q) => {
                  const checked = selectedQs.includes(q.id);
                  return (
                    <label key={q.id} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-xs ${checked ? "border-[#1E3A8A] bg-blue-50/50 dark:bg-blue-950/30" : "border-[var(--border)]"}`}>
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
                          {q.imageUrl && <Badge variant="amber">Attachment</Badge>}
                        </div>
                        <p className="line-clamp-2 text-[var(--fg)]">{q.prompt}</p>
                        {q.imageUrl && (
                          <div className="mt-1.5 max-w-xs">
                            <QuestionAttachment url={q.imageUrl} alt="Question preview" compact />
                          </div>
                        )}
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>

            <Button type="submit" loading={saving}>Save &amp; Schedule CBT Exam</Button>
          </form>
        </Card>
      )}
    </AppShell>
  );
}
