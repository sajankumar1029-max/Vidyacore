"use client";

import React from "react";
import { FileText, ExternalLink, Download } from "lucide-react";

const IMAGE_RE = /\.(png|jpe?g|webp|gif|bmp)(\?|$)/i;
const PDF_RE = /\.pdf(\?|$)/i;

export function QuestionAttachment({
  url,
  alt = "Question attachment",
  compact = false,
}: {
  url: string;
  alt?: string;
  compact?: boolean;
}) {
  if (!url) return null;

  if (IMAGE_RE.test(url)) {
    return (
      <a href={url} target="_blank" rel="noreferrer" className="block" title="Tap to open full-size image">
        <img
          src={url}
          alt={alt}
          className={`rounded-xl border border-[var(--border)] bg-white object-contain p-1.5 shadow-2xs ${
            compact ? "max-h-44 w-full" : "max-h-[520px] w-auto max-w-full"
          }`}
        />
      </a>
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
