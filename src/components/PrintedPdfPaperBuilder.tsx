"use client";

import React, { useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  Plus,
  Trash2,
  ZoomIn,
  ZoomOut,
  FileText,
  Sparkles,
  ExternalLink,
  Image as ImageIcon,
} from "lucide-react";
import { Button, Input, Select } from "./ui";
import { useLang } from "./LanguageContext";
import type { ScreenshotDraftItem } from "./ScreenshotQuestionUploader";

export interface UploadedPdfPage {
  pageNumber: number;
  imageUrl: string;
  previewDataUrl: string;
  detectedQNums: number[];
}

export interface PrintedQuestionRow {
  qNum: number;
  pageNumber: number;
  type: "SINGLE_CHOICE" | "MULTIPLE_CHOICE" | "INTEGER" | "NUMERICAL";
  selectedOptions: string[];
  numericalAnswer: string;
  subjectId: string;
}

interface SubjectOpt {
  id: string;
  name: string;
  chapters: Array<{ id: string; name: string }>;
}

const OPTION_LABELS = ["A", "B", "C", "D"] as const;

export function PrintedPdfPaperBuilder({
  fileName,
  pages,
  initialRows,
  subjects,
  defaultSubjectId,
  defaultMedium,
  saveLabel,
  originalPdfUrl,
  onSave,
  onReset,
  onSeparateQuestions,
}: {
  fileName: string;
  pages: UploadedPdfPage[];
  initialRows: PrintedQuestionRow[];
  subjects: SubjectOpt[];
  defaultSubjectId?: string;
  defaultMedium: "ENGLISH" | "HINDI";
  saveLabel?: string;
  originalPdfUrl?: string | null;
  onSave: (items: ScreenshotDraftItem[]) => Promise<void>;
  onReset: () => void;
  onSeparateQuestions?: () => void;
}) {
  const { t } = useLang();
  const [rows, setRows] = useState<PrintedQuestionRow[]>(initialRows);
  const [activePage, setActivePage] = useState<number>(pages[0]?.pageNumber || 1);
  const [activeQIdx, setActiveQIdx] = useState<number>(0);
  const [zoom, setZoom] = useState<number>(100);
  const [previewMode, setPreviewMode] = useState<"image" | "pdf">("image");
  const [rangeFrom, setRangeFrom] = useState<string>("1");
  const [rangeTo, setRangeTo] = useState<string>(String(initialRows.length || 10));
  const [rangeType, setRangeType] = useState<PrintedQuestionRow["type"]>("SINGLE_CHOICE");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const fallbackSubject =
    subjects.find((s) => s.id === defaultSubjectId) || subjects[0];

  const currentPageObj = useMemo(
    () => pages.find((p) => p.pageNumber === activePage) || pages[0],
    [pages, activePage]
  );

  const isRowAnswered = (r: PrintedQuestionRow): boolean => {
    if (r.type === "INTEGER" || r.type === "NUMERICAL") {
      if (!r.numericalAnswer.trim()) return false;
      const n = Number(r.numericalAnswer);
      if (!Number.isFinite(n)) return false;
      if (r.type === "INTEGER" && !Number.isInteger(n)) return false;
      return true;
    }
    return r.selectedOptions.length > 0;
  };

  const missingLabels = rows
    .map((r, i) => (isRowAnswered(r) ? null : `Q${i + 1}`))
    .filter((x): x is string => Boolean(x));
  const allMarked = rows.length > 0 && missingLabels.length === 0;

  const setTotalQuestions = (countRaw: number) => {
    const count = Math.max(1, Math.min(120, Math.floor(countRaw || 1)));
    setRows((prev) => {
      if (count === prev.length) return prev;
      if (count < prev.length) return prev.slice(0, count);
      const next = [...prev];
      const lastPage = prev[prev.length - 1]?.pageNumber || pages[0]?.pageNumber || 1;
      const lastType = prev[prev.length - 1]?.type || "SINGLE_CHOICE";
      const lastSubj = prev[prev.length - 1]?.subjectId || fallbackSubject?.id || "";
      for (let i = prev.length; i < count; i++) {
        next.push({
          qNum: i + 1,
          pageNumber: lastPage,
          type: lastType,
          selectedOptions: [],
          numericalAnswer: "",
          subjectId: lastSubj,
        });
      }
      return next;
    });
    setRangeTo(String(count));
  };

  const updateRow = (idx: number, patch: Partial<PrintedQuestionRow>) => {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };

  const toggleOption = (idx: number, label: string) => {
    setRows((prev) =>
      prev.map((r, i) => {
        if (i !== idx) return r;
        if (r.type === "MULTIPLE_CHOICE") {
          const exists = r.selectedOptions.includes(label);
          return {
            ...r,
            selectedOptions: exists
              ? r.selectedOptions.filter((x) => x !== label)
              : [...r.selectedOptions, label].sort(),
          };
        }
        return { ...r, selectedOptions: [label] };
      })
    );
  };

  const applyRangeType = () => {
    const from = Math.max(1, Number(rangeFrom) || 1);
    const to = Math.min(rows.length, Number(rangeTo) || rows.length);
    if (from > to) return;
    setRows((prev) =>
      prev.map((r, idx) => {
        const qNo = idx + 1;
        if (qNo < from || qNo > to) return r;
        const isNum = rangeType === "INTEGER" || rangeType === "NUMERICAL";
        return {
          ...r,
          type: rangeType,
          selectedOptions: isNum ? [] : r.selectedOptions.slice(0, rangeType === "MULTIPLE_CHOICE" ? 4 : 1),
          numericalAnswer: isNum ? r.numericalAnswer : "",
        };
      })
    );
  };

  const clearAllAnswers = () => {
    setRows((prev) =>
      prev.map((r) => ({ ...r, selectedOptions: [], numericalAnswer: "" }))
    );
  };

  const handleSave = async () => {
    setErr(null);
    if (rows.length === 0) {
      setErr(t("Add at least 1 question.", "कम से कम 1 प्रश्न जोड़ें।"));
      return;
    }
    const invalidInt = rows.findIndex(
      (r) =>
        r.type === "INTEGER" &&
        r.numericalAnswer.trim() !== "" &&
        (!Number.isFinite(Number(r.numericalAnswer)) || !Number.isInteger(Number(r.numericalAnswer)))
    );
    if (invalidInt !== -1) {
      setErr(
        t(
          `Q${invalidInt + 1}: Integer-type questions require a whole number.`,
          `Q${invalidInt + 1}: पूर्णांक प्रश्न के लिए पूर्ण संख्या लिखें।`
        )
      );
      return;
    }

    const items: ScreenshotDraftItem[] = rows.map((r, idx) => {
      const qNo = idx + 1;
      const pageObj = pages.find((p) => p.pageNumber === r.pageNumber) || pages[0];
      const subj =
        subjects.find((s) => s.id === r.subjectId) || fallbackSubject;
      const isNum = r.type === "INTEGER" || r.type === "NUMERICAL";
      const hasNumVal = r.numericalAnswer.trim() !== "" && Number.isFinite(Number(r.numericalAnswer));
      return {
        imageUrl: pageObj.imageUrl,
        fileName: `${fileName}#P${pageObj.pageNumber}#Q${qNo}`,
        prompt:
          defaultMedium === "HINDI"
            ? `प्रश्न ${qNo} — मुद्रित प्रश्न-पत्र (पृष्ठ ${pageObj.pageNumber})`
            : `Q${qNo} — Printed Question Paper (Page ${pageObj.pageNumber})`,
        type: r.type,
        difficulty: "MEDIUM",
        subjectId: subj?.id || "",
        chapterId: subj?.chapters[0]?.id || "",
        subjectName: subj?.name || "General",
        medium: defaultMedium,
        options: isNum
          ? []
          : OPTION_LABELS.map((label) => ({
              label,
              text: label,
              isCorrect: r.selectedOptions.includes(label),
            })),
        numericalAnswer: isNum && hasNumVal ? Number(r.numericalAnswer) : null,
        solutionText: "",
        ocrEngine: "PDF_EXACT_PRINTED",
        hasDiagram: true,
        hasMath: true,
      };
    });

    setSaving(true);
    try {
      await onSave(items);
    } catch (e) {
      setErr(
        e instanceof Error
          ? e.message
          : t("Failed to save printed question paper.", "प्रश्न-पत्र सहेजने में विफल।")
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200">
        <div className="flex items-center gap-2 font-semibold">
          <Sparkles className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>
            {t(
              `Exact Printed PDF Ready: ${pages.length} page(s) from "${fileName}" — every formula, matrix, chemical ring & diagram kept 100% as printed.`,
              `मूल PDF तैयार: "${fileName}" के ${pages.length} पृष्ठ — हर सूत्र, समीकरण और आकृति बिल्कुल मूल PDF जैसी सुरक्षित है।`
            )}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {onSeparateQuestions && (
            <button
              type="button"
              onClick={onSeparateQuestions}
              className="cursor-pointer rounded-lg bg-[#1E3A8A] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#172f70]"
            >
              {t("Separate Each Question", "हर प्रश्न अलग करें")}
            </button>
          )}
          <button
            type="button"
            onClick={onReset}
            className="cursor-pointer rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-200"
          >
            {t("Change PDF", "दूसरा PDF चुनें")}
          </button>
        </div>
      </div>

      {err && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
          {err}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left: Exact Printed PDF Page Viewer */}
        <div className="flex flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-white dark:bg-slate-900 lg:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface-muted)]/60 px-3 py-2 text-xs">
            <div className="flex items-center gap-1.5 font-bold text-[var(--fg)]">
              <FileText className="h-4 w-4 text-[#1E3A8A] dark:text-blue-400" />
              <span>
                {t(`Page ${activePage} of ${pages.length}`, `पृष्ठ ${activePage} / ${pages.length}`)}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              {originalPdfUrl && (
                <div className="mr-1 inline-flex rounded-md border border-[var(--border)] bg-[var(--surface)] p-0.5">
                  <button
                    type="button"
                    onClick={() => setPreviewMode("image")}
                    className={`inline-flex h-6 cursor-pointer items-center gap-1 rounded px-2 text-[11px] font-semibold ${
                      previewMode === "image"
                        ? "bg-[#1E3A8A] text-white"
                        : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
                    }`}
                  >
                    <ImageIcon className="h-3 w-3" /> {t("Page", "पृष्ठ")}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewMode("pdf")}
                    className={`inline-flex h-6 cursor-pointer items-center gap-1 rounded px-2 text-[11px] font-semibold ${
                      previewMode === "pdf"
                        ? "bg-[#1E3A8A] text-white"
                        : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
                    }`}
                  >
                    <FileText className="h-3 w-3" /> {t("Native PDF", "मूल PDF")}
                  </button>
                </div>
              )}
              <button
                type="button"
                disabled={activePage <= 1}
                onClick={() => setActivePage((p) => Math.max(1, p - 1))}
                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-[var(--border)] bg-[var(--surface)] disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={activePage >= pages.length}
                onClick={() => setActivePage((p) => Math.min(pages.length, p + 1))}
                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-[var(--border)] bg-[var(--surface)] disabled:opacity-40"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
              {previewMode === "image" && (
                <>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.max(70, z - 20))}
                    className="ml-1 inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-[var(--border)] bg-[var(--surface)]"
                  >
                    <ZoomOut className="h-3.5 w-3.5" />
                  </button>
                  <span className="min-w-[38px] text-center font-mono text-[11px] font-semibold">
                    {zoom}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.min(220, z + 20))}
                    className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-[var(--border)] bg-[var(--surface)]"
                  >
                    <ZoomIn className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
              {originalPdfUrl && (
                <a
                  href={`${originalPdfUrl}#page=${activePage}`}
                  target="_blank"
                  rel="noreferrer"
                  className="ml-1 inline-flex h-7 items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 text-[11px] font-semibold text-[#1E3A8A] hover:bg-blue-50 dark:text-blue-300"
                  title={t("Open original untouched PDF", "मूल PDF खोलें")}
                >
                  <ExternalLink className="h-3 w-3" /> {t("Original PDF", "मूल PDF")}
                </a>
              )}
            </div>
          </div>

          {pages.length > 1 && (
            <div className="flex gap-1.5 overflow-x-auto border-b border-[var(--border)] bg-[var(--surface)] px-3 py-1.5">
              {pages.map((p) => (
                <button
                  key={p.pageNumber}
                  type="button"
                  onClick={() => setActivePage(p.pageNumber)}
                  className={`cursor-pointer whitespace-nowrap rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                    p.pageNumber === activePage
                      ? "bg-[#1E3A8A] text-white"
                      : "bg-[var(--surface-muted)] text-[var(--fg-muted)] hover:text-[var(--fg)]"
                  }`}
                >
                  P{p.pageNumber}
                  {p.detectedQNums.length > 0 && (
                    <span className="ml-1 opacity-80">
                      (Q{p.detectedQNums[0]}–{p.detectedQNums[p.detectedQNums.length - 1]})
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}

          {previewMode === "pdf" && originalPdfUrl ? (
            <iframe
              key={`orig-pdf-p${activePage}`}
              src={`${originalPdfUrl}#page=${activePage}`}
              title={`Original PDF Page ${activePage}`}
              className="h-[560px] w-full flex-1 bg-white"
            />
          ) : (
            <div className="max-h-[560px] flex-1 overflow-auto bg-slate-100 p-2 dark:bg-slate-950">
              {currentPageObj && (
                <img
                  src={currentPageObj.previewDataUrl || currentPageObj.imageUrl}
                  alt={`Printed PDF Page ${currentPageObj.pageNumber}`}
                  style={{ width: `${zoom}%`, maxWidth: "none" }}
                  className="mx-auto block h-auto rounded-lg bg-white shadow-sm"
                />
              )}
            </div>
          )}
        </div>

        {/* Right: Fast Answer Key & Question Mapping */}
        <div className="flex flex-col space-y-3 lg:col-span-6">
          {/* Controls */}
          <div className="space-y-2.5 rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)]/40 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-[var(--fg)]">
                  {t("Total Questions:", "कुल प्रश्न:")}
                </span>
                <Input
                  type="number"
                  min={1}
                  max={120}
                  value={rows.length}
                  onChange={(e) => setTotalQuestions(Number(e.target.value))}
                  className="h-8 w-20 text-center font-mono font-bold"
                />
              </div>
              <div className="flex flex-wrap gap-1">
                {[5, 10, 20, 25, 30, 45, 75].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setTotalQuestions(n)}
                    className={`cursor-pointer rounded-md px-2 py-1 text-[11px] font-semibold ${
                      rows.length === n
                        ? "bg-[#1E3A8A] text-white"
                        : "border border-[var(--border)] bg-[var(--surface)] text-[var(--fg-muted)]"
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--border)] pt-2 text-[11px]">
              <span className="font-semibold text-[var(--fg-muted)]">
                {t("Quick Type:", "शीघ्र प्रकार:")}
              </span>
              <span className="text-[var(--fg-muted)]">Q</span>
              <Input
                type="number"
                min={1}
                max={rows.length}
                value={rangeFrom}
                onChange={(e) => setRangeFrom(e.target.value)}
                className="h-7 w-14 text-center font-mono text-xs"
              />
              <span className="text-[var(--fg-muted)]">–</span>
              <Input
                type="number"
                min={1}
                max={rows.length}
                value={rangeTo}
                onChange={(e) => setRangeTo(e.target.value)}
                className="h-7 w-14 text-center font-mono text-xs"
              />
              <Select
                value={rangeType}
                onChange={(e) => setRangeType(e.target.value as PrintedQuestionRow["type"])}
                className="h-7 w-32 text-xs"
              >
                <option value="SINGLE_CHOICE">Single Choice</option>
                <option value="MULTIPLE_CHOICE">Multiple Choice</option>
                <option value="INTEGER">Integer</option>
                <option value="NUMERICAL">Numerical</option>
              </Select>
              <Button type="button" size="sm" variant="secondary" onClick={applyRangeType} className="h-7 px-2.5 text-[11px]">
                {t("Apply", "लागू करें")}
              </Button>
              <button
                type="button"
                onClick={clearAllAnswers}
                className="ml-auto cursor-pointer text-[11px] font-semibold text-red-600 hover:underline"
              >
                {t("Clear Keys", "उत्तर हटाएँ")}
              </button>
            </div>
          </div>

          {/* Progress pill */}
          <div
            className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs font-semibold ${
              allMarked
                ? "border-emerald-200 bg-emerald-50/70 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/25 dark:text-emerald-300"
                : "border-amber-200 bg-amber-50/70 text-amber-900 dark:border-amber-900 dark:bg-amber-950/25 dark:text-amber-200"
            }`}
          >
            <span className="flex items-center gap-1.5">
              {allMarked && <CheckCircle2 className="h-3.5 w-3.5" />}
              {allMarked
                ? t(
                    `All ${rows.length}/${rows.length} answer keys marked — ready to save!`,
                    `सभी ${rows.length}/${rows.length} उत्तर चिह्नित — सहेजने के लिए तैयार!`
                  )
                : t(
                    `Answer key optional for now · Marked ${rows.length - missingLabels.length}/${rows.length} (you can save now & mark later)`,
                    `उत्तर-कुंजी अभी वैकल्पिक है · ${rows.length - missingLabels.length}/${rows.length} पूर्ण (अभी सहेज सकते हैं)`
                  )}
            </span>
          </div>

          {/* Scrollable Question Answer Key Rows */}
          <div className="max-h-[430px] space-y-1.5 overflow-y-auto pr-1">
            {rows.map((r, idx) => {
              const answered = isRowAnswered(r);
              const isNum = r.type === "INTEGER" || r.type === "NUMERICAL";
              return (
                <div
                  key={idx}
                  onClick={() => {
                    setActiveQIdx(idx);
                    setActivePage(r.pageNumber);
                  }}
                  className={`flex flex-wrap items-center gap-2 rounded-xl border px-2.5 py-2 text-xs transition-colors ${
                    idx === activeQIdx
                      ? "border-[#1E3A8A] bg-blue-50/60 dark:border-blue-500 dark:bg-blue-950/30"
                      : answered
                      ? "border-emerald-200 bg-[var(--surface)] dark:border-emerald-900/50"
                      : "border-[var(--border)] bg-[var(--surface)]"
                  }`}
                >
                  <span className="w-9 shrink-0 font-mono text-xs font-bold text-[#1E3A8A] dark:text-blue-400">
                    Q{idx + 1}
                  </span>

                  <Select
                    value={String(r.pageNumber)}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => {
                      const pNum = Number(e.target.value);
                      updateRow(idx, { pageNumber: pNum });
                      setActivePage(pNum);
                    }}
                    className="h-7 w-16 text-[11px]"
                    title="PDF Page"
                  >
                    {pages.map((p) => (
                      <option key={p.pageNumber} value={p.pageNumber}>
                        P{p.pageNumber}
                      </option>
                    ))}
                  </Select>

                  <Select
                    value={r.type}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => {
                      const nextType = e.target.value as PrintedQuestionRow["type"];
                      const nextIsNum = nextType === "INTEGER" || nextType === "NUMERICAL";
                      updateRow(idx, {
                        type: nextType,
                        selectedOptions: nextIsNum
                          ? []
                          : r.selectedOptions.slice(0, nextType === "MULTIPLE_CHOICE" ? 4 : 1),
                        numericalAnswer: nextIsNum ? r.numericalAnswer : "",
                      });
                    }}
                    className="h-7 w-24 text-[11px]"
                  >
                    <option value="SINGLE_CHOICE">Single</option>
                    <option value="MULTIPLE_CHOICE">Multiple</option>
                    <option value="INTEGER">Integer</option>
                    <option value="NUMERICAL">Numerical</option>
                  </Select>

                  {/* Answer Key Input directly inline */}
                  {isNum ? (
                    <Input
                      type="number"
                      step={r.type === "INTEGER" ? "1" : "any"}
                      placeholder={r.type === "INTEGER" ? "Int value" : "Value"}
                      value={r.numericalAnswer}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => updateRow(idx, { numericalAnswer: e.target.value })}
                      className="h-7 w-24 font-mono text-xs font-bold"
                    />
                  ) : (
                    <div
                      className="flex items-center gap-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {OPTION_LABELS.map((opt) => {
                        const selected = r.selectedOptions.includes(opt);
                        return (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => toggleOption(idx, opt)}
                            className={`h-7 w-7 cursor-pointer rounded-md border text-[11px] font-bold transition-colors ${
                              selected
                                ? "border-emerald-600 bg-emerald-600 text-white"
                                : "border-[var(--border)] bg-[var(--surface-muted)]/60 text-[var(--fg-muted)] hover:border-slate-400"
                            }`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {rows.length > 1 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setRows((prev) => prev.filter((_, i) => i !== idx));
                      }}
                      className="ml-auto cursor-pointer rounded p-1 text-[var(--fg-muted)] hover:bg-red-50 hover:text-red-600"
                      title="Remove question"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setTotalQuestions(rows.length + 1)}
            >
              <Plus className="h-3.5 w-3.5" /> {t("Add Question", "प्रश्न जोड़ें")}
            </Button>
            <Button
              type="button"
              loading={saving}
              onClick={handleSave}
              className="bg-emerald-700 hover:bg-emerald-800"
            >
              <CheckCircle2 className="h-4 w-4" />
              {saveLabel || t(`Save Printed Paper (${rows.length} Qs)`, `मुद्रित PDF सहेजें (${rows.length} प्रश्न)`)}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
