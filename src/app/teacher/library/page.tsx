"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  CheckCircle2,
  ClipboardList,
  FolderPlus,
  Layers,
  Plus,
  Search,
  Sparkles,
  Tag,
  Users,
  X,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageContext";
import { MathText } from "@/components/MathText";
import { QuestionAttachment } from "@/components/QuestionAttachment";
import {
  ScreenshotDraftItem,
  ScreenshotQuestionUploader,
  safeReadJson,
} from "@/components/ScreenshotQuestionUploader";
import { Badge, Button, Card, Input, PageHeader, Select, Textarea } from "@/components/ui";
import { ALL_EXAM_TRACK_OPTIONS } from "@/lib/exam-tracks";

interface TopicNode {
  id: string;
  name: string;
  subtopic?: string | null;
}

interface ChapterNode {
  id: string;
  name: string;
  classLabel?: string | null;
  topics: TopicNode[];
}

interface SubjectNode {
  id: string;
  name: string;
  code: string;
  color: string;
  chapters: ChapterNode[];
}

interface LibraryQuestion {
  id: string;
  prompt: string;
  imageUrl?: string | null;
  type: string;
  difficulty: string;
  medium: string;
  examTrack: string;
  classLabel?: string | null;
  numericalAnswer?: number | null;
  subjectId: string;
  chapterId: string;
  topicId?: string | null;
  subject: { id: string; name: string; color: string };
  chapter: { id: string; name: string; classLabel?: string | null };
  topic?: { id: string; name: string; subtopic?: string | null } | null;
  createdBy?: { id: string; user: { fullName: string } } | null;
  options?: Array<{ id: string; label: string; text: string; isCorrect?: boolean }>;
  createdAt: string;
}

const DEFAULT_CLASSES = [
  "Class 6",
  "Class 7",
  "Class 8",
  "Class 9",
  "Class 10",
  "Class 11",
  "Class 12",
  "JEE",
  "NEET",
];

const OPTION_LABELS = ["A", "B", "C", "D"] as const;

