"use client";

import React, { useEffect, useState } from "react";
import { Trophy, Medal } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageContext";
import { Badge, Card, EmptyState, LoadingState, PageHeader, Select } from "@/components/ui";
import { localizeTrack } from "@/lib/i18n";
import { formatDuration } from "@/lib/utils";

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

function RankingsInner() {
  const { lang, t } = useLang();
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
    <>
      <PageHeader
        title={t("All India Test Series & Rankings", "अखिल भारतीय टेस्ट सीरीज़ एवं रैंकिंग")}
        description={t(
          "Compare performance nationwide, by institute, batch, or state with transparent accuracy & time tie-breaking.",
          "सटीकता व समय टाई-ब्रेकिंग के साथ राष्ट्रीय, संस्थान, बैच एवं राज्य स्तर पर अपना प्रदर्शन देखें।"
        )}
        actions={
          <Select value={testId} onChange={(e) => setTestId(e.target.value)} className="w-72 text-xs font-semibold">
            {tests.map((tst) => (
              <option key={tst.id} value={tst.id}>
                {tst.title} ({localizeTrack(tst.examTrack, lang)})
              </option>
            ))}
          </Select>
        }
      />

      <div className="mb-5 flex w-fit flex-wrap gap-2 rounded-xl bg-[var(--surface-muted)] p-1">
        {[
          { key: "ALL_INDIA", label: t("All India (AIR)", "अखिल भारतीय (AIR)") },
          { key: "INSTITUTE", label: t("Institute", "संस्थान") },
          { key: "BATCH", label: t("Batch", "बैच") },
          { key: "STATE", label: t("State-wise", "राज्य-वार") },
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
        <LoadingState label={t("Loading rankings…", "रैंकिंग लोड हो रही है…")} />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<Trophy className="h-5 w-5" />}
          title={t("No rankings recorded yet", "अभी कोई रैंकिंग उपलब्ध नहीं है")}
          description={t("Once students submit this test, rankings compute automatically.", "विद्यार्थियों द्वारा परीक्षा जमा करने के बाद रैंक स्वतः तैयार होगी।")}
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[var(--surface-muted)]/70 text-[11px] uppercase tracking-wider text-[var(--fg-muted)]">
                <tr>
                  <th className="px-5 py-3">{t("Rank", "रैंक")}</th>
                  <th className="px-5 py-3">{t("Student", "विद्यार्थी")}</th>
                  <th className="px-5 py-3">{t("Institute", "संस्थान")}</th>
                  <th className="px-5 py-3">{t("Batch", "बैच")}</th>
                  <th className="px-5 py-3">{t("State", "राज्य")}</th>
                  <th className="px-5 py-3 text-right">{t("Score", "अंक")}</th>
                  <th className="px-5 py-3 text-right">{t("Accuracy", "सटीकता")}</th>
                  <th className="px-5 py-3 text-right">{t("Percentile", "पर्सेंटाइल")}</th>
                  <th className="px-5 py-3 text-right">{t("Time", "समय")}</th>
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
    </>
  );
}

export default function RankingsPage() {
  return (
    <AppShell>
      <RankingsInner />
    </AppShell>
  );
}
