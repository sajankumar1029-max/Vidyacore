"use client";

import React, { useState, useRef } from "react";
import {
  Camera,
  ImagePlus,
  Sparkles,
  ArrowUp,
  ArrowDown,
  Trash2,
  CheckCircle2,
  Wand2,
} from "lucide-react";
import { Badge, Button, Input, Select, Textarea } from "./ui";
import { useLang } from "./LanguageContext";
import { sortQuestionsForExam } from "@/lib/question-parser";

export interface ScreenshotDraftItem {
  imageUrl: string;
  fileName?: string;
  prompt: string;
  type: string;
  difficulty: string;
  subjectId: string;
  chapterId: string;
  subjectName: string;
  medium: "ENGLISH" | "HINDI";
  options: Array<{ label: string; text: string; isCorrect: boolean }>;
  numericalAnswer: number | null;
  solutionText: string;
  ocrEngine?: string;
}

interface SubjectOpt {
  id: string;
  name: string;
  chapters: Array<{ id: string; name: string }>;
}

export function ScreenshotQuestionUploader({
  subjects,
  defaultSubjectId,
  defaultMedium = "ENGLISH",
  examTrack = "JEE_MAIN",
  saveLabel,
  onSave,
  onCancel,
}: {
  subjects: SubjectOpt[];
  defaultSubjectId?: string;
  defaultMedium?: string;
  examTrack?: string;
  saveLabel?: string;
  onSave: (items: ScreenshotDraftItem[]) => Promise<void>;
  onCancel?: () => void;
}) {
  const { t } = useLang();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [drafts, setDrafts] = useState<ScreenshotDraftItem[]>([]);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [info, setInfo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  const resolvedDefaultMedium =
    String(defaultMedium || "ENGLISH").toUpperCase() === "HINDI" ? "HINDI" : "ENGLISH";

  const uploadFiles = async (fileList: File[]) => {
    const imgs = fileList.filter(
      (f) => f.type.startsWith("image/") || /\.(png|jpe?g|webp)$/i.test(f.name)
    );
    if (imgs.length === 0) {
      setError(t("Please select PNG, JPG, or WEBP image files.", "कृपया PNG, JPG या WEBP छवि फ़ाइल चुनें।"));
      return;
    }
    setUploading(true);
    setError(null);
    setInfo(null);
    try {
      const fd = new FormData();
      for (const f of imgs) fd.append("files", f);
      fd.append("defaultMedium", resolvedDefaultMedium);
      if (defaultSubjectId) fd.append("defaultSubjectId", defaultSubjectId);
      fd.append("examTrack", examTrack);

      const res = await fetch("/api/questions/from-image", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || t("Image upload failed.", "छवि अपलोड विफल रहा।"));
        return;
      }
      const incoming: ScreenshotDraftItem[] = data.drafts || [];
      setDrafts((prev) => sortQuestionsForExam([...prev, ...incoming]));
      setInfo(data.message || t(`Uploaded & auto-arranged ${incoming.length} question(s).`, `${incoming.length} प्रश्न अपलोड और स्वतः व्यवस्थित किए गए।`));
    } catch {
      setError(t("Network error while uploading screenshot(s).", "स्क्रीनशॉट अपलोड करते समय नेटवर्क त्रुटि।"));
    } finally {
      setUploading(false);
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const items = Array.from(e.clipboardData?.items || []);
    const files: File[] = [];
    for (const it of items) {
      if (it.type.startsWith("image/")) {
        const f = it.getAsFile();
        if (f) files.push(f);
      }
    }
    if (files.length > 0) {
      e.preventDefault();
      uploadFiles(files);
    }
  };

  const handleAutoArrange = () => {
    setDrafts((prev) => sortQuestionsForExam(prev));
    setInfo(
      t(
        "Auto-arranged by Subject (Physics → Chemistry → Maths → Bio), Type (MCQ → Integer), and Difficulty (Easy → Hard).",
        "प्रश्नों को विषय, प्रकार और कठिनाई के क्रम में स्वतः व्यवस्थित कर दिया गया।"
      )
    );
  };

  const move = (idx: number, dir: -1 | 1) => {
    setDrafts((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const tmp = copy[idx];
      copy[idx] = copy[target];
      copy[target] = tmp;
      return copy;
    });
  };

  const updateDraft = (idx: number, patch: Partial<ScreenshotDraftItem>) => {
    setDrafts((prev) => prev.map((d, i) => (i === idx ? { ...d, ...patch } : d)));
  };

  const setCorrectOpt = (idx: number, label: string) => {
    setDrafts((prev) =>
      prev.map((d, i) => {
        if (i !== idx) return d;
        const isMulti = d.type === "MULTIPLE_CHOICE";
        return {
          ...d,
          options: d.options.map((o) =>
            isMulti
              ? o.label === label ? { ...o, isCorrect: !o.isCorrect } : o
              : { ...o, isCorrect: o.label === label }
          ),
        };
      })
    );
  };

  const handleSaveAll = async () => {
    if (drafts.length === 0) return;
    setSaving(true);
    setError(null);
    try {
      await onSave(drafts);
      setDrafts([]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to save screenshot questions.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4" onPaste={handlePaste}>
      {/* Dropzone / Camera / Paste Area */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          uploadFiles(Array.from(e.dataTransfer.files || []));
        }}
        className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-6 text-center transition-colors ${
          dragging
            ? "border-[#1E3A8A] bg-blue-50/70 dark:bg-blue-950/30"
            : "border-[var(--border)] bg-[var(--surface-muted)]/35"
        }`}
      >
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-[#1E3A8A] dark:bg-blue-950/60 dark:text-blue-300">
          <ImagePlus className="h-5 w-5" />
        </div>
        <p className="mt-2.5 text-sm font-bold text-[var(--fg)]">
          {uploading
            ? t("Uploading & auto-arranging screenshots…", "स्क्रीनशॉट अपलोड और व्यवस्थित हो रहे हैं…")
            : t("Drop, paste (Ctrl+V), or upload question photos / screenshots", "प्रश्न की फ़ोटो या स्क्रीनशॉट अपलोड, ड्रॉप या पेस्ट (Ctrl+V) करें")}
        </p>
        <p className="mt-1 text-xs text-[var(--fg-muted)]">
          {t(
            "Supports multiple PNG, JPG, or WEBP images (up to 20 at once). Automatically detects subject, type & orders questions.",
            "एक साथ 20 PNG/JPG/WEBP छवियाँ अपलोड करें। वेबसाइट विषय और क्रम स्वतः व्यवस्थित कर देगी।"
          )}
        </p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <Button
            type="button"
            size="sm"
            disabled={uploading}
            onClick={() => fileRef.current?.click()}
          >
            <ImagePlus className="h-4 w-4" /> {t("Choose Screenshots / Photos", "फ़ोटो / स्क्रीनशॉट चुनें")}
          </Button>
          <label className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--fg)] hover:bg-[var(--surface-muted)]">
            <Camera className="h-4 w-4" /> {t("Take Photo", "कैमरा से फ़ोटो लें")}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                if (e.target.files) uploadFiles(Array.from(e.target.files));
                e.target.value = "";
              }}
            />
          </label>
          <input
            ref={fileRef}
            type="file"
            multiple
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => {
              if (e.target.files) uploadFiles(Array.from(e.target.files));
              e.target.value = "";
            }}
          />
        </div>
      </div>

      {info && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" /> {info}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Auto-arranged Preview Queue */}
      {drafts.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-amber-500" />
              <p className="text-xs font-bold uppercase tracking-wider text-[var(--fg-muted)]">
                {t(`Auto-Arranged Preview (${drafts.length} questions)`, `स्वतः व्यवस्थित पूर्वावलोकन (${drafts.length} प्रश्न)`)}
              </p>
            </div>
            <Button type="button" size="sm" variant="outline" onClick={handleAutoArrange}>
              <Wand2 className="h-3.5 w-3.5" /> {t("Re-Auto-Arrange", "फिर स्वतः व्यवस्थित करें")}
            </Button>
          </div>

          <div className="max-h-[420px] space-y-3 overflow-y-auto pr-1">
            {drafts.map((d, idx) => {
              const isNumeric = d.type === "INTEGER" || d.type === "NUMERICAL";
              const subjObj = subjects.find((s) => s.id === d.subjectId);
              return (
                <div
                  key={`${d.imageUrl}-${idx}`}
                  className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-2xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-lg bg-[#1E3A8A] px-2 py-0.5 font-mono text-xs font-bold text-white">
                        Q{idx + 1}
                      </span>
                      <Badge variant="cobalt">{subjObj?.name || d.subjectName}</Badge>
                      {d.ocrEngine === "GEMINI_VISION_OCR" && (
                        <Badge variant="amber">AI OCR</Badge>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => move(idx, -1)}
                        className="cursor-pointer rounded-lg p-1.5 text-[var(--fg-muted)] hover:bg-[var(--surface-muted)] disabled:opacity-30"
                        title="Move Up"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === drafts.length - 1}
                        onClick={() => move(idx, 1)}
                        className="cursor-pointer rounded-lg p-1.5 text-[var(--fg-muted)] hover:bg-[var(--surface-muted)] disabled:opacity-30"
                        title="Move Down"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDrafts((p) => p.filter((_, i) => i !== idx))}
                        className="cursor-pointer rounded-lg p-1.5 text-red-500 hover:bg-red-50"
                        title="Remove"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
                    <div className="md:col-span-4">
                      <img
                        src={d.imageUrl}
                        alt={`Question ${idx + 1}`}
                        className="max-h-44 w-full rounded-xl border border-[var(--border)] bg-slate-50 object-contain"
                      />
                    </div>
                    <div className="space-y-2.5 md:col-span-8">
                      <div className="grid grid-cols-3 gap-2">
                        <Select
                          value={d.subjectId}
                          onChange={(e) => {
                            const s = subjects.find((x) => x.id === e.target.value);
                            updateDraft(idx, {
                              subjectId: e.target.value,
                              subjectName: s?.name || "",
                              chapterId: s?.chapters[0]?.id || "",
                            });
                          }}
                          className="h-8 text-[11px]"
                        >
                          {subjects.map((s) => (
                            <option key={s.id} value={s.id}>{s.name}</option>
                          ))}
                        </Select>
                        <Select
                          value={d.type}
                          onChange={(e) => {
                            const nextType = e.target.value;
                            const num = nextType === "INTEGER" || nextType === "NUMERICAL";
                            updateDraft(idx, {
                              type: nextType,
                              options: num
                                ? []
                                : d.options.length > 0
                                ? d.options
                                : ["A", "B", "C", "D"].map((l, i) => ({
                                    label: l,
                                    text: `Option ${l}`,
                                    isCorrect: i === 0,
                                  })),
                            });
                          }}
                          className="h-8 text-[11px]"
                        >
                          <option value="SINGLE_CHOICE">Single MCQ</option>
                          <option value="MULTIPLE_CHOICE">Multiple MCQ</option>
                          <option value="ASSERTION_REASON">Assertion/Reason</option>
                          <option value="INTEGER">Integer</option>
                          <option value="NUMERICAL">Numerical</option>
                        </Select>
                        <Select
                          value={d.difficulty}
                          onChange={(e) => updateDraft(idx, { difficulty: e.target.value })}
                          className="h-8 text-[11px]"
                        >
                          <option value="EASY">Easy</option>
                          <option value="MEDIUM">Medium</option>
                          <option value="HARD">Hard</option>
                        </Select>
                      </div>

                      <Textarea
                        rows={2}
                        value={d.prompt}
                        onChange={(e) => updateDraft(idx, { prompt: e.target.value })}
                        placeholder={t("Question text (auto-filled by OCR or editable)…", "प्रश्न पाठ (OCR द्वारा स्वतः भरा या संपादित करें)…")}
                        className="text-xs"
                      />

                      {isNumeric ? (
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-semibold text-[var(--fg-muted)]">
                            {t("Correct Answer:", "सही उत्तर:")}
                          </span>
                          <Input
                            type="number"
                            step="any"
                            value={d.numericalAnswer ?? ""}
                            onChange={(e) =>
                              updateDraft(idx, {
                                numericalAnswer: e.target.value === "" ? null : Number(e.target.value),
                              })
                            }
                            className="h-8 w-28 font-mono text-xs font-bold"
                            placeholder="e.g. 5"
                          />
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="mr-1 text-[11px] font-semibold text-[var(--fg-muted)]">
                            {t("Correct:", "सही उत्तर:")}
                          </span>
                          {d.options.map((o) => (
                            <button
                              key={o.label}
                              type="button"
                              onClick={() => setCorrectOpt(idx, o.label)}
                              className={`cursor-pointer rounded-lg border px-2.5 py-1 font-mono text-xs font-bold transition-colors ${
                                o.isCorrect
                                  ? "border-emerald-600 bg-emerald-600 text-white"
                                  : "border-[var(--border)] bg-[var(--surface-muted)] text-[var(--fg-muted)] hover:text-[var(--fg)]"
                              }`}
                            >
                              {o.label}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex justify-end gap-2 border-t border-[var(--border)] pt-3">
            {onCancel && (
              <Button type="button" variant="outline" onClick={onCancel}>
                {t("Cancel", "रद्द करें")}
              </Button>
            )}
            <Button type="button" loading={saving} onClick={handleSaveAll}>
              <CheckCircle2 className="h-4 w-4" />
              {saveLabel || t(`Save & Auto-Arrange ${drafts.length} Question(s)`, `${drafts.length} प्रश्न सहेजें व व्यवस्थित करें`)}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
