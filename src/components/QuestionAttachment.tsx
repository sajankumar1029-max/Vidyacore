"use client";

import React, { useMemo, useState } from "react";
import { FileText, ExternalLink, Download, ZoomIn, ZoomOut, RotateCcw, Image as ImageIcon } from "lucide-react";
import { parseOriginalPdfFromUrl } from "@/lib/pdfjs-client";

const IMAGE_RE = /\.(png|jpe?g|webp|gif|bmp)(\?|$)/i;
const DATA_IMAGE_RE = /^data:image\//i;
const PDF_RE = /\.pdf(\?|$)/i;

export function QuestionAttachment({
  url,
  alt = "Question attachment",
  compact = false,
  zoomable = false,
}: {
  url: string;
  alt?: string;
  compact?: boolean;
  zoomable?: boolean;
}) {
  const [zoom, setZoom] = useState(100);
  const [viewMode, setViewMode] = useState<"image" | "pdf">("image");
  const origPdf = useMemo(() => parseOriginalPdfFromUrl(url), [url]);

  if (!url) return null;

  if (IMAGE_RE.test(url) || DATA_IMAGE_RE.test(url)) {
    if (zoomable && !compact) {
      const showNativePdf = viewMode === "pdf" && Boolean(origPdf);
      return (
        <div className="overflow-hidden rounded-xl border border-[var(--border)] bg-white shadow-2xs dark:border-slate-700">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800/80">
            <span className="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
              <FileText className="h-3.5 w-3.5 text-[#1E3A8A] dark:text-blue-400" />
              Exact Printed Question Paper
              {origPdf && (
                <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold text-[#1E3A8A] dark:bg-blue-950 dark:text-blue-300">
                  P{origPdf.page}
                </span>
              )}
            </span>
            <div className="flex flex-wrap items-center gap-1">
              {origPdf && (
                <div className="mr-1 inline-flex rounded-md border border-slate-200 bg-white p-0.5 dark:border-slate-600 dark:bg-slate-900">
                  <button
                    type="button"
                    onClick={() => setViewMode("image")}
                    className={`inline-flex h-6 cursor-pointer items-center gap-1 rounded px-2 text-[11px] font-semibold transition-colors ${
                      !showNativePdf
                        ? "bg-[#1E3A8A] text-white"
                        : "text-slate-600 hover:text-slate-900 dark:text-slate-300"
                    }`}
                    title="Crisp lossless rendered page"
                  >
                    <ImageIcon className="h-3 w-3" /> Page
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode("pdf")}
                    className={`inline-flex h-6 cursor-pointer items-center gap-1 rounded px-2 text-[11px] font-semibold transition-colors ${
                      showNativePdf
                        ? "bg-[#1E3A8A] text-white"
                        : "text-slate-600 hover:text-slate-900 dark:text-slate-300"
                    }`}
                    title="View untouched original PDF in browser PDF engine"
                  >
                    <FileText className="h-3 w-3" /> Native PDF
                  </button>
                </div>
              )}
              {!showNativePdf && (
                <>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.max(60, z - 20))}
                    className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200"
                    title="Zoom out"
                  >
                    <ZoomOut className="h-3.5 w-3.5" />
                  </button>
                  <span className="min-w-[42px] text-center font-mono text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                    {zoom}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.min(240, z + 20))}
                    className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200"
                    title="Zoom in"
                  >
                    <ZoomIn className="h-3.5 w-3.5" />
                  </button>
                  {zoom !== 100 && (
                    <button
                      type="button"
                      onClick={() => setZoom(100)}
                      className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200"
                      title="Reset zoom"
                    >
                      <RotateCcw className="h-3 w-3" />
                    </button>
                  )}
                </>
              )}
              <a
                href={origPdf ? origPdf.origPdfPageUrl : url}
                target="_blank"
                rel="noreferrer"
                className="ml-1 inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-semibold text-[#1E3A8A] hover:bg-blue-50 dark:border-slate-600 dark:bg-slate-900 dark:text-blue-300"
                title={origPdf ? "Open original untouched PDF" : "Open full size"}
              >
                <ExternalLink className="h-3 w-3" /> {origPdf ? "Original PDF" : "Full"}
              </a>
            </div>
          </div>
          {showNativePdf && origPdf ? (
            <iframe
              src={origPdf.origPdfPageUrl}
              title={alt}
              className="h-[72vh] w-full bg-white"
            />
          ) : (
            <div className="max-h-[72vh] overflow-auto bg-slate-100 p-2 dark:bg-slate-900">
              <img
                src={url}
                alt={alt}
                style={{ width: `${zoom}%`, maxWidth: "none" }}
                className="mx-auto block h-auto rounded-lg bg-white shadow-sm"
              />
            </div>
          )}
        </div>
      );
    }

    return (
      <div className="space-y-1">
        <a href={url} target="_blank" rel="noreferrer" className="block" title="Tap to open full-size image">
          <img
            src={url}
            alt={alt}
            className={`rounded-xl border border-[var(--border)] bg-white object-contain p-1.5 shadow-2xs ${
              compact ? "max-h-44 w-full" : "max-h-[560px] w-auto max-w-full"
            }`}
          />
        </a>
        {origPdf && !compact && (
          <a
            href={origPdf.origPdfPageUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1E3A8A] hover:underline dark:text-blue-400"
          >
            <FileText className="h-3 w-3" /> Open Original PDF (Page {origPdf.page})
            <ExternalLink className="h-2.5 w-2.5" />
          </a>
        )}
      </div>
    );
  }

  if (PDF_RE.test(url)) {
    return (
      <div className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/40">
        {!compact && (
          <iframe
            src={url}
            title={alt}
            className="h-80 w-full border-b border-[var(--border)] bg-white"
          />
        )}
        <div className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
          <span className="flex items-center gap-1.5 font-semibold text-[var(--fg)]">
            <FileText className="h-4 w-4 text-red-600" /> PDF Question Sheet
          </span>
          <a
            href={url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 font-semibold text-blue-600 hover:underline"
          >
            Open PDF <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </div>
    );
  }

  const label = url.split("/").pop() || "Attached Document";
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/40 px-3 py-2 text-xs font-semibold text-[var(--fg)] hover:bg-[var(--surface-muted)]"
    >
      <span className="flex min-w-0 items-center gap-2">
        <FileText className="h-4 w-4 shrink-0 text-blue-600" />
        <span className="truncate">{label}</span>
      </span>
      <Download className="h-3.5 w-3.5 shrink-0 text-blue-600" />
    </a>
  );
}
