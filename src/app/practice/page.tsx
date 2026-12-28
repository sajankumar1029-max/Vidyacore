"use client";

import React, { useEffect, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { Bookmark, Sparkles, Upload, CheckCircle2, XCircle, BookOpenCheck } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageContext";
import { QuestionAttachment } from "@/components/QuestionAttachment";
import { MathText } from "@/components/MathText";
import { Badge, Button, Card, Input, LoadingState, PageHeader, Select } from "@/components/ui";
import { localizeDifficulty, localizeQuestionType, localizeTrack } from "@/lib/i18n";

interface QItem {
  id: string;
  prompt: string;
  imageUrl?: string | null;
  type: string;
  difficulty: string;
  examTrack: string;
  medium?: string;
  isPyq: boolean;
  yearAsked: number | null;
  subject: { id: string; name: string };
  chapter: { id: string; name: string };
  options: Array<{ id: string; label: string; text: string; isCorrect?: boolean }>;
  bookmarks?: Array<{ id: string }>;
}

interface DraftQ {
  prompt: string;
  type: string;
  difficulty: string;
  options?: Array<{ label: string; text: string; isCorrect: boolean }>;
  numericalAnswer?: number;
  solutionText: string;
  keyConcept: string;
}

function PracticeInner() {
  const { lang, t } = useLang();
  const sp = useSearchParams();
  const [tab, setTab] = useState<"practice" | "ai" | "import">(sp.get("tab") === "ai" ? "ai" : "practice");
  const [questions, setQuestions] = useState<QItem[]>([]);
  const [catalog, setCatalog] = useState<{ subjects: Array<{ id: string; name: string; chapters: Array<{ id: string; name: string }> }> }>({ subjects: [] });
  const [userRole, setUserRole] = useState("");
  const [loading, setLoading] = useState(true);

  // Filters
  const [subjectId, setSubjectId] = useState("ALL");
  const [difficulty, setDifficulty] = useState("ALL");
  const [pyqOnly, setPyqOnly] = useState(false);

  // Practice answer tracking
  const [selections, setSelections] = useState<Record<string, { opts: string[]; num: string }>>({});
  const [checked, setChecked] = useState<Record<string, { isCorrect: boolean; correctOptions: string[]; numericalAnswer: number | null; solution?: { solutionText: string } | null }>>({});

  // AI Assistant
  const [aiSubj, setAiSubj] = useState("Physics");
  const [aiChap, setAiChap] = useState("Rotational Motion");
  const [aiTrack, setAiTrack] = useState("JEE_MAIN");
  const [aiDiff, setAiDiff] = useState("MEDIUM");
  const [aiType, setAiType] = useState("SINGLE_CHOICE");
  const [aiDrafts, setAiDrafts] = useState<DraftQ[]>([]);
  const [aiEngine, setAiEngine] = useState("");
  const [aiBusy, setAiBusy] = useState(false);

  // Bulk import
  const [impSubj, setImpSubj] = useState("");
  const [impChap, setImpChap] = useState("");
  const [impResult, setImpResult] = useState<string | null>(null);

  const loadQuestions = async () => {
    setLoading(true);
    const qs = new URLSearchParams({ subjectId, difficulty, pyqOnly: String(pyqOnly) });
    const res = await fetch(`/api/questions?${qs}`);
    if (res.ok) {
      const d = await res.json();
      setQuestions(d.questions || []);
    }
    setLoading(false);
  };

  useEffect(() => {
    Promise.all([
      fetch("/api/catalog").then((r) => r.json()),
      fetch("/api/auth/me").then((r) => r.json()),
    ]).then(([cat, me]) => {
      setCatalog({ subjects: cat.subjects || [] });
      setUserRole(me.user?.role || "");
      if (cat.subjects?.[0]) {
        setImpSubj(cat.subjects[0].id);
        setImpChap(cat.subjects[0].chapters?.[0]?.id || "");
      }
    });
  }, []);

  useEffect(() => {
    loadQuestions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subjectId, difficulty, pyqOnly]);

  const checkAnswer = async (q: QItem) => {
    const sel = selections[q.id] || { opts: [], num: "" };
    const res = await fetch("/api/practice/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        questionId: q.id,
        selectedOptions: sel.opts,
        numericAnswer: sel.num.trim() === "" ? null : Number(sel.num),
      }),
    });
    if (res.ok) {
      const d = await res.json();
      setChecked((prev) => ({ ...prev, [q.id]: d }));
    }
  };

  const toggleBookmark = async (id: string) => {
    await fetch(`/api/questions/${id}/bookmark`, { method: "POST" });
    loadQuestions();
  };

  const generateDrafts = async () => {
    setAiBusy(true);
    try {
      const res = await fetch("/api/ai/generate-questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subjectName: aiSubj, chapterName: aiChap, examTrack: aiTrack, difficulty: aiDiff, questionType: aiType, count: 3 }),
      });
      const d = await res.json();
      setAiDrafts(d.drafts || []);
      setAiEngine(d.engine || "");
    } finally {
      setAiBusy(false);
    }
  };

  const saveDraftToBank = async (draft: DraftQ) => {
    const subj = catalog.subjects.find((s) => s.name === aiSubj) || catalog.subjects[0];
    const chap = subj?.chapters[0];
    if (!subj || !chap) return;
    const res = await fetch("/api/questions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        subjectId: subj.id,
        chapterId: chap.id,
        examTrack: aiTrack,
        type: draft.type,
        difficulty: draft.difficulty,
        prompt: draft.prompt,
        options: draft.options,
        numericalAnswer: draft.numericalAnswer ?? null,
        solutionText: draft.solutionText,
        keyConcept: draft.keyConcept,
        isAiGenerated: true,
      }),
    });
    if (res.ok) {
      alert("Verified question added to Question Bank!");
      loadQuestions();
    } else {
      const err = await res.json();
      alert(err.error || "Could not save");
    }
  };

  const handleBulkImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !impSubj || !impChap) return;
    const fd = new FormData();
    fd.append("file", file);
    fd.append("subjectId", impSubj);
    fd.append("chapterId", impChap);
    const res = await fetch("/api/questions/import", { method: "POST", body: fd });
    const d = await res.json();
    if (res.ok) {
      setImpResult(`Imported ${d.imported} questions (${d.skipped} duplicates/invalid skipped).`);
      loadQuestions();
    } else {
      setImpResult(d.error || "Import failed");
    }
  };

  const canAuthor = ["TEACHER", "SUPER_ADMIN", "INSTITUTE_ADMIN", "ACADEMIC_COORDINATOR"].includes(userRole);

  return (
    <>
      <PageHeader
        title={t("Question Bank & Chapter Practice", "प्रश्न बैंक एवं अध्याय-वार अभ्यास")}
        description={t(
          "Filter JEE/NEET/CBSE questions by subject, difficulty & PYQs. Teachers can bulk-import Excel/CSV or draft questions with AI.",
          "विषय, कठिनाई और PYQs के अनुसार प्रश्न खोजें व अभ्यास करें। शिक्षक थोक में प्रश्न अपलोड कर सकते हैं।"
        )}
        actions={
          <div className="flex rounded-xl bg-[var(--surface-muted)] p-1 text-xs font-semibold">
            <button onClick={() => setTab("practice")} className={`cursor-pointer rounded-lg px-3.5 py-1.5 ${tab === "practice" ? "bg-[var(--surface)] shadow-xs" : "text-[var(--fg-muted)]"}`}>
              <BookOpenCheck className="mr-1 inline h-3.5 w-3.5" /> {t("Practice", "अभ्यास")}
            </button>
            {canAuthor && (
              <>
                <button onClick={() => setTab("ai")} className={`cursor-pointer rounded-lg px-3.5 py-1.5 ${tab === "ai" ? "bg-[var(--surface)] shadow-xs" : "text-[var(--fg-muted)]"}`}>
                  <Sparkles className="mr-1 inline h-3.5 w-3.5 text-amber-500" /> {t("AI Assistant", "AI सहायक")}
                </button>
                <button onClick={() => setTab("import")} className={`cursor-pointer rounded-lg px-3.5 py-1.5 ${tab === "import" ? "bg-[var(--surface)] shadow-xs" : "text-[var(--fg-muted)]"}`}>
                  <Upload className="mr-1 inline h-3.5 w-3.5" /> {t("Bulk Import", "थोक आयात")}
                </button>
              </>
            )}
          </div>
        }
      />

      {tab === "practice" && (
        <>
          <Card className="mb-5 flex flex-wrap items-center gap-3 p-4">
            <Select value={subjectId} onChange={(e) => setSubjectId(e.target.value)} className="h-9 w-44 text-xs">
              <option value="ALL">{t("All Subjects", "सभी विषय")}</option>
              {catalog.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
            <Select value={difficulty} onChange={(e) => setDifficulty(e.target.value)} className="h-9 w-36 text-xs">
              <option value="ALL">{t("All Levels", "सभी स्तर")}</option>
              <option value="EASY">{t("Easy", "आसान")}</option>
              <option value="MEDIUM">{t("Medium", "मध्यम")}</option>
              <option value="HARD">{t("Hard", "कठिन")}</option>
            </Select>
            <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold">
              <input type="checkbox" checked={pyqOnly} onChange={(e) => setPyqOnly(e.target.checked)} className="h-4 w-4 accent-[#1E3A8A]" />
              {t("PYQs Only", "केवल PYQs")}
            </label>
            <span className="ml-auto text-xs text-[var(--fg-muted)]">{questions.length} {t("questions", "प्रश्न")}</span>
          </Card>

          {loading ? (
            <LoadingState label={t("Loading questions…", "प्रश्न लोड हो रहे हैं…")} />
          ) : (
            <div className="space-y-4">
              {questions.map((q, idx) => {
                const sel = selections[q.id] || { opts: [], num: "" };
                const res = checked[q.id];
                const isNum = q.type === "INTEGER" || q.type === "NUMERICAL";
                const bookmarked = (q.bookmarks?.length ?? 0) > 0;
                return (
                  <Card key={q.id} className="p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-xs font-bold">Q{idx + 1}</span>
                        <Badge variant="cobalt">{q.subject.name} · {q.chapter.name}</Badge>
                        <Badge variant="neutral">{localizeQuestionType(q.type, lang)}</Badge>
                        <Badge variant={q.difficulty === "HARD" ? "crimson" : q.difficulty === "MEDIUM" ? "amber" : "emerald"}>{localizeDifficulty(q.difficulty, lang)}</Badge>
                        {q.isPyq && <Badge variant="teal">{localizeTrack(q.examTrack, lang)} {q.yearAsked}</Badge>}
                      </div>
                      {userRole === "STUDENT" && (
                        <button onClick={() => toggleBookmark(q.id)} className={`cursor-pointer rounded-lg p-1.5 ${bookmarked ? "text-amber-500" : "text-[var(--fg-muted)] hover:text-amber-500"}`}>
                          <Bookmark className="h-4 w-4" fill={bookmarked ? "currentColor" : "none"} />
                        </button>
                      )}
                    </div>

                    <p className="mt-3 whitespace-pre-line text-sm font-medium leading-relaxed text-[var(--fg)]"><MathText text={q.prompt} /></p>
                    {q.imageUrl && (
                      <div className="mt-3">
                        <QuestionAttachment url={q.imageUrl} alt="Question attachment" />
                      </div>
                    )}

                    <div className="mt-4">
                      {isNum ? (
                        <Input
                          type="number"
                          step="any"
                          placeholder={t("Enter numeric value…", "संख्यात्मक उत्तर लिखें…")}
                          value={sel.num}
                          onChange={(e) => setSelections((p) => ({ ...p, [q.id]: { ...sel, num: e.target.value } }))}
                          className="max-w-xs font-mono"
                        />
                      ) : (
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          {q.options.map((o) => {
                            const active = sel.opts.includes(o.label);
                            const isRight = res?.correctOptions.includes(o.label);
                            return (
                              <button
                                key={o.id}
                                type="button"
                                onClick={() => {
                                  const next = q.type === "MULTIPLE_CHOICE"
                                    ? active ? sel.opts.filter((l) => l !== o.label) : [...sel.opts, o.label]
                                    : [o.label];
                                  setSelections((p) => ({ ...p, [q.id]: { ...sel, opts: next } }));
                                }}
                                className={`cursor-pointer rounded-xl border px-3.5 py-2.5 text-left text-xs transition-colors ${
                                  res && isRight
                                    ? "border-emerald-400 bg-emerald-50 font-semibold text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                                    : active
                                    ? "border-[#1E3A8A] bg-blue-50/70 font-semibold text-[#1E3A8A] dark:border-blue-500 dark:bg-blue-950/40"
                                    : "border-[var(--border)] hover:bg-[var(--surface-muted)]/40"
                                }`}
                              >
                                <span className="mr-2 font-mono font-bold">{o.label}.</span><MathText text={o.text} />
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div className="mt-4 flex flex-wrap items-center gap-3">
                      <Button size="sm" onClick={() => checkAnswer(q)}>{t("Check Answer & Solution", "उत्तर और हल जाँचें")}</Button>
                      {res && (
                        <Badge variant={res.isCorrect ? "emerald" : "crimson"}>
                          {res.isCorrect ? (
                            <><CheckCircle2 className="h-3 w-3" /> {t("Correct", "सही")}</>
                          ) : (
                            <><XCircle className="h-3 w-3" /> {t("Incorrect", "गलत")} · {t("Ans", "उत्तर")}: {res.correctOptions.join(", ") || res.numericalAnswer}</>
                          )}
                        </Badge>
                      )}
                    </div>

                    {res?.solution && (
                      <div className="mt-3 rounded-xl bg-[var(--surface-muted)]/70 p-3.5 text-xs leading-relaxed">
                        <span className="font-bold text-[#1E3A8A] dark:text-blue-300">{t("Solution", "हल")}: </span>
                        <MathText text={res.solution.solutionText} />
                      </div>
                    )}
                  </Card>
                );
              })}
            </div>
          )}
        </>
      )}

      {tab === "ai" && canAuthor && (
        <div className="space-y-5">
          <Card className="p-5">
            <h3 className="mb-1 flex items-center gap-2 text-base font-bold">
              <Sparkles className="h-4.5 w-4.5 text-amber-500" /> AI Question Draft Generator
            </h3>
            <p className="mb-4 text-xs text-[var(--fg-muted)]">
              All AI-generated drafts require teacher verification before saving to the Question Bank.
            </p>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
              <Select value={aiSubj} onChange={(e) => setAiSubj(e.target.value)}>
                {catalog.subjects.map((s) => <option key={s.name} value={s.name}>{s.name}</option>)}
              </Select>
              <Input value={aiChap} onChange={(e) => setAiChap(e.target.value)} placeholder="Chapter name" />
              <Select value={aiTrack} onChange={(e) => setAiTrack(e.target.value)}>
                <option value="JEE_MAIN">JEE Main</option>
                <option value="JEE_ADVANCED">JEE Advanced</option>
                <option value="NEET">NEET</option>
                <option value="CBSE">CBSE</option>
              </Select>
              <Select value={aiDiff} onChange={(e) => setAiDiff(e.target.value)}>
                <option value="EASY">Easy</option>
                <option value="MEDIUM">Medium</option>
                <option value="HARD">Hard</option>
              </Select>
              <Select value={aiType} onChange={(e) => setAiType(e.target.value)}>
                <option value="SINGLE_CHOICE">Single Choice</option>
                <option value="INTEGER">Integer Type</option>
                <option value="MULTIPLE_CHOICE">Multiple Choice</option>
              </Select>
            </div>
            <Button className="mt-4" loading={aiBusy} onClick={generateDrafts}>
              <Sparkles className="h-4 w-4" /> Generate 3 Question Drafts
            </Button>
          </Card>

          {aiDrafts.length > 0 && (
            <div className="space-y-4">
              <p className="text-xs font-semibold text-[var(--fg-muted)]">Engine: {aiEngine} · Verify accuracy before publishing</p>
              {aiDrafts.map((d, i) => (
                <Card key={i} className="p-5">
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="amber">AI Draft · Requires Review</Badge>
                    <Button size="sm" variant="outline" onClick={() => saveDraftToBank(d)}>Approve &amp; Save to Bank</Button>
                  </div>
                  <p className="mt-3 text-sm font-medium"><MathText text={d.prompt} /></p>
                  {d.type === "INTEGER" || d.type === "NUMERICAL" ? (
                    <div className="mt-2 inline-flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50/50 px-3 py-1.5 text-xs font-semibold text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/25 dark:text-amber-200">
                      <span>{d.type === "INTEGER" ? "Integer Value:" : "Numerical Value:"}</span>
                      <span className="font-mono font-bold">{d.numericalAnswer ?? "Not set"}</span>
                    </div>
                  ) : d.options && d.options.length > 0 ? (
                    <div className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2 text-xs">
                      {d.options.map((o) => (
                        <div key={o.label} className={`rounded-lg border px-3 py-1.5 ${o.isCorrect ? "border-emerald-300 bg-emerald-50 dark:bg-emerald-950/30" : "border-[var(--border)]"}`}>
                          <strong>{o.label}.</strong> <MathText text={o.text} />
                        </div>
                      ))}
                    </div>
                  ) : null}
                  <p className="mt-2 text-xs text-[var(--fg-muted)]"><strong>Solution:</strong> <MathText text={d.solutionText} /></p>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "import" && canAuthor && (
        <Card className="max-w-2xl p-6">
          <h3 className="text-base font-bold">Bulk Excel / CSV Question Import</h3>
          <p className="mt-1 text-xs text-[var(--fg-muted)]">
            Columns supported: <span className="font-mono">prompt, type, difficulty, examTrack, optionA, optionB, optionC, optionD, correct, solution</span>. Automatic duplicate detection enabled.
          </p>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <Select value={impSubj} onChange={(e) => {
              setImpSubj(e.target.value);
              const s = catalog.subjects.find((x) => x.id === e.target.value);
              setImpChap(s?.chapters[0]?.id || "");
            }}>
              {catalog.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
            <Select value={impChap} onChange={(e) => setImpChap(e.target.value)}>
              {(catalog.subjects.find((s) => s.id === impSubj)?.chapters || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </div>
          <label className="mt-4 flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[var(--border)] bg-[var(--surface-muted)]/40 p-8 text-center hover:border-blue-500">
            <Upload className="h-7 w-7 text-blue-600" />
            <span className="mt-2 text-sm font-semibold">Click to upload .xlsx or .csv file</span>
            <input type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={handleBulkImport} />
          </label>
          {impResult && <p className="mt-3 rounded-xl bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">{impResult}</p>}
        </Card>
      )}
    </>
  );
}

export default function PracticePage() {
  return (
    <AppShell>
      <Suspense fallback={<LoadingState />}>
        <PracticeInner />
      </Suspense>
    </AppShell>
  );
}
