"use client";

import React, { useEffect, useState } from "react";
import { RefreshCw, CheckCircle2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { Badge, Button, Card, LoadingState, PageHeader } from "@/components/ui";
import { trackLabel } from "@/lib/utils";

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
  createdBy?: { user: { fullName: string } } | null;
  _count: { attempts: number };
}

export default function AdminExamsPage() {
  const [tests, setTests] = useState<TestRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);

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
    const res = await fetch(`/api/tests/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      setMsg(label);
      load();
    }
  };

  return (
    <AppShell>
      <PageHeader
        title="Examination Governance & AIR Engine"
        description="Approve faculty-created tests, manage result publication, privacy controls, and recalculate All India Rankings."
      />
      {msg && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="h-4 w-4" /> {msg}
        </div>
      )}

      {loading ? (
        <LoadingState />
      ) : (
        <div className="space-y-4">
          {tests.map((t) => (
            <Card key={t.id} className="p-5">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="cobalt">{trackLabel(t.examTrack)}</Badge>
                    {t.isAllIndia && <Badge variant="amber">All India</Badge>}
                    <Badge variant={t.approvalStatus === "PUBLISHED" ? "emerald" : t.approvalStatus === "PENDING_APPROVAL" ? "amber" : "neutral"}>
                      {t.approvalStatus.replace("_", " ")}
                    </Badge>
                    <span className="font-mono text-[11px] text-[var(--fg-muted)]">{t.code}</span>
                  </div>
                  <h3 className="mt-2 text-base font-bold">{t.title}</h3>
                  <p className="mt-0.5 text-xs text-[var(--fg-muted)]">
                    By {t.createdBy?.user.fullName ?? "Admin"} · {t.durationMinutes} min · {t.totalMarks} marks · {t._count.attempts} attempts
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  {t.approvalStatus !== "PUBLISHED" && (
                    <Button size="sm" onClick={() => update(t.id, { approvalStatus: "PUBLISHED" }, `"${t.title}" approved & published!`)}>
                      Approve &amp; Publish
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
          ))}
        </div>
      )}
    </AppShell>
  );
}
