"use client";

import React, { useEffect, useState } from "react";
import { RefreshCw, CheckCircle2, Send } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { Badge, Button, Card, LoadingState, PageHeader } from "@/components/ui";
import { shortDateTime, trackLabel } from "@/lib/utils";

interface TestRow {
  id: string;
  title: string;
  code: string;
  examTrack: string;
  category: string;
  durationMinutes: number;
  totalMarks: number;
  isAllIndia: boolean;
  approvalStatus: string;
  resultsPublished: boolean;
  rankingsVisible: boolean;
  scheduledEndAt?: string | null;
  publishResultsAt?: string | null;
  institute?: { id: string; name: string; code: string } | null;
  createdBy?: { user: { fullName: string } } | null;
  _count: { attempts: number };
}

export default function AdminExamsPage() {
  const [tests, setTests] = useState<TestRow[]>([]);
  const [schoolFilter, setSchoolFilter] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    const res = await fetch("/api/tests");
    if (res.ok) {
      const d = await res.json();
      setTests(d.tests || []);
    }
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const update = async (id: string, patch: Record<string, unknown>, label: string) => {
    setErr(null);
    const res = await fetch(`/api/tests/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    const d = await res.json().catch(() => ({}));
    if (res.ok) {
      if (d.notifySummary) {
        const ns = d.notifySummary;
        setMsg(
          `${label} (Parent notices — Email: ${ns.emailsSent}, SMS: ${ns.smsSent}, In-app queued: ${ns.inAppQueued}, Already sent skipped: ${ns.skippedDuplicates})`
        );
      } else {
        setMsg(label);
      }
      load();
    } else {
      setErr(d.error || "Update failed.");
    }
  };

  const schoolOptions = Array.from(
    new Map(
      tests
        .filter((t) => t.institute?.id)
        .map((t) => [t.institute!.id, t.institute!])
    ).values()
  );
  const visibleTests =
    schoolFilter === "ALL"
      ? tests
      : tests.filter((t) => t.institute?.id === schoolFilter);

  return (
    <AppShell>
      <PageHeader
        title="Examination Governance & AIR Engine"
        description="Approve faculty-created CBTs across schools, release results after exam end time, and manage rankings."
        actions={
          schoolOptions.length > 1 ? (
            <select
              value={schoolFilter}
              onChange={(e) => setSchoolFilter(e.target.value)}
              className="h-9 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-semibold"
            >
              <option value="ALL">All Schools / Institutes ({tests.length})</option>
              {schoolOptions.map((sc) => (
                <option key={sc.id} value={sc.id}>
                  {sc.name} ({sc.code})
                </option>
              ))}
            </select>
          ) : undefined
        }
      />
      {msg && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" /> {msg}
        </div>
      )}
      {err && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700">
          {err}
        </div>
      )}

      {loading ? (
        <LoadingState />
      ) : (
        <div className="space-y-4">
          {visibleTests.map((t) => {
            const releaseAtRaw = t.publishResultsAt || t.scheduledEndAt;
            const releaseAt = releaseAtRaw ? new Date(releaseAtRaw) : null;
            const released = releaseAt ? Date.now() >= releaseAt.getTime() : t.resultsPublished;
            return (
              <Card key={t.id} className="p-5">
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      {t.institute && (
                        <Badge variant="neutral">{t.institute.name}</Badge>
                      )}
                      <Badge variant="cobalt">{trackLabel(t.examTrack)}</Badge>
                      {t.isAllIndia && <Badge variant="amber">All India</Badge>}
                      <Badge variant={t.approvalStatus === "PUBLISHED" ? "emerald" : t.approvalStatus === "PENDING_APPROVAL" ? "amber" : "neutral"}>
                        {t.approvalStatus.replace("_", " ")}
                      </Badge>
                      <Badge variant={released ? "emerald" : "amber"}>
                        {released ? "Result Published" : "Result Held Until End"}
                      </Badge>
                      <span className="font-mono text-[11px] text-[var(--fg-muted)]">{t.code}</span>
                    </div>
                    <h3 className="mt-2 text-base font-bold">{t.title}</h3>
                    <p className="mt-0.5 text-xs text-[var(--fg-muted)]">
                      By {t.createdBy?.user.fullName ?? "Admin"} · {t.durationMinutes} min · {t.totalMarks} marks · {t._count.attempts} attempts
                      {releaseAtRaw ? ` · Ends / Result at: ${shortDateTime(releaseAtRaw)}` : ""}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {t.approvalStatus !== "PUBLISHED" && (
                      <Button size="sm" onClick={() => update(t.id, { approvalStatus: "PUBLISHED" }, `"${t.title}" approved & published!`)}>
                        Approve &amp; Publish
                      </Button>
                    )}
                    {!released && t.approvalStatus === "PUBLISHED" && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          if (confirm(`Release results for "${t.title}" now and send 1 email or SMS to each linked parent?`)) {
                            update(t.id, { resultsPublished: true }, `Results released for "${t.title}"!`);
                          }
                        }}
                      >
                        <Send className="h-3.5 w-3.5" /> Release Result &amp; Notify Parents
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => update(t.id, { rankingsVisible: !t.rankingsVisible }, "Ranking visibility updated.")}
                    >
                      {t.rankingsVisible ? "Hide Rankings" : "Show Rankings"}
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => update(t.id, { recalculateRankings: true }, `AIR & Batch rankings recalculated for "${t.title}".`)}
                    >
                      <RefreshCw className="h-3.5 w-3.5" /> Recalc AIR
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </AppShell>
  );
}
