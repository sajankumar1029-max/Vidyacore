"use client";

import React from "react";
import { Check } from "lucide-react";
import {
  TEACHER_SECTION_CONFIG,
  TeacherSectionKey,
  formatTeachingSpecialization,
} from "@/lib/exam-tracks";

export type TeachingSectionsMap = Partial<Record<TeacherSectionKey, string[]>>;

export function TeacherTrackSubjectPicker({
  value,
  onChange,
  compact = false,
}: {
  value: TeachingSectionsMap;
  onChange: (next: TeachingSectionsMap) => void;
  compact?: boolean;
}) {
  const toggleSection = (key: TeacherSectionKey) => {
    const isActive = key in value;
    const next = { ...value };
    if (isActive) {
      delete next[key];
    } else {
      next[key] = [];
    }
    onChange(next);
  };

  const toggleSubject = (key: TeacherSectionKey, subject: string) => {
    const current = value[key] || [];
    const exists = current.includes(subject);
    const updated = exists
      ? current.filter((s) => s !== subject)
      : [...current, subject];
    onChange({
      ...value,
      [key]: updated,
    });
  };

  const summary = formatTeachingSpecialization(
    Object.entries(value)
      .filter(([, subs]) => Array.isArray(subs) && subs.length > 0)
      .map(([section, subjects]) => ({
        section: section as TeacherSectionKey,
        subjects: subjects || [],
      }))
  );

  const selectedKeys = TEACHER_SECTION_CONFIG.filter((c) => c.key in value);

  return (
    <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/35 p-3">
      <div>
        <label className="block text-xs font-semibold text-[var(--fg)]">
          Teaching Classes / Exams <span className="text-red-500">*</span>
        </label>
        <p className="mt-0.5 text-[11px] text-[var(--fg-muted)]">
          Select one or more sections, then pick the subjects you teach in each.
        </p>
        <div className={`mt-2 grid gap-2 ${compact ? "grid-cols-2" : "grid-cols-2"}`}>
          {TEACHER_SECTION_CONFIG.map((cfg) => {
            const active = cfg.key in value;
            return (
              <button
                key={cfg.key}
                type="button"
                onClick={() => toggleSection(cfg.key)}
                className={`flex cursor-pointer items-center justify-between rounded-xl border px-3 py-2 text-left text-xs font-semibold transition-all ${
                  active
                    ? "border-[#1E3A8A] bg-blue-50 text-[#1E3A8A] dark:border-blue-500 dark:bg-blue-950/50 dark:text-blue-200"
                    : "border-[var(--border)] bg-[var(--surface)] text-[var(--fg-muted)] hover:border-slate-300"
                }`}
              >
                <span className="truncate">{cfg.label}</span>
                {active && <Check className="h-3.5 w-3.5 shrink-0" />}
              </button>
            );
          })}
        </div>
      </div>

      {selectedKeys.length > 0 && (
        <div className="space-y-2.5 border-t border-[var(--border)] pt-2.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--fg-muted)]">
            Subjects <span className="text-red-500">*</span>
          </p>
          {selectedKeys.map((cfg) => {
            const picked = value[cfg.key] || [];
            return (
              <div
                key={cfg.key}
                className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2.5"
              >
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-xs font-bold text-[var(--fg)]">
                    {cfg.label}
                  </span>
                  <span className="text-[10px] font-medium text-[var(--fg-muted)]">
                    {picked.length}/{cfg.subjects.length} selected
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {cfg.subjects.map((sub) => {
                    const checked = picked.includes(sub);
                    return (
                      <button
                        key={sub}
                        type="button"
                        onClick={() => toggleSubject(cfg.key, sub)}
                        className={`cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-all ${
                          checked
                            ? "border-emerald-600 bg-emerald-600 text-white"
                            : "border-[var(--border)] bg-[var(--surface-muted)]/40 text-[var(--fg)] hover:border-[#1E3A8A]"
                        }`}
                      >
                        {checked ? "✓ " : ""}
                        {sub}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {summary && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 px-2.5 py-1.5 text-[11px] font-medium text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">
          {summary}
        </div>
      )}
    </div>
  );
}