export default function QuestionLibraryPage() {
  const { t } = useLang();
  const router = useRouter();

  const [subjects, setSubjects] = useState<SubjectNode[]>([]);
  const [mySubjectNames, setMySubjectNames] = useState<string[]>([]);
  const [questions, setQuestions] = useState<LibraryQuestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // Hierarchical 4-level filters: Class -> Subject -> Chapter/Topic -> Subtopic
  const [classFilter, setClassFilter] = useState("ALL");
  const [subjectFilter, setSubjectFilter] = useState("ALL");
  const [chapterFilter, setChapterFilter] = useState("ALL");
  const [topicFilter, setTopicFilter] = useState("ALL");
  const [subtopicFilter, setSubtopicFilter] = useState("ALL");
  const [typeFilter, setTypeFilter] = useState("ALL");
  const [diffFilter, setDiffFilter] = useState("ALL");
  const [mediumFilter, setMediumFilter] = useState("ALL");
  const [searchQ, setSearchQ] = useState("");
  const [onlyMySubjects, setOnlyMySubjects] = useState(false);

  // Multi-select state for making CBT
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Modals
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [addTab, setAddTab] = useState<"upload" | "write">("upload");
  const [taxModal, setTaxModal] = useState<null | "chapter" | "topic">(null);
  const [taxName, setTaxName] = useState("");
  const [taxSubtopic, setTaxSubtopic] = useState("");
  const [taxClass, setTaxClass] = useState("Class 11");
  const [taxSaving, setTaxSaving] = useState(false);

  // Destination taxonomy for adding new questions
  const [destClass, setDestClass] = useState("Class 11");
  const [destSubjectId, setDestSubjectId] = useState("");
  const [destChapterId, setDestChapterId] = useState("");
  const [destTopicId, setDestTopicId] = useState("");
  const [destSubtopic, setDestSubtopic] = useState("");
  const [destTrack, setDestTrack] = useState("JEE_MAIN");
  const [destMedium, setDestMedium] = useState<"ENGLISH" | "HINDI">("ENGLISH");

  // Single-question manual write state
  const [wType, setWType] = useState("SINGLE_CHOICE");
  const [wDiff, setWDiff] = useState("MEDIUM");
  const [wPrompt, setWPrompt] = useState("");
  const [wOpts, setWOpts] = useState<Array<{ label: string; text: string; isCorrect: boolean }>>(
    OPTION_LABELS.map((l) => ({ label: l, text: "", isCorrect: false }))
  );
  const [wNumAns, setWNumAns] = useState("");
  const [wSolution, setWSolution] = useState("");
  const [wSaving, setWSaving] = useState(false);

  const loadCatalog = useCallback(async () => {
    const res = await fetch("/api/catalog");
    if (!res.ok) return;
    const cat = await res.json();
    const list: SubjectNode[] = cat.subjects || [];
    setSubjects(list);
    const mine: string[] = Array.isArray(cat.currentTeacherSubjects)
      ? cat.currentTeacherSubjects
      : [];
    setMySubjectNames(mine);
    if (!destSubjectId && list.length > 0) {
      const preferred =
        list.find((s) => mine.some((m) => s.name.toLowerCase() === m.toLowerCase())) || list[0];
      setDestSubjectId(preferred.id);
      setDestChapterId(preferred.chapters[0]?.id || "");
    }
  }, [destSubjectId]);

  const loadQuestions = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams();
      if (classFilter !== "ALL") sp.set("classLabel", classFilter);
      if (subjectFilter !== "ALL") sp.set("subjectId", subjectFilter);
      if (chapterFilter !== "ALL") sp.set("chapterId", chapterFilter);
      if (topicFilter !== "ALL") sp.set("topicId", topicFilter);
      if (subtopicFilter !== "ALL") sp.set("subtopic", subtopicFilter);
      if (typeFilter !== "ALL") sp.set("type", typeFilter);
      if (diffFilter !== "ALL") sp.set("difficulty", diffFilter);
      if (mediumFilter !== "ALL") sp.set("medium", mediumFilter);
      if (searchQ.trim()) sp.set("q", searchQ.trim());
      sp.set("limit", "250");

      const res = await fetch(`/api/questions?${sp.toString()}`);
      const d = await safeReadJson(res);
      if (res.ok) {
        setQuestions((d.questions as LibraryQuestion[]) || []);
      } else {
        setErr(String(d.error || "Failed to load Question Library."));
      }
    } finally {
      setLoading(false);
    }
  }, [
    classFilter,
    subjectFilter,
    chapterFilter,
    topicFilter,
    subtopicFilter,
    typeFilter,
    diffFilter,
    mediumFilter,
    searchQ,
  ]);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  useEffect(() => {
    void loadQuestions();
  }, [loadQuestions]);

  // Derived cascading dropdowns
  const activeSubject = useMemo(
    () => subjects.find((s) => s.id === subjectFilter) || null,
    [subjects, subjectFilter]
  );

  const visibleChapters = useMemo(() => {
    const chaps = activeSubject ? activeSubject.chapters : [];
    if (classFilter === "ALL") return chaps;
    const matched = chaps.filter((c) => !c.classLabel || c.classLabel === classFilter);
    return matched.length > 0 ? matched : chaps;
  }, [activeSubject, classFilter]);

  const activeChapter = useMemo(
    () => visibleChapters.find((c) => c.id === chapterFilter) || null,
    [visibleChapters, chapterFilter]
  );

  const visibleTopics = useMemo(
    () => (activeChapter ? activeChapter.topics : []),
    [activeChapter]
  );

  const availableSubtopics = useMemo(() => {
    const set = new Set<string>();
    const sourceTopics =
      topicFilter !== "ALL"
        ? visibleTopics.filter((tp) => tp.id === topicFilter)
        : visibleTopics;
    for (const tp of sourceTopics) {
      if (tp.subtopic?.trim()) set.add(tp.subtopic.trim());
    }
    return Array.from(set).sort();
  }, [visibleTopics, topicFilter]);

  const allClassOptions = useMemo(() => {
    const set = new Set<string>(DEFAULT_CLASSES);
    for (const s of subjects) {
      for (const c of s.chapters) {
        if (c.classLabel?.trim()) set.add(c.classLabel.trim());
      }
    }
    for (const q of questions) {
      if (q.classLabel?.trim()) set.add(q.classLabel.trim());
    }
    return Array.from(set);
  }, [subjects, questions]);

  const filteredQuestions = useMemo(() => {
    if (!onlyMySubjects || mySubjectNames.length === 0) return questions;
    return questions.filter((q) =>
      mySubjectNames.some((m) => q.subject.name.toLowerCase().includes(m.toLowerCase()))
    );
  }, [questions, onlyMySubjects, mySubjectNames]);

  const destSubject = useMemo(
    () => subjects.find((s) => s.id === destSubjectId) || subjects[0] || null,
    [subjects, destSubjectId]
  );
  const destChapter = useMemo(
    () => destSubject?.chapters.find((c) => c.id === destChapterId) || destSubject?.chapters[0] || null,
    [destSubject, destChapterId]
  );

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const selectAllVisible = () => {
    const ids = filteredQuestions.map((q) => q.id);
    setSelectedIds((prev) => Array.from(new Set([...prev, ...ids])));
  };

  const openMakeCbt = () => {
    if (selectedIds.length === 0) return;
    const qp = new URLSearchParams({
      tab: "test",
      qIds: selectedIds.join(","),
    });
    router.push(`/teacher/manage?${qp.toString()}`);
  };

  const openAddModal = () => {
    setErr(null);
    if (classFilter !== "ALL") setDestClass(classFilter);
    if (subjectFilter !== "ALL") setDestSubjectId(subjectFilter);
    if (chapterFilter !== "ALL") setDestChapterId(chapterFilter);
    if (topicFilter !== "ALL") setDestTopicId(topicFilter);
    if (subtopicFilter !== "ALL") setDestSubtopic(subtopicFilter);
    setAddModalOpen(true);
  };

  const handleSaveTaxonomy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taxModal || !taxName.trim()) return;
    setTaxSaving(true);
    setErr(null);
    try {
      const payload =
        taxModal === "chapter"
          ? {
              kind: "chapter",
              subjectId: subjectFilter !== "ALL" ? subjectFilter : destSubjectId,
              name: taxName.trim(),
              classLabel: taxClass || undefined,
            }
          : {
              kind: "topic",
              chapterId: chapterFilter !== "ALL" ? chapterFilter : destChapterId,
              name: taxName.trim(),
              subtopic: taxSubtopic.trim() || undefined,
            };

      const res = await fetch("/api/library/taxonomy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const d = await safeReadJson(res);
      if (!res.ok) {
        setErr(String(d.error || "Could not create item."));
        return;
      }
      await loadCatalog();
      if (taxModal === "chapter" && d.chapter && typeof d.chapter === "object" && "id" in d.chapter) {
        const chId = String((d.chapter as { id: string }).id);
        setChapterFilter(chId);
        setDestChapterId(chId);
      } else if (taxModal === "topic" && d.topic && typeof d.topic === "object" && "id" in d.topic) {
        const tpId = String((d.topic as { id: string }).id);
        setTopicFilter(tpId);
        setDestTopicId(tpId);
      }
      setMsg(
        taxModal === "chapter"
          ? t(`Chapter "${taxName.trim()}" ready in Question Library.`, `अध्याय "${taxName.trim()}" जुड़ गया।`)
          : t(`Topic / Subtopic "${taxName.trim()}" ready in Question Library.`, `टॉपिक "${taxName.trim()}" जुड़ गया।`)
      );
      setTaxName("");
      setTaxSubtopic("");
      setTaxModal(null);
    } finally {
      setTaxSaving(false);
    }
  };

  const handleWriteQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!destSubject || !destChapter) {
      setErr(t("Select or add a Subject and Chapter first.", "पहले विषय और अध्याय चुनें।"));
      return;
    }
    if (wPrompt.trim().length < 3) {
      setErr(t("Enter the question text.", "प्रश्न लिखें।"));
      return;
    }
    const isNum = wType === "INTEGER" || wType === "NUMERICAL";
    setWSaving(true);
    setErr(null);
    try {
      const res = await fetch("/api/questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subjectId: destSubject.id,
          chapterId: destChapter.id,
          topicId: destTopicId || undefined,
          subtopic: destSubtopic.trim() || undefined,
          classLabel: destClass || undefined,
          examTrack: destTrack,
          medium: destMedium,
          type: wType,
          difficulty: wDiff,
          prompt: wPrompt.trim(),
          options: isNum ? [] : wOpts.map((o) => ({ ...o, text: o.text.trim() || `Option ${o.label}` })),
          numericalAnswer: isNum && wNumAns.trim() !== "" ? Number(wNumAns) : null,
          solutionText: wSolution.trim() || undefined,
        }),
      });
      const d = await safeReadJson(res);
      if (!res.ok) {
        setErr(String(d.error || "Could not save question."));
        return;
      }
      setMsg(
        t(
          "Saved to shared Question Library! Same-subject teachers can now use it in CBT exams.",
          "प्रश्न साझा लाइब्रेरी में सहेजा गया! सभी विषय शिक्षक इसे CBT में उपयोग कर सकते हैं।"
        )
      );
      setWPrompt("");
      setWOpts(OPTION_LABELS.map((l) => ({ label: l, text: "", isCorrect: false })));
      setWNumAns("");
      setWSolution("");
      setAddModalOpen(false);
      await loadCatalog();
      await loadQuestions();
    } finally {
      setWSaving(false);
    }
  };

  return (
    <AppShell>
      <PageHeader
        title={t("Shared Question Library", "साझा प्रश्न लाइब्रेरी")}
        description={t(
          "Organize questions by Class → Subject → Chapter / Topic → Subtopic. Any teacher teaching the same subject can select questions here and build a CBT exam in one tap.",
          "कक्षा → विषय → अध्याय / टॉपिक → सब-टॉपिक के अनुसार प्रश्न व्यवस्थित करें। एक ही विषय के सभी शिक्षक यहाँ से प्रश्न चुनकर CBT पेपर बना सकते हैं।"
        )}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setTaxClass(classFilter !== "ALL" ? classFilter : "Class 11");
                setTaxModal("chapter");
              }}
            >
              <FolderPlus className="h-4 w-4" /> {t("Add Chapter", "अध्याय जोड़ें")}
            </Button>
            <Button type="button" onClick={openAddModal}>
              <Plus className="h-4 w-4" /> {t("Add to Library", "लाइब्रेरी में जोड़ें")}
            </Button>
          </div>
        }
      />

      {msg && (
        <div className="mb-4 flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" /> {msg}
          </span>
          <button onClick={() => setMsg(null)} className="cursor-pointer opacity-70 hover:opacity-100">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      {err && (
        <div className="mb-4 flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
          <span>{err}</span>
          <button onClick={() => setErr(null)} className="cursor-pointer opacity-70 hover:opacity-100">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* 4-Level Cascading Hierarchy Filter Bar */}
      <Card className="mb-4 space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--fg-muted)]">
            <Layers className="h-4 w-4 text-[#1E3A8A] dark:text-blue-400" />
            <span>{t("Filter by Class · Subject · Topic · Subtopic", "कक्षा · विषय · टॉपिक · सब-टॉपिक")}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {mySubjectNames.length > 0 && (
              <button
                type="button"
                onClick={() => setOnlyMySubjects((v) => !v)}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  onlyMySubjects
                    ? "border-[#1E3A8A] bg-[#1E3A8A] text-white"
                    : "border-[var(--border)] bg-[var(--surface)] text-[var(--fg-muted)] hover:text-[var(--fg)]"
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                {t(`My Subject(s): ${mySubjectNames.join(", ")}`, `मेरे विषय: ${mySubjectNames.join(", ")}`)}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setClassFilter("ALL");
                setSubjectFilter("ALL");
                setChapterFilter("ALL");
                setTopicFilter("ALL");
                setSubtopicFilter("ALL");
                setTypeFilter("ALL");
                setDiffFilter("ALL");
                setMediumFilter("ALL");
                setSearchQ("");
                setOnlyMySubjects(false);
              }}
              className="cursor-pointer text-[11px] font-semibold text-blue-700 hover:underline dark:text-blue-400"
            >
              {t("Reset Filters", "फ़िल्टर रीसेट")}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <label className="space-y-1 text-[11px] font-semibold text-[var(--fg-muted)]">
            <span>{t("1. Class / Level", "1. कक्षा")}</span>
            <Select
              value={classFilter}
              onChange={(e) => {
                setClassFilter(e.target.value);
                setChapterFilter("ALL");
                setTopicFilter("ALL");
                setSubtopicFilter("ALL");
              }}
              className="h-9 text-xs"
            >
              <option value="ALL">{t("All Classes", "सभी कक्षाएँ")}</option>
              {allClassOptions.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </Select>
          </label>

          <label className="space-y-1 text-[11px] font-semibold text-[var(--fg-muted)]">
            <span>{t("2. Subject", "2. विषय")}</span>
            <Select
              value={subjectFilter}
              onChange={(e) => {
                setSubjectFilter(e.target.value);
                setChapterFilter("ALL");
                setTopicFilter("ALL");
                setSubtopicFilter("ALL");
              }}
              className="h-9 text-xs"
            >
              <option value="ALL">{t("All Subjects", "सभी विषय")}</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {mySubjectNames.some((m) => s.name.toLowerCase() === m.toLowerCase()) ? " ★" : ""}
                </option>
              ))}
            </Select>
          </label>

          <label className="space-y-1 text-[11px] font-semibold text-[var(--fg-muted)]">
            <span className="flex items-center justify-between">
              <span>{t("3. Chapter / Topic", "3. अध्याय / टॉपिक")}</span>
              {subjectFilter !== "ALL" && (
                <button
                  type="button"
                  onClick={() => {
                    setTaxClass(classFilter !== "ALL" ? classFilter : "Class 11");
                    setTaxModal("chapter");
                  }}
                  className="cursor-pointer text-[10px] font-bold text-[#1E3A8A] hover:underline dark:text-blue-400"
                >
                  + Add
                </button>
              )}
            </span>
            <Select
              value={chapterFilter}
              disabled={subjectFilter === "ALL"}
              onChange={(e) => {
                setChapterFilter(e.target.value);
                setTopicFilter("ALL");
                setSubtopicFilter("ALL");
              }}
              className="h-9 text-xs disabled:opacity-60"
            >
              <option value="ALL">
                {subjectFilter === "ALL"
                  ? t("Select a Subject first", "पहले विषय चुनें")
                  : t("All Chapters", "सभी अध्याय")}
              </option>
              {visibleChapters.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}{c.classLabel ? ` (${c.classLabel})` : ""}
                </option>
              ))}
            </Select>
          </label>

          <label className="space-y-1 text-[11px] font-semibold text-[var(--fg-muted)]">
            <span className="flex items-center justify-between">
              <span>{t("4. Topic / Subtopic", "4. टॉपिक / सब-टॉपिक")}</span>
              {chapterFilter !== "ALL" && (
                <button
                  type="button"
                  onClick={() => setTaxModal("topic")}
                  className="cursor-pointer text-[10px] font-bold text-[#1E3A8A] hover:underline dark:text-blue-400"
                >
                  + Add
                </button>
              )}
            </span>
            <Select
              value={topicFilter}
              disabled={chapterFilter === "ALL"}
              onChange={(e) => {
                setTopicFilter(e.target.value);
                setSubtopicFilter("ALL");
              }}
              className="h-9 text-xs disabled:opacity-60"
            >
              <option value="ALL">
                {chapterFilter === "ALL"
                  ? t("Select a Chapter first", "पहले अध्याय चुनें")
                  : t("All Topics", "सभी टॉपिक")}
              </option>
              {visibleTopics.map((tp) => (
                <option key={tp.id} value={tp.id}>
                  {tp.name}{tp.subtopic ? ` → ${tp.subtopic}` : ""}
                </option>
              ))}
            </Select>
          </label>
        </div>

        {/* Subtopic pills + quick search/type/diff/medium row */}
        {availableSubtopics.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--border)] pt-2.5">
            <span className="flex items-center gap-1 text-[11px] font-semibold text-[var(--fg-muted)]">
              <Tag className="h-3 w-3" /> {t("Subtopics:", "सब-टॉपिक:")}
            </span>
            <button
              type="button"
              onClick={() => setSubtopicFilter("ALL")}
              className={`cursor-pointer rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                subtopicFilter === "ALL"
                  ? "bg-[#1E3A8A] text-white"
                  : "border border-[var(--border)] bg-[var(--surface)] text-[var(--fg-muted)]"
              }`}
            >
              {t("All", "सभी")}
            </button>
            {availableSubtopics.map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setSubtopicFilter(st)}
                className={`cursor-pointer rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  subtopicFilter === st
                    ? "bg-[#1E3A8A] text-white"
                    : "border border-[var(--border)] bg-[var(--surface)] text-[var(--fg-muted)] hover:border-[#1E3A8A]"
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        )}

        <div className="grid grid-cols-2 gap-2 border-t border-[var(--border)] pt-2.5 lg:grid-cols-5">
          <div className="relative col-span-2 lg:col-span-2">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-[var(--fg-muted)]" />
            <Input
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder={t("Search question text…", "प्रश्न खोजें…")}
              className="h-8.5 pl-8 text-xs"
            />
          </div>
          <Select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="h-8.5 text-xs">
            <option value="ALL">{t("All Types", "सभी प्रकार")}</option>
            <option value="SINGLE_CHOICE">Single Correct</option>
            <option value="MULTIPLE_CHOICE">Multiple Correct</option>
            <option value="INTEGER">Integer</option>
            <option value="NUMERICAL">Numerical</option>
            <option value="ASSERTION_REASON">Assertion / Reason</option>
            <option value="MATCH_FOLLOWING">Match Following</option>
          </Select>
          <Select value={diffFilter} onChange={(e) => setDiffFilter(e.target.value)} className="h-8.5 text-xs">
            <option value="ALL">{t("All Levels", "सभी स्तर")}</option>
            <option value="EASY">Easy</option>
            <option value="MEDIUM">Medium</option>
            <option value="HARD">Hard</option>
          </Select>
          <Select value={mediumFilter} onChange={(e) => setMediumFilter(e.target.value)} className="h-8.5 text-xs">
            <option value="ALL">{t("All Mediums", "सभी माध्यम")}</option>
            <option value="ENGLISH">English</option>
            <option value="HINDI">हिंदी (Hindi)</option>
          </Select>
        </div>
      </Card>

      {/* Result toolbar */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-[var(--fg-muted)]">
          {loading
            ? t("Loading shared library…", "लाइब्रेरी लोड हो रही है…")
            : t(
                `Showing ${filteredQuestions.length} shared question(s) · ${selectedIds.length} selected for CBT`,
                `${filteredQuestions.length} साझा प्रश्न · CBT हेतु ${selectedIds.length} चयनित`
              )}
        </span>
        <div className="flex flex-wrap items-center gap-2">
          {filteredQuestions.length > 0 && (
            <Button type="button" size="sm" variant="outline" onClick={selectAllVisible}>
              {t("Select All Visible", "सभी चुनें")}
            </Button>
          )}
          {selectedIds.length > 0 && (
            <>
              <Button type="button" size="sm" variant="outline" onClick={() => setSelectedIds([])}>
                {t("Clear", "हटाएँ")}
              </Button>
              <Button type="button" size="sm" onClick={openMakeCbt} className="bg-emerald-700 hover:bg-emerald-800">
                <ClipboardList className="h-3.5 w-3.5" />
                {t(`Make CBT Exam (${selectedIds.length})`, `CBT बनाएँ (${selectedIds.length})`)}
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Question Cards */}
      {loading ? (
        <Card className="p-8 text-center text-sm text-[var(--fg-muted)]">
          {t("Loading questions from your institute library…", "संस्थान लाइब्रेरी से प्रश्न लोड हो रहे हैं…")}
        </Card>
      ) : filteredQuestions.length === 0 ? (
        <Card className="p-10 text-center">
          <BookOpen className="mx-auto h-9 w-9 text-[var(--fg-muted)] opacity-50" />
          <p className="mt-3 text-sm font-bold text-[var(--fg)]">
            {t("No questions match these filters yet.", "इस फ़िल्टर में अभी कोई प्रश्न नहीं है।")}
          </p>
          <p className="mt-1 text-xs text-[var(--fg-muted)]">
            {t(
              "Upload a PDF/photo or write a question — it will automatically be shared with every teacher teaching this subject.",
              "PDF/फ़ोटो अपलोड करें या नया प्रश्न लिखें — यह एक ही विषय के सभी शिक्षकों के साथ साझा होगा।"
            )}
          </p>
          <Button type="button" className="mt-4" onClick={openAddModal}>
            <Plus className="h-4 w-4" /> {t("Add Questions to Library", "लाइब्रेरी में प्रश्न जोड़ें")}
          </Button>
        </Card>
      ) : (
        <div className="space-y-3 pb-24">
          {filteredQuestions.map((q) => {
            const checked = selectedIds.includes(q.id);
            const isNum = q.type === "INTEGER" || q.type === "NUMERICAL";
            const answered = isNum
              ? q.numericalAnswer !== null && q.numericalAnswer !== undefined
              : Boolean(q.options?.some((o) => o.isCorrect));
            const correctLabels = (q.options || []).filter((o) => o.isCorrect).map((o) => o.label);
            const cls = q.classLabel || q.chapter?.classLabel || "";
            return (
              <div
                key={q.id}
                onClick={() => toggleSelect(q.id)}
                className={`cursor-pointer rounded-2xl border p-4 transition-colors ${
                  checked
                    ? "border-[#1E3A8A] bg-blue-50/45 shadow-sm dark:border-blue-500 dark:bg-blue-950/25"
                    : "border-[var(--border)] bg-[var(--surface)] hover:border-blue-300"
                }`}
              >
                <div className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => {}}
                    className="mt-1 h-4 w-4 shrink-0 accent-[#1E3A8A]"
                  />
                  <div className="min-w-0 flex-1 space-y-2.5">
                    {/* Taxonomy Breadcrumb + Badges */}
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      {cls && <Badge variant="cobalt">{cls}</Badge>}
                      <Badge variant="cobalt">{q.subject.name}</Badge>
                      <span className="rounded-md bg-[var(--surface-muted)] px-2 py-0.5 font-medium text-[var(--fg-muted)]">
                        {q.chapter.name}
                        {q.topic?.name ? ` › ${q.topic.name}` : ""}
                        {q.topic?.subtopic ? ` › ${q.topic.subtopic}` : ""}
                      </span>
                      <Badge variant={q.type === "MULTIPLE_CHOICE" ? "crimson" : isNum ? "amber" : "neutral"}>
                        {q.type === "MULTIPLE_CHOICE"
                          ? "Multiple"
                          : q.type === "INTEGER"
                          ? "Integer"
                          : q.type === "NUMERICAL"
                          ? "Numerical"
                          : "Single"}
                      </Badge>
                      <Badge variant={q.difficulty === "HARD" ? "crimson" : q.difficulty === "EASY" ? "emerald" : "amber"}>
                        {q.difficulty}
                      </Badge>
                      <Badge variant={answered ? "emerald" : "amber"}>
                        {answered
                          ? isNum
                            ? `Ans: ${q.numericalAnswer}`
                            : `Ans: ${correctLabels.join(", ")}`
                          : "Answer Optional"}
                      </Badge>
                      {q.medium === "HINDI" && <Badge variant="teal">हिंदी</Badge>}
                      {q.createdBy?.user?.fullName && (
                        <span className="ml-auto text-[10px] font-medium text-[var(--fg-muted)]">
                          {t(`By ${q.createdBy.user.fullName}`, `${q.createdBy.user.fullName} द्वारा`)}
                        </span>
                      )}
                    </div>

                    {/* Rendered Question */}
                    <div className="text-sm leading-relaxed text-[var(--fg)]">
                      <MathText text={q.prompt} />
                    </div>

                    {/* Diagram if present */}
                    {q.imageUrl && (
                      <div className="max-w-md" onClick={(e) => e.stopPropagation()}>
                        <QuestionAttachment url={q.imageUrl} alt="Question diagram" compact />
                      </div>
                    )}

                    {/* Options grid */}
                    {!isNum && (q.options || []).length > 0 && (
                      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                        {(q.options || []).map((o) => (
                          <div
                            key={o.id}
                            className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs ${
                              o.isCorrect
                                ? "border-emerald-500 bg-emerald-50 font-semibold text-emerald-900 dark:bg-emerald-950/35 dark:text-emerald-200"
                                : "border-[var(--border)] bg-[var(--surface-muted)]/35 text-[var(--fg)]"
                            }`}
                          >
                            <span
                              className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded font-mono text-[10px] font-bold ${
                                o.isCorrect ? "bg-emerald-600 text-white" : "bg-[var(--surface)] text-[#1E3A8A]"
                              }`}
                            >
                              {o.label}
                            </span>
                            <span className="min-w-0 flex-1 overflow-x-auto">
                              <MathText text={o.text} />
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Sticky Bottom CBT Builder Action Bar */}
      {selectedIds.length > 0 && (
        <div className="fixed right-4 bottom-4 left-4 z-40 mx-auto flex max-w-2xl flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#1E3A8A] bg-[#0B1221] px-4 py-3 text-white shadow-xl lg:left-64">
          <div className="text-xs sm:text-sm">
            <span className="font-bold">{selectedIds.length}</span>{" "}
            {t("question(s) selected from Library", "प्रश्न लाइब्रेरी से चयनित")}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="cursor-pointer rounded-lg border border-white/25 px-3 py-1.5 text-xs font-semibold text-white/90 hover:bg-white/10"
            >
              {t("Clear", "हटाएँ")}
            </button>
            <Button
              type="button"
              size="sm"
              onClick={openMakeCbt}
              className="bg-emerald-600 text-white hover:bg-emerald-700"
            >
              <ClipboardList className="h-4 w-4" />
              {t("Make CBT Exam", "CBT परीक्षा बनाएँ")}
            </Button>
          </div>
        </div>
      )}

      {/* Modal: Add Chapter / Topic / Subtopic */}
      {taxModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleSaveTaxonomy}
            className="w-full max-w-md space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[var(--fg)]">
                {taxModal === "chapter"
                  ? t("Add Chapter / Topic", "नया अध्याय / टॉपिक जोड़ें")
                  : t("Add Topic / Subtopic", "नया टॉपिक / सब-टॉपिक जोड़ें")}
              </h3>
              <button type="button" onClick={() => setTaxModal(null)} className="cursor-pointer p-1 text-[var(--fg-muted)]">
                <X className="h-5 w-5" />
              </button>
            </div>
            {taxModal === "chapter" ? (
              <>
                <label className="block space-y-1 text-xs font-semibold">
                  <span>{t("Subject", "विषय")}</span>
                  <Select
                    value={subjectFilter !== "ALL" ? subjectFilter : destSubjectId}
                    onChange={(e) => {
                      setSubjectFilter(e.target.value);
                      setDestSubjectId(e.target.value);
                    }}
                  >
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </Select>
                </label>
                <label className="block space-y-1 text-xs font-semibold">
                  <span>{t("Class / Level", "कक्षा")}</span>
                  <Select value={taxClass} onChange={(e) => setTaxClass(e.target.value)}>
                    {allClassOptions.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </Select>
                </label>
                <label className="block space-y-1 text-xs font-semibold">
                  <span>{t("Chapter / Topic Name *", "अध्याय का नाम *")}</span>
                  <Input
                    required
                    value={taxName}
                    onChange={(e) => setTaxName(e.target.value)}
                    placeholder={t("e.g. Vectors & 3D Geometry", "उदा. सदिश एवं 3D ज्यामिति")}
                  />
                </label>
              </>
            ) : (
              <>
                <label className="block space-y-1 text-xs font-semibold">
                  <span>{t("Topic Name *", "टॉपिक का नाम *")}</span>
                  <Input
                    required
                    value={taxName}
                    onChange={(e) => setTaxName(e.target.value)}
                    placeholder={t("e.g. Dot Product", "उदा. अदिश गुणनफल")}
                  />
                </label>
                <label className="block space-y-1 text-xs font-semibold">
                  <span>{t("Subtopic (Optional)", "सब-टॉपिक (वैकल्पिक)")}</span>
                  <Input
                    value={taxSubtopic}
                    onChange={(e) => setTaxSubtopic(e.target.value)}
                    placeholder={t("e.g. Projection of a Vector", "उदा. सदिश का प्रक्षेप")}
                  />
                </label>
              </>
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setTaxModal(null)}>
                {t("Cancel", "रद्द करें")}
              </Button>
              <Button type="submit" loading={taxSaving}>
                {t("Save", "सहेजें")}
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Add Questions to Shared Library (Upload PDF/Photo OR Write Manually) */}
      {addModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-2xl">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-[var(--fg)]">
                  {t("Add Questions to Shared Library", "साझा लाइब्रेरी में प्रश्न जोड़ें")}
                </h3>
                <p className="text-xs text-[var(--fg-muted)]">
                  {t(
                    "Tag with Class → Subject → Chapter → Topic → Subtopic so all same-subject teachers can reuse them.",
                    "कक्षा → विषय → अध्याय → टॉपिक → सब-टॉपिक चुनें ताकि सभी विषय शिक्षक उपयोग कर सकें।"
                  )}
                </p>
              </div>
              <button type="button" onClick={() => setAddModalOpen(false)} className="cursor-pointer p-1 text-[var(--fg-muted)]">
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Destination Taxonomy Picker */}
            <div className="mb-4 grid grid-cols-1 gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/35 p-3 sm:grid-cols-2 lg:grid-cols-3">
              <label className="space-y-1 text-[11px] font-semibold">
                <span>{t("Class / Level", "कक्षा")}</span>
                <Select value={destClass} onChange={(e) => setDestClass(e.target.value)} className="h-8.5 text-xs">
                  {allClassOptions.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </Select>
              </label>
              <label className="space-y-1 text-[11px] font-semibold">
                <span>{t("Subject", "विषय")}</span>
                <Select
                  value={destSubjectId}
                  onChange={(e) => {
                    const s = subjects.find((x) => x.id === e.target.value);
                    setDestSubjectId(e.target.value);
                    setDestChapterId(s?.chapters[0]?.id || "");
                    setDestTopicId("");
                  }}
                  className="h-8.5 text-xs"
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </Select>
              </label>
              <label className="space-y-1 text-[11px] font-semibold">
                <span>{t("Chapter / Topic", "अध्याय")}</span>
                <Select
                  value={destChapterId}
                  onChange={(e) => {
                    setDestChapterId(e.target.value);
                    setDestTopicId("");
                  }}
                  className="h-8.5 text-xs"
                >
                  {(destSubject?.chapters || []).map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </Select>
              </label>
              <label className="space-y-1 text-[11px] font-semibold">
                <span>{t("Topic (Optional)", "टॉपिक (वैकल्पिक)")}</span>
                <Select value={destTopicId} onChange={(e) => setDestTopicId(e.target.value)} className="h-8.5 text-xs">
                  <option value="">{t("— None —", "— कोई नहीं —")}</option>
                  {(destChapter?.topics || []).map((tp) => (
                    <option key={tp.id} value={tp.id}>
                      {tp.name}{tp.subtopic ? ` → ${tp.subtopic}` : ""}
                    </option>
                  ))}
                </Select>
              </label>
              <label className="space-y-1 text-[11px] font-semibold">
                <span>{t("Subtopic (Optional)", "सब-टॉपिक (वैकल्पिक)")}</span>
                <Input
                  value={destSubtopic}
                  onChange={(e) => setDestSubtopic(e.target.value)}
                  placeholder={t("e.g. Projection", "उदा. प्रक्षेप")}
                  className="h-8.5 text-xs"
                />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1 text-[11px] font-semibold">
                  <span>{t("Track", "ट्रैक")}</span>
                  <Select value={destTrack} onChange={(e) => setDestTrack(e.target.value)} className="h-8.5 text-xs">
                    {ALL_EXAM_TRACK_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                  </Select>
                </label>
                <label className="space-y-1 text-[11px] font-semibold">
                  <span>{t("Medium", "माध्यम")}</span>
                  <Select
                    value={destMedium}
                    onChange={(e) => setDestMedium(e.target.value as "ENGLISH" | "HINDI")}
                    className="h-8.5 text-xs"
                  >
                    <option value="ENGLISH">English</option>
                    <option value="HINDI">हिंदी</option>
                  </Select>
                </label>
              </div>
            </div>

            {/* Mode Switch */}
            <div className="mb-4 inline-flex rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/50 p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setAddTab("upload")}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 ${
                  addTab === "upload" ? "bg-[#1E3A8A] text-white" : "text-[var(--fg-muted)]"
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" /> {t("Upload PDF / Photo (AI Auto-Type)", "PDF / फ़ोटो अपलोड (AI टाइपिंग)")}
              </button>
              <button
                type="button"
                onClick={() => setAddTab("write")}
                className={`cursor-pointer rounded-lg px-3 py-1.5 ${
                  addTab === "write" ? "bg-[#1E3A8A] text-white" : "text-[var(--fg-muted)]"
                }`}
              >
                {t("Write Single Question", "एकल प्रश्न लिखें")}
              </button>
            </div>

            {addTab === "upload" ? (
              <ScreenshotQuestionUploader
                subjects={subjects}
                defaultSubjectId={destSubjectId}
                defaultMedium={destMedium}
                examTrack={destTrack}
                saveLabel={t("Save Questions to Library", "लाइब्रेरी में सहेजें")}
                onCancel={() => setAddModalOpen(false)}
                onSave={async (items: ScreenshotDraftItem[], onProgress) => {
                  const CHUNK = 5;
                  let totalSaved = 0;
                  let totalReused = 0;
                  const errs: string[] = [];
                  for (let start = 0; start < items.length; start += CHUNK) {
                    const chunk = items.slice(start, start + CHUNK).map((it) => ({
                      ...it,
                      subjectId: destSubjectId || it.subjectId,
                      chapterId: destChapterId || it.chapterId,
                      classLabel: destClass || undefined,
                      topicId: destTopicId || undefined,
                      subtopic: destSubtopic.trim() || undefined,
                    }));
                    onProgress?.(start, items.length);
                    const res = await fetch("/api/questions/bulk-save", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        questions: chunk,
                        examTrack: destTrack,
                        defaultMedium: destMedium,
                        classLabel: destClass || undefined,
                        topicId: destTopicId || undefined,
                        subtopic: destSubtopic.trim() || undefined,
                      }),
                    });
                    const d = await safeReadJson(res);
                    if (!res.ok) throw new Error(String(d.error || "Failed saving questions."));
                    totalSaved += Number(d.saved || 0);
                    totalReused += Number(d.reused || 0);
                    if (Array.isArray(d.errors) && d.errors.length > 0) {
                      errs.push(...d.errors.map(String));
                    }
                    onProgress?.(Math.min(start + CHUNK, items.length), items.length);
                  }
                  setMsg(
                    t(
                      `Added ${totalSaved} new${totalReused ? ` (${totalReused} already in library)` : ""} question(s) under ${destClass} · ${destSubject?.name || ""} · ${destChapter?.name || ""}${destSubtopic ? ` · ${destSubtopic}` : ""}.`,
                      `${totalSaved} नए प्रश्न ${destClass} · ${destSubject?.name || ""} · ${destChapter?.name || ""} में जोड़े गए।`
                    )
                  );
                  setAddModalOpen(false);
                  await loadQuestions();
                  if (errs.length > 0 && totalSaved === 0 && totalReused === 0) {
                    throw new Error(errs[0]);
                  }
                }}
              />
            ) : (
              <form onSubmit={handleWriteQuestion} className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <Select value={wType} onChange={(e) => setWType(e.target.value)} className="h-9 text-xs">
                    <option value="SINGLE_CHOICE">Single Correct</option>
                    <option value="MULTIPLE_CHOICE">Multiple Correct</option>
                    <option value="INTEGER">Integer Type</option>
                    <option value="NUMERICAL">Numerical Value</option>
                  </Select>
                  <Select value={wDiff} onChange={(e) => setWDiff(e.target.value)} className="h-9 text-xs">
                    <option value="EASY">Easy</option>
                    <option value="MEDIUM">Medium</option>
                    <option value="HARD">Hard</option>
                  </Select>
                </div>
                <Textarea
                  rows={3}
                  required
                  value={wPrompt}
                  onChange={(e) => setWPrompt(e.target.value)}
                  placeholder={t("Write question (supports LaTeX math in $...$ and Hindi)…", "प्रश्न लिखें (LaTeX $...$ और हिंदी समर्थित)…")}
                />
                {wPrompt.includes("$") && (
                  <div className="rounded-lg border border-blue-100 bg-blue-50/40 px-3 py-2 text-xs">
                    <MathText text={wPrompt} />
                  </div>
                )}
                {wType === "INTEGER" || wType === "NUMERICAL" ? (
                  <Input
                    type="number"
                    step={wType === "INTEGER" ? "1" : "any"}
                    value={wNumAns}
                    onChange={(e) => setWNumAns(e.target.value)}
                    placeholder={t("Answer value (optional for now)", "उत्तर मान (वैकल्पिक)")}
                    className="w-56 font-mono"
                  />
                ) : (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {wOpts.map((o, idx) => (
                      <div key={o.label} className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setWOpts((prev) =>
                              prev.map((item, i) =>
                                wType === "MULTIPLE_CHOICE"
                                  ? i === idx ? { ...item, isCorrect: !item.isCorrect } : item
                                  : { ...item, isCorrect: i === idx }
                              )
                            )
                          }
                          className={`h-8 w-8 shrink-0 cursor-pointer rounded-lg border font-mono text-xs font-bold ${
                            o.isCorrect
                              ? "border-emerald-600 bg-emerald-600 text-white"
                              : "border-[var(--border)] bg-[var(--surface)] text-[var(--fg-muted)]"
                          }`}
                        >
                          {o.label}
                        </button>
                        <Input
                          value={o.text}
                          onChange={(e) =>
                            setWOpts((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, text: e.target.value } : item))
                            )
                          }
                          placeholder={`Option ${o.label}`}
                          className="h-8 text-xs"
                        />
                      </div>
                    ))}
                  </div>
                )}
                <Textarea
                  rows={2}
                  value={wSolution}
                  onChange={(e) => setWSolution(e.target.value)}
                  placeholder={t("Solution / Explanation (optional)", "हल / व्याख्या (वैकल्पिक)")}
                />
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="outline" onClick={() => setAddModalOpen(false)}>
                    {t("Cancel", "रद्द करें")}
                  </Button>
                  <Button type="submit" loading={wSaving}>
                    {t("Save to Library", "लाइब्रेरी में सहेजें")}
                  </Button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </AppShell>
  );
}
