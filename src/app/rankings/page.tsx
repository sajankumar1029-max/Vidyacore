"use client";

import React, { useEffect, useState } from "react";
import { Trophy, Medal } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { Badge, Card, EmptyState, LoadingState, PageHeader, Select } from "@/components/ui";
import { formatDuration, trackLabel } from "@/lib/utils";

interface RankRow {
  rank: number;
  studentName: string;
  instituteName: string;
  batchName: string;
  state: string;
  score: number;
  accuracy: number;
  percentile: number;
  totalTimeSec: number;
}

export default function RankingsPage() {
  const [tests, setTests] = useState<Array<{ id: string; title: string; examTrack: string; totalMarks: number }>>([]);
  const [testId, setTestId] = useState("");
  const [scope, setScope] = useState("ALL_INDIA");
  const [rows, setRows] = useState<RankRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    const qs = new URLSearchParams({ scope });
    if (testId) qs.set("testId", testId);
    fetch(`/api/rankings?${qs}`)
      .then((r) => r.json())
      .then((d) => {
        setTests(d.tests || []);
        if (!testId && d.activeTestId) setTestId(d.activeTestId);
        setRows(d.rankings || []);
      })
      .finally(() => setLoading(false));
  }, [testId, scope]);

  return (
    <AppShell>
      <PageHeader
        title="All India Test Series & Rankings"
        description="Compare performance nationwide, by institute, batch, or state with transparent accuracy & time tie-breaking."
        actions={
          <Select value={testId} onChange={(e) => setTestId(e.target.value)} className="w-72 text-xs font-semibold">
            {tests.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title} ({trackLabel(t.examTrack)})
              </option>
            ))}
          </Select>
        }
      />

      <div className="mb-5 flex flex-wrap gap-2 rounded-xl bg-[var(--surface-muted)] p-1 w-fit">
        {[
          { key: "ALL_INDIA", label: "All India (AIR)" },
          { key: "INSTITUTE", label: "Institute" },
          { key: "BATCH", label: "Batch" },
          { key: "STATE", label: "State-wise" },
        ].map((s) => (
          <button
            key={s.key}
            onClick={() => setScope(s.key)}
            className={`cursor-pointer rounded-lg px-4 py-1.5 text-xs font-semibold transition-colors ${
              scope === s.key ? "bg-[var(--surface)] text-[var(--fg)] shadow-xs" : "text-[var(--fg-muted)]"
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>

      {loading ? (
        <LoadingState />
      ) : rows.length === 0 ? (
        <EmptyState icon={<Trophy className="h-5 w-5" />} title="No rankings recorded yet" description="Once students submit this test, rankings compute automatically." />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[var(--surface-muted)]/70 text-[11px] uppercase tracking-wider text-[var(--fg-muted)]">
                <tr>
                  <th className="px-5 py-3">Rank</th>
                  <th className="px-5 py-3">Student</th>
                  <th className="px-5 py-3">Institute</th>
                  <th className="px-5 py-3">Batch</th>
                  <th className="px-5 py-3">State</th>
                  <th className="px-5 py-3 text-right">Score</th>
                  <th className="px-5 py-3 text-right">Accuracy</th>
                  <th className="px-5 py-3 text-right">Percentile</th>
                  <th className="px-5 py-3 text-right">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {rows.map((r, i) => (
                  <tr key={i} className="hover:bg-[var(--surface-muted)]/30">
                    <td className="px-5 py-3.5 font-mono font-bold">
                      <span className="flex items-center gap-1.5">
                        {r.rank <= 3 && <Medal className={`h-4 w-4 ${r.rank === 1 ? "text-amber-500" : r.rank === 2 ? "text-slate-400" : "text-orange-600"}`} />}
                        #{r.rank}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 font-semibold text-[var(--fg)]">{r.studentName}</td>
                    <td className="px-5 py-3.5 text-xs text-[var(--fg-muted)]">{r.instituteName}</td>
                    <td className="px-5 py-3.5"><Badge variant="neutral">{r.batchName}</Badge></td>
                    <td className="px-5 py-3.5 text-xs">{r.state}</td>
                    <td className="px-5 py-3.5 text-right font-mono font-bold text-[#1E3A8A] dark:text-blue-300">{r.score}</td>
                    <td className="px-5 py-3.5 text-right font-mono text-xs">{r.accuracy}%</td>
                    <td className="px-5 py-3.5 text-right font-mono text-xs font-semibold text-emerald-600">{r.percentile}</td>
                    <td className="px-5 py-3.5 text-right font-mono text-xs text-[var(--fg-muted)]">{formatDuration(r.totalTimeSec)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </AppShell>
  );
}
