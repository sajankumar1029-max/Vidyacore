"use client";

import React, { useEffect, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import {
  ZoomIn,
  ZoomOut,
  Check,
  X,
  MessageSquarePlus,
  Trash2,
  Send,
  CheckCircle2,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { Badge, Button, Card, Input, LoadingState, PageHeader, Textarea } from "@/components/ui";

interface Annotation {
  id: string;
  x: number;
  y: number;
  type: "check" | "cross" | "comment";
  text: string;
  color: string;
}

interface QMark {
  label: string;
  maxMarks: number;
  awarded: number;
  comment: string;
}

interface SubListItem {
  id: string;
  status: string;
  marksAwarded: number | null;
  fileUrls: string[];
  textAnswer: string | null;
  student: { user: { fullName: string } };
  homeworkTitle: string;
  subjectName: string;
  maxMarks: number;
  questions: Array<{ label: string; prompt: string; maxMarks: number }>;
  corrections: Array<{
    version: number;
    totalMarks: number;
    generalFeedback: string | null;
    annotationsJson: Annotation[];
    questionMarks: QMark[];
  }>;
}

function GradingWorkspaceInner() {
  const sp = useSearchParams();
  const initialSubId = sp.get("submissionId");
  const [submissions, setSubmissions] = useState<SubListItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(initialSubId);
  const [loading, setLoading] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [tool, setTool] = useState<"check" | "cross" | "comment">("check");
  const [pinText, setPinText] = useState("Correct step (+1)");
  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const [qMarks, setQMarks] = useState<QMark[]>([]);
  const [feedback, setFeedback] = useState("");
  const [resubmit, setResubmit] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const loadList = async () => {
    setLoading(true);
    const res = await fetch("/api/homework");
    if (res.ok) {
      const d = await res.json();
      const flat: SubListItem[] = [];
      for (const hw of d.homeworks || []) {
        for (const s of hw.submissions || []) {
          flat.push({
            id: s.id,
            status: s.status,
            marksAwarded: s.marksAwarded,
            fileUrls: s.fileUrls || [],
            textAnswer: s.textAnswer,
            student: s.student,
            homeworkTitle: hw.title,
            subjectName: hw.subject.name,
            maxMarks: hw.maxMarks,
            questions: hw.questions || [],
            corrections: s.corrections || [],
          });
        }
      }
      setSubmissions(flat);
      const target = flat.find((f) => f.id === (selectedId || initialSubId)) || flat[0];
      if (target) {
        setSelectedId(target.id);
        hydrateEditor(target);
      }
    }
    setLoading(false);
  };

  const hydrateEditor = (sub: SubListItem) => {
    const latest = sub.corrections[0];
    setAnnotations(Array.isArray(latest?.annotationsJson) ? latest.annotationsJson : []);
    setFeedback(latest?.generalFeedback || "");
    if (Array.isArray(latest?.questionMarks) && latest.questionMarks.length > 0) {
      setQMarks(latest.questionMarks);
    } else if (sub.questions.length > 0) {
      setQMarks(sub.questions.map((q) => ({ label: q.label, maxMarks: q.maxMarks, awarded: q.maxMarks, comment: "" })));
    } else {
      setQMarks([{ label: "Q1", maxMarks: sub.maxMarks, awarded: sub.maxMarks, comment: "" }]);
    }
  };

  useEffect(() => {
    loadList();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activeSub = submissions.find((s) => s.id === selectedId);

  const handleCanvasClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width;
    const y = (e.clientY - rect.top) / rect.height;
    const color = tool === "check" ? "#059669" : tool === "cross" ? "#DC2626" : "#1E3A8A";
    const defaultLabel = tool === "check" ? "✓ Correct step" : tool === "cross" ? "✗ Revise step" : pinText;
    setAnnotations((prev) => [
      ...prev,
      { id: `${Date.now()}`, x, y, type: tool, text: pinText.trim() || defaultLabel, color },
    ]);
  };

  const totalAwarded = qMarks.reduce((acc, q) => acc + (Number(q.awarded) || 0), 0);

  const saveGrade = async () => {
    if (!activeSub) return;
    setSaving(true);
    setSavedNotice(null);
    try {
      const res = await fetch(`/api/submissions/${activeSub.id}/grade`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          annotations,
          questionMarks: qMarks,
          totalMarks: totalAwarded,
          generalFeedback: feedback,
          resubmitAsked: resubmit,
        }),
      });
      if (res.ok) {
        setSavedNotice("Corrected sheet returned! Student & Parent notified.");
        await loadList();
      }
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingState label="Opening digital answer-sheet workspace…" />;

  return (
    <>
      <PageHeader
        title="Digital Answer-Sheet Correction"
        description="Zoom handwritten scans, click directly on the sheet to annotate mistakes or ticks, and award step-wise partial marks."
      />

      {savedNotice && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4" /> {savedNotice}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Queue sidebar */}
        <Card className="p-4 xl:col-span-3">
          <p className="mb-3 text-xs font-bold uppercase tracking-wider text-[var(--fg-muted)]">
            Submissions ({submissions.length})
          </p>
          <div className="space-y-2">
            {submissions.map((s) => (
              <button
                key={s.id}
                onClick={() => {
                  setSelectedId(s.id);
                  hydrateEditor(s);
                  setSavedNotice(null);
                }}
                className={`w-full cursor-pointer rounded-xl border p-3 text-left transition-all ${
                  s.id === selectedId
                    ? "border-[#1E3A8A] bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/40"
                    : "border-[var(--border)] hover:bg-[var(--surface-muted)]/50"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate text-xs font-bold text-[var(--fg)]">{s.student.user.fullName}</p>
                  <Badge variant={s.status === "EVALUATED" ? "emerald" : "amber"}>
                    {s.marksAwarded !== null ? `${s.marksAwarded}/${s.maxMarks}` : s.status}
                  </Badge>
                </div>
                <p className="mt-1 truncate text-[11px] text-[var(--fg-muted)]">{s.homeworkTitle}</p>
              </button>
            ))}
          </div>
        </Card>

        {/* Annotated Image Canvas */}
        <Card className="flex flex-col p-4 xl:col-span-6">
          {!activeSub ? (
            <p className="p-10 text-center text-sm text-[var(--fg-muted)]">Select a submission to begin grading.</p>
          ) : (
            <>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    size="sm"
                    variant={tool === "check" ? "primary" : "outline"}
                    onClick={() => { setTool("check"); setPinText("✓ Correct step"); }}
                  >
                    <Check className="h-3.5 w-3.5" /> Tick
                  </Button>
                  <Button
                    size="sm"
                    variant={tool === "cross" ? "danger" : "outline"}
                    onClick={() => { setTool("cross"); setPinText("✗ Recheck sign/limit"); }}
                  >
                    <X className="h-3.5 w-3.5" /> Mistake
                  </Button>
                  <Button
                    size="sm"
                    variant={tool === "comment" ? "secondary" : "outline"}
                    onClick={() => { setTool("comment"); setPinText("Clarify derivation"); }}
                  >
                    <MessageSquarePlus className="h-3.5 w-3.5" /> Note
                  </Button>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button size="sm" variant="outline" onClick={() => setZoom((z) => Math.max(0.75, z - 0.15))}><ZoomOut className="h-3.5 w-3.5" /></Button>
                  <span className="w-12 text-center font-mono text-xs">{Math.round(zoom * 100)}%</span>
                  <Button size="sm" variant="outline" onClick={() => setZoom((z) => Math.min(2, z + 0.15))}><ZoomIn className="h-3.5 w-3.5" /></Button>
                </div>
              </div>

              <div className="mb-3 space-y-2">
                <Input
                  value={pinText}
                  onChange={(e) => setPinText(e.target.value)}
                  placeholder="Annotation label to stamp when clicking on sheet…"
                  className="h-9 text-xs"
                />
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--fg-muted)]">Hindi Presets:</span>
                  {[
                    { t: "check" as const, label: "✓ सही हल" },
                    { t: "cross" as const, label: "✗ सूत्र गलत" },
                    { t: "comment" as const, label: "अच्छा प्रयास" },
                    { t: "cross" as const, label: "पुनः हल करें" },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => { setTool(preset.t); setPinText(preset.label); }}
                      className="cursor-pointer rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]/60 px-2 py-0.5 text-[11px] font-medium hover:bg-blue-50 dark:hover:bg-blue-950/40"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="max-h-[650px] overflow-auto rounded-xl border border-[var(--border)] bg-slate-100 p-2 dark:bg-slate-900">
                <div
                  onClick={handleCanvasClick}
                  className="relative mx-auto cursor-crosshair select-none origin-top transition-transform"
                  style={{ width: `${zoom * 100}%` }}
                >
                  <img
                    src={activeSub.fileUrls[0] || "/images/sample-physics-sheet.jpg"}
                    alt="Student handwritten answer sheet"
                    className="w-full rounded-lg shadow-sm"
                    draggable={false}
                  />
                  {annotations.map((ann) => (
                    <div
                      key={ann.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        setAnnotations((prev) => prev.filter((a) => a.id !== ann.id));
                      }}
                      title="Click pin to remove"
                      className="group absolute flex max-w-[190px] cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold text-white shadow-lg"
                      style={{
                        left: `${ann.x * 100}%`,
                        top: `${ann.y * 100}%`,
                        backgroundColor: ann.color,
                        transform: "translate(-50%, -50%)",
                      }}
                    >
                      <span>{ann.text}</span>
                      <Trash2 className="hidden h-3 w-3 shrink-0 group-hover:block" />
                    </div>
                  ))}
                </div>
              </div>
              <p className="mt-2 text-[11px] text-[var(--fg-muted)]">
                Tip: Click anywhere on the scanned sheet to place an annotation pin. Click any placed pin to remove it.
              </p>
            </>
          )}
        </Card>

        {/* Step-wise Marking Panel */}
        <Card className="p-5 xl:col-span-3">
          {activeSub && (
            <div className="space-y-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-[var(--fg-muted)]">Step-wise Rubric</p>
                <p className="mt-1 text-sm font-bold text-[var(--fg)]">{activeSub.student.user.fullName}</p>
                <p className="text-xs text-[var(--fg-muted)]">{activeSub.subjectName}</p>
              </div>

              <div className="space-y-3">
                {qMarks.map((qm, idx) => (
                  <div key={idx} className="rounded-xl border border-[var(--border)] p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold">{qm.label}</span>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min={0}
                          max={qm.maxMarks}
                          step={0.5}
                          value={qm.awarded}
                          onChange={(e) => {
                            const val = Math.min(qm.maxMarks, Math.max(0, Number(e.target.value)));
                            setQMarks((prev) => prev.map((it, i) => (i === idx ? { ...it, awarded: val } : it)));
                          }}
                          className="h-8 w-16 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-center font-mono text-xs font-bold"
                        />
                        <span className="text-xs text-[var(--fg-muted)]">/ {qm.maxMarks}</span>
                      </div>
                    </div>
                    <input
                      type="text"
                      placeholder="Question remark…"
                      value={qm.comment}
                      onChange={(e) => setQMarks((prev) => prev.map((it, i) => (i === idx ? { ...it, comment: e.target.value } : it)))}
                      className="mt-2 h-8 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-xs"
                    />
                  </div>
                ))}
              </div>

              <div className="rounded-xl bg-[#1E3A8A]/10 p-3.5 text-center dark:bg-blue-950/50">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--fg-muted)]">Auto Total</p>
                <p className="mt-0.5 font-mono text-2xl font-bold text-[#1E3A8A] dark:text-blue-300">
                  {totalAwarded} / {activeSub.maxMarks}
                </p>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold">Overall Feedback</label>
                <Textarea
                  rows={3}
                  value={feedback}
                  onChange={(e) => setFeedback(e.target.value)}
                  placeholder="Write encouraging, constructive guidance…"
                />
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-xs">
                <input type="checkbox" checked={resubmit} onChange={(e) => setResubmit(e.target.checked)} className="h-4 w-4 accent-red-600" />
                <span>Request student resubmission</span>
              </label>

              <Button className="w-full" loading={saving} onClick={saveGrade}>
                <Send className="h-4 w-4" /> Return Evaluated Copy
              </Button>
            </div>
          )}
        </Card>
      </div>
    </>
  );
}

export default function TeacherGradingPage() {
  return (
    <AppShell>
      <Suspense fallback={<LoadingState />}>
        <GradingWorkspaceInner />
      </Suspense>
    </AppShell>
  );
}
