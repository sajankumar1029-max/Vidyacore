"use client";

import React, { useEffect, useState } from "react";
import { Upload, CheckCircle2, Clock, FileText, Eye } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageContext";
import { Badge, Button, Card, EmptyState, LoadingState, PageHeader, Textarea } from "@/components/ui";
import { localizeMediumBadge, localizeStatus } from "@/lib/i18n";
import { shortDate } from "@/lib/utils";

interface HWItem {
  id: string;
  title: string;
  description: string;
  instructions: string | null;
  homeworkType: string;
  medium?: string;
  maxMarks: number;
  dueDate: string;
  modelSolutionText: string | null;
  subject: { name: string; color: string };
  chapter?: { name: string } | null;
  teacher: { user: { fullName: string } };
  submissions: Array<{
    id: string;
    status: string;
    textAnswer: string | null;
    fileUrls: string[];
    marksAwarded: number | null;
    submittedAt: string | null;
    corrections: Array<{
      totalMarks: number;
      maxMarks: number;
      generalFeedback: string | null;
      questionMarks: Array<{ label: string; maxMarks: number; awarded: number; comment?: string }>;
      annotationsJson: Array<{ id: string; x: number; y: number; text: string; color: string }>;
    }>;
  }>;
}

function StudentHomeworkInner() {
  const { lang, t } = useLang();
  const [items, setItems] = useState<HWItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [textAnswer, setTextAnswer] = useState("");
  const [uploadedUrls, setUploadedUrls] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [inspectSub, setInspectSub] = useState<HWItem | null>(null);

  const load = async () => {
    setLoading(true);
    const res = await fetch("/api/homework");
    if (res.ok) {
      const d = await res.json();
      setItems(d.homeworks || []);
    }
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("folder", "homework");
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const d = await res.json();
      if (res.ok) setUploadedUrls((prev) => [...prev, d.fileUrl]);
      else alert(d.error || t("Upload failed", "अपलोड विफल"));
    } finally {
      setUploading(false);
    }
  };

  const submitHw = async (hwId: string) => {
    setSubmitting(true);
    try {
      const res = await fetch(`/api/homework/${hwId}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ textAnswer, fileUrls: uploadedUrls }),
      });
      if (res.ok) {
        setActiveId(null);
        setTextAnswer("");
        setUploadedUrls([]);
        await load();
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <PageHeader
        title={t("Homework & Evaluated Answer Sheets", "गृहकार्य एवं जाँची गई उत्तर-पुस्तिकाएँ")}
        description={t(
          "Upload scanned handwritten sheets or PDFs and review teacher annotations & step-wise marks.",
          "स्कैन की गई हस्तलिखित उत्तर-पुस्तिका या PDF अपलोड करें और शिक्षक की टिप्पणियाँ व चरण-वार अंक देखें।"
        )}
      />

      {loading ? (
        <LoadingState label={t("Loading assignments…", "गृहकार्य लोड हो रहे हैं…")} />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<FileText className="h-5 w-5" />}
          title={t("No homework assigned yet", "अभी कोई गृहकार्य नहीं दिया गया है")}
          description={t("Assignments for your medium and batch will appear here.", "आपके माध्यम और बैच के गृहकार्य यहाँ दिखाई देंगे।")}
        />
      ) : (
        <div className="space-y-4">
          {items.map((hw) => {
            const sub = hw.submissions[0];
            const corr = sub?.corrections[0];
            const isOpen = activeId === hw.id;
            return (
              <Card key={hw.id} className="p-5">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="cobalt">{hw.subject.name}</Badge>
                      {hw.medium && (
                        <Badge variant={hw.medium === "HINDI" ? "amber" : "teal"}>
                          {localizeMediumBadge(hw.medium, lang)}
                        </Badge>
                      )}
                      {hw.chapter && <Badge variant="neutral">{hw.chapter.name}</Badge>}
                      <Badge
                        variant={
                          sub?.status === "EVALUATED"
                            ? "emerald"
                            : sub?.status === "SUBMITTED" || sub?.status === "LATE"
                            ? "teal"
                            : sub?.status === "RESUBMIT_REQUESTED"
                            ? "crimson"
                            : "amber"
                        }
                      >
                        {localizeStatus(sub ? sub.status : "PENDING", lang)}
                      </Badge>
                    </div>
                    <h3 className="mt-2 text-base font-bold text-[var(--fg)]">{hw.title}</h3>
                    <p className="mt-1 text-xs text-[var(--fg-muted)]">{hw.description}</p>
                    <p className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px] text-[var(--fg-muted)]">
                      <span>{t("Faculty", "शिक्षक")}: {hw.teacher.user.fullName}</span>
                      <span className="flex items-center gap-1"><Clock className="h-3 w-3" /> {t("Due", "अंतिम तिथि")} {shortDate(hw.dueDate)}</span>
                      <span>{t("Max", "पूर्णांक")} {hw.maxMarks} {t("marks", "अंक")}</span>
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-col items-end gap-2">
                    {sub?.marksAwarded !== null && sub?.marksAwarded !== undefined && (
                      <div className="rounded-xl bg-emerald-50 px-3 py-1.5 text-sm font-bold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                        {sub.marksAwarded} / {hw.maxMarks}
                      </div>
                    )}
                    <div className="flex gap-2">
                      {sub && (sub.fileUrls.length > 0 || corr) && (
                        <Button size="sm" variant="outline" onClick={() => setInspectSub(hw)}>
                          <Eye className="h-3.5 w-3.5" /> {t("View Sheet", "उत्तर-पुस्तिका देखें")}
                        </Button>
                      )}
                      <Button size="sm" onClick={() => setActiveId(isOpen ? null : hw.id)}>
                        <Upload className="h-3.5 w-3.5" /> {sub ? t("Re-submit", "पुनः जमा करें") : t("Submit Work", "उत्तर जमा करें")}
                      </Button>
                    </div>
                  </div>
                </div>

                {corr && (
                  <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 text-xs dark:border-emerald-900 dark:bg-emerald-950/25">
                    <p className="flex items-center gap-1.5 font-bold text-emerald-800 dark:text-emerald-300">
                      <CheckCircle2 className="h-4 w-4" /> {t("Teacher Feedback", "शिक्षक टिप्पणी")}
                    </p>
                    <p className="mt-1 text-[var(--fg)]">{corr.generalFeedback || t("Good effort! Check step-wise breakdown.", "अच्छा प्रयास! चरण-वार अंक देखें।")}</p>
                    {Array.isArray(corr.questionMarks) && corr.questionMarks.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {corr.questionMarks.map((qm, i) => (
                          <span key={i} className="rounded-lg bg-[var(--surface)] px-2.5 py-1 font-mono text-[11px] font-semibold">
                            {qm.label}: {qm.awarded}/{qm.maxMarks}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {isOpen && (
                  <div className="mt-4 space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/40 p-4">
                    <Textarea
                      rows={3}
                      placeholder={t("Write your text answer or notes for the teacher…", "अपना उत्तर या शिक्षक के लिए नोट यहाँ लिखें…")}
                      value={textAnswer}
                      onChange={(e) => setTextAnswer(e.target.value)}
                    />
                    <div className="flex flex-wrap items-center gap-3">
                      <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-blue-400 bg-[var(--surface)] px-4 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-50 dark:text-blue-300">
                        <FileText className="h-4 w-4" />
                        {uploading ? t("Uploading…", "अपलोड हो रहा है…") : t("Upload PDF / Scanned Sheet", "PDF / स्कैन उत्तर-पुस्तिका अपलोड करें")}
                        <input type="file" className="hidden" accept=".pdf,.png,.jpg,.jpeg,.webp" onChange={handleFileUpload} />
                      </label>
                      {uploadedUrls.map((u) => (
                        <Badge key={u} variant="teal">{t("Attached ✓", "संलग्न ✓")}</Badge>
                      ))}
                    </div>
                    <div className="flex justify-end gap-2">
                      <Button variant="ghost" size="sm" onClick={() => setActiveId(null)}>{t("Cancel", "रद्द करें")}</Button>
                      <Button size="sm" loading={submitting} onClick={() => submitHw(hw.id)}>
                        {t("Confirm Submission", "जमा करें")}
                      </Button>
                    </div>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {/* Annotated Sheet Modal */}
      {inspectSub && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <Card className="max-h-[90vh] w-full max-w-3xl overflow-y-auto p-6">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="font-display text-lg font-bold">{inspectSub.title}</h3>
              <Button variant="outline" size="sm" onClick={() => setInspectSub(null)}>{t("Close", "बंद करें")}</Button>
            </div>
            {inspectSub.submissions[0]?.fileUrls[0] && (
              <div className="relative overflow-hidden rounded-xl border border-[var(--border)] bg-slate-50">
                <img
                  src={inspectSub.submissions[0].fileUrls[0]}
                  alt="Submitted handwritten answer sheet"
                  className="w-full"
                />
                {(inspectSub.submissions[0]?.corrections[0]?.annotationsJson || []).map((ann) => (
                  <div
                    key={ann.id}
                    className="absolute max-w-[200px] rounded-lg px-2 py-1 text-[11px] font-bold text-white shadow-md"
                    style={{ left: `${ann.x * 100}%`, top: `${ann.y * 100}%`, backgroundColor: ann.color || "#DC2626", transform: "translate(-50%, -50%)" }}
                  >
                    {ann.text}
                  </div>
                ))}
              </div>
            )}
            {inspectSub.modelSolutionText && (
              <div className="mt-4 rounded-xl bg-[var(--surface-muted)] p-4 text-xs whitespace-pre-line">
                <p className="mb-1 font-bold text-[#1E3A8A] dark:text-blue-300">{t("Model Solution", "मॉडल उत्तर")}</p>
                {inspectSub.modelSolutionText}
              </div>
            )}
          </Card>
        </div>
      )}
    </>
  );
}

export default function StudentHomeworkPage() {
  return (
    <AppShell>
      <StudentHomeworkInner />
    </AppShell>
  );
}
