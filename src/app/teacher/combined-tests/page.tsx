"use client";

import React, { useCallback, useEffect, useState, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Plus,
  Users,
  CheckCircle2,
  Trash2,
  BookOpen,
  PenLine,
  Send,
  Lock,
  Unlock,
  Layers,
  X,
  ImagePlus,
  Wand2,
  Eye,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageContext";
import {
  ScreenshotDraftItem,
  ScreenshotQuestionUploader,
  safeReadJson,
} from "@/components/ScreenshotQuestionUploader";
import { PreSubmitReviewModal } from "@/components/PreSubmitReviewModal";
import { QuestionAttachment } from "@/components/QuestionAttachment";
import { MathText } from "@/components/MathText";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  LoadingState,
  PageHeader,
  Select,
  Textarea,
} from "@/components/ui";
import {
  localizeDifficulty,
  localizeMediumBadge,
  localizeQuestionType,
  localizeStatus,
  localizeTrack,
} from "@/lib/i18n";
import {
  ALL_EXAM_TRACK_OPTIONS,
  defaultSectionsForTrack,
  filterSubjectsForTrack,
  isJeeTrack,
  isNeetTrack,
  isSubjectAllowedForTrack,
  trackRuleLabel,
} from "@/lib/exam-tracks";

interface Catalog {
  subjects: Array<{ id: string; name: string; chapters: Array<{ id: string; name: string }> }>;
  batches: Array<{ id: string; name: string; medium?: string }>;
  teachers: Array<{ id: string; specialization: string | null; user: { id: string; fullName: string } }>;
}

interface CombinedQuestion {
  id: string;
  positiveMarks: number;
  negativeMarks: number;
  question: {
    id: string;
    prompt: string;
    imageUrl?: string | null;
    type: string;
    difficulty: string;
    medium: string;
    numericalAnswer?: number | null;
    subject: { id: string; name: string };
    chapter: { id: string; name: string };
    options?: Array<{ id: string; label: string; text: string; isCorrect: boolean }>;
  };
}

interface CombinedSection {
  id: string;
  name: string;
  subjectId: string | null;
  assignedTeacherId: string | null;
  targetQuestions: number;
  status: string;
  positiveMarks: number;
  negativeMarks: number;
  subject: { id: string; name: string } | null;
  assignedTeacher: { id: string; user: { id: string; fullName: string; avatarUrl: string | null } } | null;
  questions: CombinedQuestion[];
}

interface CombinedTest {
  id: string;
  title: string;
  code: string;
  examTrack: string;
  category: string;
  medium: string;
  durationMinutes: number;
  totalMarks: number;
  approvalStatus: string;
  isAllIndia: boolean;
  createdById: string | null;
  createdBy?: { user: { fullName: string } } | null;
  batchLinks: Array<{ batch: { id: string; name: string } }>;
  sections: CombinedSection[];
}

interface BankQ {
  id: string;
  prompt: string;
  type: string;
  difficulty: string;
  medium: string;
  subject: { id: string; name: string };
  chapter: { id: string; name: string };
}

function CombinedTestsInner() {
  const sp = useSearchParams();
  const initialTestId = sp.get("testId");
  const { lang, t } = useLang();

  const [catalog, setCatalog] = useState<Catalog>({ subjects: [], batches: [], teachers: [] });
  const [allowedTracks, setAllowedTracks] = useState<string[]>(["JEE_MAIN", "JEE_ADVANCED", "NEET", "CBSE"]);
  const [trackFilter, setTrackFilter] = useState<"ALL" | "JEE" | "NEET" | "CBSE">("ALL");
  const [tests, setTests] = useState<CombinedTest[]>([]);
  const [currentTeacherId, setCurrentTeacherId] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(initialTestId);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // Create combined paper form
  const [showCreate, setShowCreate] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newTrack, setNewTrack] = useState("JEE_MAIN");
  const [newCat, setNewCat] = useState("MOCK");
  const [newMedium, setNewMedium] = useState<"ENGLISH" | "HINDI" | "BILINGUAL">("ENGLISH");
  const [newDur, setNewDur] = useState(180);
  const [newStartAt, setNewStartAt] = useState(() => {
    const d = new Date();
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 16);
  });
  const [newEndAt, setNewEndAt] = useState(() => {
    const d = new Date(Date.now() + 180 * 60_000);
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 16);
  });
  const [newBatchId, setNewBatchId] = useState("");
  const [newAllIndia, setNewAllIndia] = useState(false);
  const [draftSections, setDraftSections] = useState<
    Array<{ name: string; subjectId: string; assignedTeacherId: string; targetQuestions: number; positiveMarks: number; negativeMarks: number }>
  >([]);
  const [creating, setCreating] = useState(false);

  // Section modal: pick from bank, write new question, or upload photo/screenshot
  const [modalSec, setModalSec] = useState<{ sec: CombinedSection; mode: "bank" | "write" | "photo" } | null>(null);
  const [bankQs, setBankQs] = useState<BankQ[]>([]);
  const [bankSearch, setBankSearch] = useState("");
  const [pickedIds, setPickedIds] = useState<string[]>([]);
  const [savingQ, setSavingQ] = useState(false);

  // New inline question fields
  const [qPrompt, setQPrompt] = useState("");
  const [qChapterId, setQChapterId] = useState("");
  const [qType, setQType] = useState("SINGLE_CHOICE");
  const [qDiff, setQDiff] = useState("MEDIUM");
  const [qNum, setQNum] = useState("");
  const [qOpts, setQOpts] = useState([
    { label: "A", text: "", isCorrect: false },
    { label: "B", text: "", isCorrect: false },
    { label: "C", text: "", isCorrect: false },
    { label: "D", text: "", isCorrect: false },
  ]);
  const [qSol, setQSol] = useState("");
  const [inlineNumVals, setInlineNumVals] = useState<Record<string, string>>({});
  const [savingAnsId, setSavingAnsId] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [cRes, tRes] = await Promise.all([
        fetch("/api/catalog").then((r) => r.json()),
        fetch(
          initialTestId
            ? `/api/tests/combined?testId=${encodeURIComponent(initialTestId)}`
            : "/api/tests/combined"
        ).then((r) => r.json()),
      ]);
      const cat: Catalog = {
        subjects: cRes.subjects || [],
        batches: cRes.batches || [],
        teachers: cRes.teachers || [],
      };
      setCatalog(cat);
      // Any teacher can create a collaborative combined paper across any track and invite other subject teachers.
      const allTracks = ALL_EXAM_TRACK_OPTIONS.map((o) => o.value);
      setAllowedTracks(allTracks);
      const defaultTrack = allTracks.includes(newTrack) ? newTrack : allTracks[0];

      const list: CombinedTest[] = tRes.tests || [];
      setTests(list);
      setCurrentTeacherId(tRes.currentTeacherId || null);
      setIsAdmin(!!tRes.isAdmin);
      setActiveId((prev) => {
        if (initialTestId && list.some((x) => x.id === initialTestId)) return initialTestId;
        if (prev && list.some((x) => x.id === prev)) return prev;
        return list[0]?.id || null;
      });
      if (cat.batches[0] && !newBatchId) setNewBatchId(cat.batches[0].id);
      if (draftSections.length === 0 && cat.subjects.length > 0) {
        setDraftSections(defaultSectionsForTrack(cat.subjects, cat.teachers, defaultTrack, 25));
      }
    } finally {
      setLoading(false);
    }
  }, [draftSections.length, initialTestId, newBatchId, newTrack]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const activeTest = tests.find((x) => x.id === activeId) || null;

  const isCollaboratorOnTest = (paper: CombinedTest | null) => {
    if (!paper) return false;
    if (isAdmin) return true;
    if (currentTeacherId && paper.createdById === currentTeacherId) return true;
    if (currentTeacherId && paper.sections.some((s) => s.assignedTeacherId === currentTeacherId)) return true;
    return false;
  };

  const canEditSection = (sec: CombinedSection, paper: CombinedTest) => {
    if (isAdmin) return true;
    if (currentTeacherId && paper.createdById === currentTeacherId) return true;
    if (currentTeacherId && sec.assignedTeacherId === currentTeacherId) return true;
    if (isCollaboratorOnTest(paper) && !sec.assignedTeacherId) return true;
    return false;
  };

  const [showAddSection, setShowAddSection] = useState(false);
  const [reviewSubmitStatus, setReviewSubmitStatus] = useState<"PENDING_APPROVAL" | "PUBLISHED" | null>(null);
  const [addSecName, setAddSecName] = useState("");
  const [addSecSubjectId, setAddSecSubjectId] = useState("");
  const [addSecTeacherId, setAddSecTeacherId] = useState("");
  const [addSecTarget, setAddSecTarget] = useState(10);
  const [addSecPos, setAddSecPos] = useState(4);
  const [addSecNeg, setAddSecNeg] = useState(1);
  const [addingSec, setAddingSec] = useState(false);
  const [reassigningSecId, setReassigningSecId] = useState<string | null>(null);

  const handleAddSectionToActive = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTest) return;
    setAddingSec(true);
    setErr(null);
    setMsg(null);
    try {
      const subjObj = catalog.subjects.find((s) => s.id === addSecSubjectId);
      const secName = addSecName.trim() || subjObj?.name || "";
      const res = await fetch(`/api/tests/${activeTest.id}/sections`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: secName,
          subjectId: addSecSubjectId || undefined,
          assignedTeacherId: addSecTeacherId || undefined,
          targetQuestions: Number(addSecTarget) || 10,
          positiveMarks: Number(addSecPos) || 4,
          negativeMarks: Number(addSecNeg),
        }),
      });
      const d = await safeReadJson(res);
      if (!res.ok) {
        setErr(String(d.error || "Failed to add section & teacher."));
        return;
      }
      setMsg(
        t(
          `Added section "${secName}" and notified the assigned teacher!`,
          `"${secName}" अनुभाग जोड़ा गया और शिक्षक को सूचना भेज दी गई!`
        )
      );
      setShowAddSection(false);
      setAddSecName("");
      setAddSecTeacherId("");
      await loadAll();
    } finally {
      setAddingSec(false);
    }
  };

  const handleReassignTeacher = async (sec: CombinedSection, nextTeacherId: string) => {
    if (!activeTest) return;
    setReassigningSecId(sec.id);
    setErr(null);
    try {
      const res = await fetch(`/api/tests/${activeTest.id}/sections/${sec.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assignedTeacherId: nextTeacherId || null }),
      });
      const d = await safeReadJson(res);
      if (!res.ok) {
        setErr(String(d.error || "Failed to update assigned teacher."));
        return;
      }
      const chosenName =
        catalog.teachers.find((tc) => tc.id === nextTeacherId)?.user.fullName ||
        t("Unassigned", "अनियत");
      setMsg(
        t(
          `Section "${sec.name}" assigned to ${chosenName}.`,
          `"${sec.name}" अनुभाग ${chosenName} को सौंपा गया।`
        )
      );
      await loadAll();
    } finally {
      setReassigningSecId(null);
    }
  };

  const openBankModal = async (sec: CombinedSection, paper: CombinedTest) => {
    setModalSec({ sec, mode: "bank" });
    setPickedIds([]);
    setBankSearch("");
    const qs = new URLSearchParams();
    if (sec.subjectId) qs.set("subjectId", sec.subjectId);
    if (paper.medium !== "BILINGUAL") qs.set("medium", paper.medium);
    const res = await fetch(`/api/questions?${qs.toString()}`).then((r) => r.json());
    setBankQs(res.questions || []);
  };

  const openWriteModal = (sec: CombinedSection) => {
    setModalSec({ sec, mode: "write" });
    setQPrompt("");
    setQSol("");
    setQNum("");
    const subj = catalog.subjects.find((s) => s.id === sec.subjectId);
    setQChapterId(subj?.chapters[0]?.id || "");
    setQOpts([
      { label: "A", text: "", isCorrect: false },
      { label: "B", text: "", isCorrect: false },
      { label: "C", text: "", isCorrect: false },
      { label: "D", text: "", isCorrect: false },
    ]);
  };

  const handleCreatePaper = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setErr(null);
    setMsg(null);
    try {
      const res = await fetch("/api/tests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: newTitle,
          examTrack: newTrack,
          category: newCat,
          medium: newMedium,
          durationMinutes: Number(newDur),
          isAllIndia: newAllIndia,
          isCombined: true,
          batchIds: newBatchId ? [newBatchId] : [],
          scheduledStartAt: newStartAt ? new Date(newStartAt).toISOString() : undefined,
          scheduledEndAt: newEndAt ? new Date(newEndAt).toISOString() : undefined,
          sections: draftSections.filter((s) => s.name.trim().length >= 2),
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        setErr(d.error || "Failed to create combined paper.");
      } else {
        setMsg(
          t(
            `Combined paper "${d.test.title}" created! Assigned teachers have been notified to add questions to their sections.`,
            `संयुक्त प्रश्न-पत्र "${d.test.title}" तैयार हो गया! सभी शिक्षकों को उनके अनुभाग में प्रश्न जोड़ने की सूचना भेज दी गई है।`
          )
        );
        setNewTitle("");
        setShowCreate(false);
        setActiveId(d.test.id);
        await loadAll();
      }
    } finally {
      setCreating(false);
    }
  };

  const addSelectedFromBank = async () => {
    if (!modalSec || !activeTest || pickedIds.length === 0) return;
    setSavingQ(true);
    setErr(null);
    try {
      const res = await fetch(`/api/tests/${activeTest.id}/sections/${modalSec.sec.id}/questions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          questionIds: pickedIds,
          positiveMarks: modalSec.sec.positiveMarks,
          negativeMarks: modalSec.sec.negativeMarks,
        }),
      });
      const d = await res.json();
      if (!res.ok) setErr(d.error || "Unable to add questions");
      else {
        setMsg(t(`Added ${d.added} question(s) to ${modalSec.sec.name}.`, `${modalSec.sec.name} में ${d.added} प्रश्न जोड़े गए।`));
        setModalSec(null);
        await loadAll();
      }
    } finally {
      setSavingQ(false);
    }
  };

  const isQAnswered = (q: CombinedQuestion["question"]) => {
    const isNum = q.type === "INTEGER" || q.type === "NUMERICAL";
    if (isNum) {
      if (q.numericalAnswer === null || q.numericalAnswer === undefined) return false;
      if (!Number.isFinite(q.numericalAnswer)) return false;
      if (q.type === "INTEGER" && !Number.isInteger(q.numericalAnswer)) return false;
      return true;
    }
    return Boolean(q.options?.some((o) => o.isCorrect));
  };

  const saveQAnswer = async (
    q: CombinedQuestion["question"],
    payload: { correctOptions?: string[]; numericalAnswer?: number | null }
  ) => {
    setSavingAnsId(q.id);
    setErr(null);
    try {
      const res = await fetch(`/api/questions/${q.id}/answer`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const d = await safeReadJson(res);
      if (!res.ok) {
        setErr(String(d.error || "Unable to save answer."));
        return;
      }
      setMsg(t("Answer marked and saved!", "उत्तर चिह्नित व सहेजा गया!"));
      setInlineNumVals((prev) => {
        const copy = { ...prev };
        delete copy[q.id];
        return copy;
      });
      await loadAll();
    } finally {
      setSavingAnsId(null);
    }
  };

  const saveNewInlineQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalSec || !activeTest) return;
    const isNumeric = qType === "INTEGER" || qType === "NUMERICAL";
    if (isNumeric) {
      if (qNum.trim() === "" || !Number.isFinite(Number(qNum))) {
        setErr(t("Please write the numeric answer value before saving.", "सहेजने से पहले संख्यात्मक उत्तर मान लिखें।"));
        return;
      }
      if (qType === "INTEGER" && !Number.isInteger(Number(qNum))) {
        setErr(t("Integer-type questions require a whole number.", "पूर्णांक प्रश्न में केवल पूर्ण संख्या लिखें।"));
        return;
      }
    } else if (!qOpts.some((o) => o.isCorrect)) {
      setErr(t("Please mark the correct option before saving this question.", "सहेजने से पहले सही विकल्प चिह्नित करें।"));
      return;
    }

    setSavingQ(true);
    setErr(null);
    try {
      const res = await fetch(`/api/tests/${activeTest.id}/sections/${modalSec.sec.id}/questions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: qPrompt,
          subjectId: modalSec.sec.subjectId,
          chapterId: qChapterId || undefined,
          type: qType,
          difficulty: qDiff,
          numericalAnswer: isNumeric ? Number(qNum) : null,
          options: isNumeric ? [] : qOpts.filter((o) => o.text.trim()),
          solutionText: qSol || undefined,
          positiveMarks: modalSec.sec.positiveMarks,
          negativeMarks: modalSec.sec.negativeMarks,
        }),
      });
      const d = await res.json();
      if (!res.ok) setErr(d.error || "Unable to save question");
      else {
        setMsg(t(`New question added directly to ${modalSec.sec.name}.`, `${modalSec.sec.name} में नया प्रश्न जोड़ा गया।`));
        setModalSec(null);
        await loadAll();
      }
    } finally {
      setSavingQ(false);
    }
  };

  const removeQuestion = async (secId: string, questionId: string) => {
    if (!activeTest) return;
    const res = await fetch(`/api/tests/${activeTest.id}/sections/${secId}/questions?questionId=${questionId}`, {
      method: "DELETE",
    });
    if (res.ok) await loadAll();
  };

  const toggleSectionStatus = async (sec: CombinedSection) => {
    if (!activeTest) return;
    const next = sec.status === "READY" ? "OPEN" : "READY";
    setErr(null);
    const res = await fetch(`/api/tests/${activeTest.id}/sections/${sec.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: next }),
    });
    const d = await safeReadJson(res);
    if (!res.ok) {
      setErr(String(d.error || "Unable to update section status."));
      return;
    }
    setMsg(
      next === "READY"
        ? t(`"${sec.name}" marked Ready!`, `"${sec.name}" तैयार चिह्नित किया गया!`)
        : t(`"${sec.name}" reopened for editing.`, `"${sec.name}" फिर से संपादन के लिए खोला गया।`)
    );
    await loadAll();
  };

  const publishOrSubmit = async (approvalStatus: "PENDING_APPROVAL" | "PUBLISHED") => {
    if (!activeTest) return;
    setErr(null);
    const res = await fetch(`/api/tests/${activeTest.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ approvalStatus }),
    });
    const d = await safeReadJson(res);
    if (!res.ok) {
      setErr(String(d.error || "Unable to submit paper."));
      return;
    }
    setMsg(
      approvalStatus === "PUBLISHED"
        ? t(`Combined paper "${activeTest.title}" published to students!`, `"${activeTest.title}" विद्यार्थियों के लिए प्रकाशित हो गया!`)
        : t(`Submitted "${activeTest.title}" for admin approval.`, `"${activeTest.title}" एडमिन अनुमोदन के लिए भेजा गया।`)
    );
    await loadAll();
  };

  const totalQs = activeTest ? activeTest.sections.reduce((s, sec) => s + sec.questions.length, 0) : 0;
  const readyCount = activeTest ? activeTest.sections.filter((s) => s.status === "READY").length : 0;
  const unansweredTotal = activeTest
    ? activeTest.sections.reduce(
        (sum, sec) => sum + sec.questions.filter((tq) => !isQAnswered(tq.question)).length,
        0
      )
    : 0;

  return (
    <AppShell>
      <PageHeader
        title={t("Combined Multi-Teacher Test Papers", "संयुक्त प्रश्न-पत्र (बहु-शिक्षक)")}
        description={t(
          "Multiple teachers collaborate on one exam paper — each teacher adds and manages questions inside their own subject section.",
          "कई शिक्षक मिलकर एक ही परीक्षा प्रश्न-पत्र तैयार करें — प्रत्येक शिक्षक अपने विषय के अनुभाग में प्रश्न जोड़ सकता है।"
        )}
        actions={
          <Button onClick={() => setShowCreate(!showCreate)}>
            <Plus className="h-4 w-4" /> {t("New Combined Paper", "नया संयुक्त पेपर")}
          </Button>
        }
      />

      {msg && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" /> {msg}
        </div>
      )}
      {err && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700">{err}</div>
      )}

      {/* Create Combined Paper Form */}
      {showCreate && (
        <Card className="mb-6 p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-bold text-[var(--fg)]">
              {t("Create Collaborative Test Paper", "नया संयुक्त प्रश्न-पत्र बनाएँ")}
            </h2>
            <button onClick={() => setShowCreate(false)} className="cursor-pointer rounded-lg p-1 text-[var(--fg-muted)] hover:bg-[var(--surface-muted)]">
              <X className="h-4 w-4" />
            </button>
          </div>
          <form onSubmit={handleCreatePaper} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="md:col-span-2">
                <label className="mb-1 block text-xs font-semibold">{t("Paper Title", "प्रश्न-पत्र शीर्षक")}</label>
                <Input value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder={t("e.g. AITS Combined Mock Test #3 (PCM)", "उदा. कक्षा 12 संयुक्त बोर्ड मॉक टेस्ट #1")} required />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">{t("Medium", "माध्यम")}</label>
                <Select value={newMedium} onChange={(e) => setNewMedium(e.target.value as "ENGLISH" | "HINDI" | "BILINGUAL")}>
                  <option value="ENGLISH">English Medium</option>
                  <option value="HINDI">हिंदी माध्यम (Hindi)</option>
                  <option value="BILINGUAL">Bilingual (HI + EN)</option>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs font-semibold">{t("Exam Track", "परीक्षा")}</label>
                <Select
                  value={newTrack}
                  onChange={(e) => {
                    const nextTrack = e.target.value;
                    setNewTrack(nextTrack);
                    setDraftSections(defaultSectionsForTrack(catalog.subjects, catalog.teachers, nextTrack, 25));
                  }}
                >
                  {ALL_EXAM_TRACK_OPTIONS.filter((opt) => allowedTracks.includes(opt.value)).map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {lang === "HI" ? opt.labelHi : opt.label}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">{t("Category", "प्रकार")}</label>
                <Select value={newCat} onChange={(e) => setNewCat(e.target.value)}>
                  <option value="MOCK">Mock Test</option>
                  <option value="WEEKLY">Weekly</option>
                  <option value="MONTHLY">Monthly</option>
                  <option value="FULL_SYLLABUS">Full Syllabus</option>
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">{t("Duration (min)", "समय (मिनट)")}</label>
                <Input type="number" min={10} max={360} value={newDur} onChange={(e) => setNewDur(Number(e.target.value))} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">{t("Target Batch", "बैच")}</label>
                <Select value={newBatchId} onChange={(e) => setNewBatchId(e.target.value)}>
                  <option value="">All / Optional</option>
                  {catalog.batches.map((b) => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold">{t("Exam Start Time", "परीक्षा प्रारंभ समय")}</label>
                <Input type="datetime-local" value={newStartAt} onChange={(e) => setNewStartAt(e.target.value)} required />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">
                  {t("Exam End Time (Result publishes after this)", "परीक्षा समाप्ति समय (इसके बाद परिणाम जारी होगा)")}
                </label>
                <Input type="datetime-local" value={newEndAt} onChange={(e) => setNewEndAt(e.target.value)} required />
              </div>
            </div>
            <p className="-mt-2 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
              {t(
                "Results remain hidden during the exam, auto-publish after the Exam End Time, and each linked parent receives 1 email or SMS.",
                "परीक्षा के दौरान परिणाम छिपे रहेंगे, परीक्षा समाप्ति समय के बाद स्वतः जारी होंगे, और प्रत्येक अभिभावक को 1 ईमेल या SMS भेजा जाएगा।"
              )}
            </p>

            <label className="flex items-center gap-2 text-xs font-medium">
              <input type="checkbox" checked={newAllIndia} onChange={(e) => setNewAllIndia(e.target.checked)} />
              {t("Publish as All India Test Series paper (visible to matching medium students)", "अखिल भारतीय टेस्ट सीरीज़ के रूप में साझा करें")}
            </label>

            {/* Section Assignments */}
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/40 p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-[var(--fg-muted)]">
                    {t("Sections & Assigned Teachers", "अनुभाग एवं संबंधित शिक्षक")}
                  </p>
                  <p className="mt-0.5 text-[11px] font-medium text-[#1E3A8A] dark:text-blue-300">
                    {trackRuleLabel(newTrack, lang)}
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    const allowed = filterSubjectsForTrack(catalog.subjects, newTrack);
                    setDraftSections((prev) => [
                      ...prev,
                      {
                        name: allowed[0]?.name || `Section ${prev.length + 1}`,
                        subjectId: allowed[0]?.id || "",
                        assignedTeacherId: catalog.teachers[0]?.id || "",
                        targetQuestions: 5,
                        positiveMarks: 4,
                        negativeMarks: 1,
                      },
                    ]);
                  }}
                >
                  <Plus className="h-3.5 w-3.5" /> {t("Add Section", "अनुभाग जोड़ें")}
                </Button>
              </div>
              <div className="space-y-3">
                {draftSections.map((sec, idx) => {
                  const trackSubjects = filterSubjectsForTrack(catalog.subjects, newTrack);
                  return (
                  <div key={idx} className="grid grid-cols-1 gap-2 rounded-xl bg-[var(--surface)] p-3 md:grid-cols-12">
                    <div className="md:col-span-3">
                      <Input
                        value={sec.name}
                        onChange={(e) => setDraftSections((p) => p.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x)))}
                        placeholder={t("Section name", "अनुभाग का नाम")}
                        required
                      />
                    </div>
                    <div className="md:col-span-3">
                      <Select
                        value={sec.subjectId}
                        onChange={(e) => {
                          const sObj = trackSubjects.find((s) => s.id === e.target.value);
                          setDraftSections((p) => p.map((x, i) => (i === idx ? { ...x, subjectId: e.target.value, name: sObj ? sObj.name : x.name } : x)));
                        }}
                      >
                        {trackSubjects.map((s) => (
                          <option key={s.id} value={s.id}>{s.name}</option>
                        ))}
                      </Select>
                    </div>
                    <div className="md:col-span-3">
                      <Select
                        value={sec.assignedTeacherId}
                        onChange={(e) => setDraftSections((p) => p.map((x, i) => (i === idx ? { ...x, assignedTeacherId: e.target.value } : x)))}
                      >
                        <option value="">{t("Any Teacher", "कोई भी शिक्षक")}</option>
                        {catalog.teachers.map((tc) => (
                          <option key={tc.id} value={tc.id}>{tc.user.fullName}</option>
                        ))}
                      </Select>
                    </div>
                    <div className="flex items-center gap-2 md:col-span-3">
                      <Input
                        type="number"
                        min={1}
                        max={100}
                        value={sec.targetQuestions}
                        onChange={(e) => setDraftSections((p) => p.map((x, i) => (i === idx ? { ...x, targetQuestions: Number(e.target.value) } : x)))}
                        title="Target questions"
                      />
                      <Input
                        type="number"
                        step="0.5"
                        value={sec.positiveMarks}
                        onChange={(e) => setDraftSections((p) => p.map((x, i) => (i === idx ? { ...x, positiveMarks: Number(e.target.value) } : x)))}
                        title="+Marks"
                      />
                      {draftSections.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setDraftSections((p) => p.filter((_, i) => i !== idx))}
                          className="cursor-pointer rounded-lg p-2 text-red-500 hover:bg-red-50"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setShowCreate(false)}>
                {t("Cancel", "रद्द करें")}
              </Button>
              <Button type="submit" disabled={creating}>
                <Layers className="h-4 w-4" /> {creating ? t("Creating…", "बन रहा है…") : t("Create Paper & Notify Teachers", "पेपर बनाएँ और शिक्षकों को सूचित करें")}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {loading ? (
        <LoadingState label={t("Loading combined test papers…", "संयुक्त प्रश्न-पत्र लोड हो रहे हैं…")} />
      ) : tests.length === 0 ? (
        <EmptyState
          icon={<Users className="h-5 w-5" />}
          title={t("No combined test papers yet", "अभी कोई संयुक्त प्रश्न-पत्र नहीं है")}
          description={t(
            "Create separate JEE papers (Physics, Chemistry, Mathematics) or NEET papers (Physics, Chemistry, Biology) and assign each teacher to their section.",
            "JEE (भौतिकी, रसायन, गणित) या NEET (भौतिकी, रसायन, जीव विज्ञान) के अलग-अलग संयुक्त पेपर बनाएँ।"
          )}
          action={
            <Button onClick={() => setShowCreate(true)}>
              <Plus className="h-4 w-4" /> {t("Create First Combined Paper", "पहला संयुक्त पेपर बनाएँ")}
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Paper List with separate JEE / NEET / CBSE tabs */}
          <div className="space-y-3 lg:col-span-4">
            <div className="flex flex-wrap gap-1 rounded-xl bg-[var(--surface-muted)] p-1 text-xs font-semibold">
              {(["ALL", "JEE", "NEET", "CBSE"] as const).map((tf) => (
                <button
                  key={tf}
                  type="button"
                  onClick={() => setTrackFilter(tf)}
                  className={`flex-1 cursor-pointer rounded-lg px-2.5 py-1.5 transition-colors ${
                    trackFilter === tf
                      ? "bg-[var(--surface)] text-[var(--fg)] shadow-xs"
                      : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
                  }`}
                >
                  {tf === "ALL" ? t("All", "सभी") : tf}
                </button>
              ))}
            </div>
            {tests
              .filter((paper) => {
                if (trackFilter === "JEE") return isJeeTrack(paper.examTrack);
                if (trackFilter === "NEET") return isNeetTrack(paper.examTrack);
                if (trackFilter === "CBSE") return paper.examTrack.startsWith("CBSE");
                return true;
              })
              .map((paper) => {
              const pQs = paper.sections.reduce((s, x) => s + x.questions.length, 0);
              const pTarget = paper.sections.reduce((s, x) => s + x.targetQuestions, 0);
              const pReady = paper.sections.filter((s) => s.status === "READY").length;
              const selected = paper.id === activeId;
              const hasBadSec = paper.sections.some(
                (s) => !isSubjectAllowedForTrack(s.subject?.name || s.name, paper.examTrack)
              );
              return (
                <button
                  key={paper.id}
                  onClick={() => setActiveId(paper.id)}
                  className={`w-full cursor-pointer rounded-2xl border p-4 text-left transition-all ${
                    selected
                      ? "border-[#1E3A8A] bg-blue-50/50 shadow-xs dark:border-blue-500 dark:bg-blue-950/30"
                      : "border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-muted)]/50"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge variant={paper.medium === "HINDI" ? "amber" : paper.medium === "BILINGUAL" ? "teal" : "cobalt"}>
                      {localizeMediumBadge(paper.medium, lang)}
                    </Badge>
                    <Badge variant={paper.approvalStatus === "PUBLISHED" ? "emerald" : paper.approvalStatus === "PENDING_APPROVAL" ? "amber" : "neutral"}>
                      {localizeStatus(paper.approvalStatus, lang)}
                    </Badge>
                    {hasBadSec && (
                      <Badge variant="crimson">
                        {isJeeTrack(paper.examTrack) ? t("Remove Biology", "जीव विज्ञान हटाएँ") : t("Remove Maths", "गणित हटाएँ")}
                      </Badge>
                    )}
                  </div>
                  <h3 className="mt-2 text-sm font-bold text-[var(--fg)]">{paper.title}</h3>
                  <p className="mt-1 text-xs text-[var(--fg-muted)]">
                    {localizeTrack(paper.examTrack, lang)} · {pQs}/{pTarget} Qs · {paper.totalMarks} {t("marks", "अंक")} · {pReady}/{paper.sections.length} {t("Ready", "तैयार")}
                  </p>
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {paper.sections.map((s) => (
                      <span
                        key={s.id}
                        className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                          s.status === "READY"
                            ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                            : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                        }`}
                      >
                        {s.name}: {s.questions.length}/{s.targetQuestions}
                      </span>
                    ))}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Active Combined Paper Workspace */}
          <div className="space-y-4 lg:col-span-8">
            {activeTest && (
              <>
                <Card className="p-5">
                  <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="cobalt">{activeTest.code}</Badge>
                        <Badge variant={activeTest.medium === "HINDI" ? "amber" : "teal"}>
                          {localizeMediumBadge(activeTest.medium, lang)}
                        </Badge>
                        <Badge variant={activeTest.approvalStatus === "PUBLISHED" ? "emerald" : "neutral"}>
                          {localizeStatus(activeTest.approvalStatus, lang)}
                        </Badge>
                      </div>
                      <h2 className="mt-2 text-lg font-bold text-[var(--fg)]">{activeTest.title}</h2>
                      <p className="mt-1 text-xs text-[var(--fg-muted)]">
                        {localizeTrack(activeTest.examTrack, lang)} · {activeTest.durationMinutes} min · {totalQs} {t("questions added", "प्रश्न जोड़े गए")} · {activeTest.totalMarks} {t("total marks", "कुल अंक")} · {readyCount}/{activeTest.sections.length} {t("sections ready", "अनुभाग तैयार")}
                      </p>
                    </div>
                      <div className="flex flex-wrap gap-2">
                        {isCollaboratorOnTest(activeTest) && (
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => {
                              const allowed = filterSubjectsForTrack(catalog.subjects, activeTest.examTrack);
                              if (!addSecSubjectId && allowed[0]) {
                                setAddSecSubjectId(allowed[0].id);
                                setAddSecName(allowed[0].name);
                              }
                              setShowAddSection((v) => !v);
                            }}
                          >
                            <Users className="h-4 w-4" /> {t("+ Add Teacher / Section", "+ शिक्षक / अनुभाग जोड़ें")}
                          </Button>
                        )}
                        {totalQs > 0 && (
                          <Link href={`/teacher/tests/${activeTest.id}/preview`}>
                            <Button type="button" variant="outline">
                              <Eye className="h-4 w-4" /> {t("Preview CBT", "CBT पूर्वावलोकन")}
                            </Button>
                          </Link>
                        )}
                        {activeTest.approvalStatus !== "PUBLISHED" && totalQs > 0 && isCollaboratorOnTest(activeTest) && (
                          isAdmin ? (
                            <Button onClick={() => setReviewSubmitStatus("PUBLISHED")}>
                              <Send className="h-4 w-4" /> {t("Review & Publish Paper", "समीक्षा व प्रकाशित करें")}
                            </Button>
                          ) : (
                            <Button onClick={() => setReviewSubmitStatus("PENDING_APPROVAL")}>
                              <Send className="h-4 w-4" /> {t("Review & Submit", "समीक्षा व जमा करें")}
                            </Button>
                          )
                        )}
                      </div>
                    </div>
                    {isCollaboratorOnTest(activeTest) && activeTest.approvalStatus !== "PUBLISHED" && (
                      <p className="mt-2 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                        {t(
                          "Any collaborating teacher assigned to this paper (or the creator) can add other subject teachers and submit this test.",
                          "इस पेपर से जुड़े कोई भी शिक्षक (या निर्माता) अन्य विषय शिक्षक जोड़ सकते हैं और इस टेस्ट को जमा कर सकते हैं।"
                        )}
                      </p>
                    )}
                    {showAddSection && isCollaboratorOnTest(activeTest) && (
                      <form
                        onSubmit={handleAddSectionToActive}
                        className="mt-4 space-y-3 rounded-xl border border-blue-200 bg-blue-50/40 p-4 dark:border-blue-900 dark:bg-blue-950/20"
                      >
                        <div className="flex items-center justify-between">
                          <p className="text-xs font-bold uppercase tracking-wider text-[#1E3A8A] dark:text-blue-300">
                            {t("Invite Another Subject Teacher (Add Section)", "अन्य विषय शिक्षक को जोड़ें (नया अनुभाग)")}
                          </p>
                          <button
                            type="button"
                            onClick={() => setShowAddSection(false)}
                            className="cursor-pointer rounded p-1 text-[var(--fg-muted)] hover:bg-[var(--surface-muted)]"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                          <div>
                            <label className="mb-1 block text-[10px] font-semibold uppercase text-[var(--fg-muted)]">
                              {t("Subject", "विषय")}
                            </label>
                            <Select
                              value={addSecSubjectId}
                              onChange={(e) => {
                                const allowed = filterSubjectsForTrack(catalog.subjects, activeTest.examTrack);
                                const picked = allowed.find((s) => s.id === e.target.value);
                                setAddSecSubjectId(e.target.value);
                                if (picked) setAddSecName(picked.name);
                              }}
                            >
                              {filterSubjectsForTrack(catalog.subjects, activeTest.examTrack).map((s) => (
                                <option key={s.id} value={s.id}>{s.name}</option>
                              ))}
                            </Select>
                          </div>
                          <div>
                            <label className="mb-1 block text-[10px] font-semibold uppercase text-[var(--fg-muted)]">
                              {t("Section Name", "अनुभाग का नाम")}
                            </label>
                            <Input
                              value={addSecName}
                              onChange={(e) => setAddSecName(e.target.value)}
                              placeholder={t("e.g. Chemistry", "उदा. रसायन विज्ञान")}
                              required
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-[10px] font-semibold uppercase text-[var(--fg-muted)]">
                              {t("Assign Teacher", "शिक्षक चुनें")}
                            </label>
                            <Select value={addSecTeacherId} onChange={(e) => setAddSecTeacherId(e.target.value)}>
                              <option value="">{t("Any Assigned Teacher", "कोई भी शिक्षक")}</option>
                              {catalog.teachers.map((tc) => (
                                <option key={tc.id} value={tc.id}>{tc.user.fullName}</option>
                              ))}
                            </Select>
                          </div>
                          <div className="flex items-end gap-2">
                            <div className="w-20">
                              <label className="mb-1 block text-[10px] font-semibold uppercase text-[var(--fg-muted)]">
                                {t("Target", "लक्ष्य")}
                              </label>
                              <Input
                                type="number"
                                min={1}
                                max={100}
                                value={addSecTarget}
                                onChange={(e) => setAddSecTarget(Number(e.target.value))}
                              />
                            </div>
                            <Button type="submit" size="sm" loading={addingSec} className="h-10 flex-1">
                              <Plus className="h-3.5 w-3.5" /> {t("Add & Notify", "जोड़ें")}
                            </Button>
                          </div>
                        </div>
                      </form>
                    )}
                    {totalQs > 0 && unansweredTotal > 0 && (
                      <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs font-semibold text-amber-900 dark:border-amber-900 dark:bg-amber-950/25 dark:text-amber-200">
                        {t(
                          `${unansweredTotal} question(s) do not have an answer key yet (optional — you can submit now and mark answers later).`,
                          `${unansweredTotal} प्रश्नों की उत्तर-कुंजी अभी खाली है (वैकल्पिक — आप अभी जमा कर सकते हैं और बाद में उत्तर जोड़ सकते हैं)।`
                        )}
                      </div>
                    )}
                </Card>

                {/* Sections */}
                {activeTest.sections.map((sec) => {
                  const editable = canEditSection(sec, activeTest);
                  const isMine = !!currentTeacherId && sec.assignedTeacherId === currentTeacherId;
                  const pct = Math.min(100, Math.round((sec.questions.length / Math.max(1, sec.targetQuestions)) * 100));
                  return (
                    <Card key={sec.id} className="p-5">
                      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-base font-bold text-[var(--fg)]">{sec.name}</h3>
                            {isMine && <Badge variant="emerald">{t("Your Section", "आपका अनुभाग")}</Badge>}
                            <Badge variant={sec.status === "READY" ? "emerald" : "amber"}>
                              {sec.status === "READY" ? t("READY", "तैयार") : t("OPEN", "खुला")}
                            </Badge>
                            <span className="font-mono text-[11px] text-[var(--fg-muted)]">
                              +{sec.positiveMarks} / -{sec.negativeMarks}
                            </span>
                          </div>
                          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-[var(--fg-muted)]">
                            <span>{t("Assigned to", "शिक्षक")}:</span>
                            {isCollaboratorOnTest(activeTest) ? (
                              <select
                                value={sec.assignedTeacherId || ""}
                                disabled={reassigningSecId === sec.id}
                                onChange={(e) => handleReassignTeacher(sec, e.target.value)}
                                className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-xs font-semibold text-[var(--fg)] disabled:opacity-60"
                              >
                                <option value="">{t("Unassigned (Any Teacher)", "अनियत")}</option>
                                {catalog.teachers.map((tc) => (
                                  <option key={tc.id} value={tc.id}>{tc.user.fullName}</option>
                                ))}
                              </select>
                            ) : (
                              <strong>{sec.assignedTeacher?.user.fullName || t("Unassigned", "अनियत")}</strong>
                            )}
                            <span>· {sec.questions.length}/{sec.targetQuestions} {t("questions", "प्रश्न")}</span>
                          </div>
                          <div className="mt-2 h-1.5 w-48 overflow-hidden rounded-full bg-[var(--surface-muted)]">
                            <div className="h-full bg-emerald-500 transition-all" style={{ width: `${pct}%` }} />
                          </div>
                        </div>

                        {editable && (
                          <div className="flex flex-wrap gap-2">
                            {sec.status !== "READY" && (
                              <>
                                <Button size="sm" variant="outline" onClick={() => setModalSec({ sec, mode: "photo" })}>
                                  <ImagePlus className="h-3.5 w-3.5 text-blue-600" /> {t("Photo / PDF / File", "फ़ोटो / PDF / फ़ाइल")}
                                </Button>
                                <Button size="sm" variant="outline" onClick={() => openBankModal(sec, activeTest)}>
                                  <BookOpen className="h-3.5 w-3.5" /> {t("Add from Bank", "बैंक से जोड़ें")}
                                </Button>
                                <Button size="sm" onClick={() => openWriteModal(sec)}>
                                  <PenLine className="h-3.5 w-3.5" /> {t("Write Question", "नया प्रश्न लिखें")}
                                </Button>
                                {sec.questions.length > 1 && (
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={async () => {
                                      const res = await fetch(`/api/tests/${activeTest.id}/sections/${sec.id}`, {
                                        method: "PATCH",
                                        headers: { "Content-Type": "application/json" },
                                        body: JSON.stringify({ action: "AUTO_ARRANGE" }),
                                      });
                                      if (res.ok) {
                                        setMsg(t(`Auto-arranged "${sec.name}" by question type & difficulty.`, `"${sec.name}" स्वतः व्यवस्थित किया गया।`));
                                        await loadAll();
                                      }
                                    }}
                                  >
                                    <Wand2 className="h-3.5 w-3.5" /> {t("Auto-Arrange", "स्वतः व्यवस्थित")}
                                  </Button>
                                )}
                              </>
                            )}
                            <Button size="sm" variant={sec.status === "READY" ? "outline" : "ghost"} onClick={() => toggleSectionStatus(sec)}>
                              {sec.status === "READY" ? (
                                <><Unlock className="h-3.5 w-3.5" /> {t("Reopen", "फिर खोलें")}</>
                              ) : (
                                <><Lock className="h-3.5 w-3.5" /> {t("Mark Ready", "तैयार करें")}</>
                              )}
                            </Button>
                          </div>
                        )}
                      </div>

                      {/* Questions inside this section */}
                      <div className="mt-4 space-y-2">
                        {sec.questions.length === 0 ? (
                          <p className="rounded-xl border border-dashed border-[var(--border)] p-4 text-center text-xs text-[var(--fg-muted)]">
                            {editable
                              ? t("No questions yet. Upload a screenshot/photo, pick from Question Bank, or write a new question.", "अभी कोई प्रश्न नहीं है। फ़ोटो/स्क्रीनशॉट अपलोड करें, बैंक से जोड़ें या नया लिखें।")
                              : t("Waiting for assigned teacher to add questions to this section.", "संबंधित शिक्षक द्वारा प्रश्न जोड़ने की प्रतीक्षा है।")}
                          </p>
                        ) : (
                          sec.questions.map((tq, qIdx) => {
                            const q = tq.question;
                            const isNum = q.type === "INTEGER" || q.type === "NUMERICAL";
                            const answered = isQAnswered(q);
                            const canMark = editable && (sec.status !== "READY" || isAdmin);
                            const correctOpts = (q.options || []).filter((o) => o.isCorrect).map((o) => o.label);
                            const draftNum =
                              inlineNumVals[q.id] !== undefined
                                ? inlineNumVals[q.id]
                                : q.numericalAnswer !== null && q.numericalAnswer !== undefined
                                ? String(q.numericalAnswer)
                                : "";
                            return (
                              <div
                                key={tq.id}
                                className={`flex items-start justify-between gap-3 rounded-xl border p-3 transition-colors ${
                                  answered
                                    ? "border-[var(--border)] bg-[var(--surface)]"
                                    : "border-amber-300 bg-amber-50/20 dark:border-amber-800/80 dark:bg-amber-950/10"
                                }`}
                              >
                                <div className="min-w-0 flex-1 space-y-2">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="font-mono text-xs font-bold text-[#1E3A8A] dark:text-blue-400">
                                      Q{qIdx + 1}.
                                    </span>
                                    <Badge variant="neutral">{localizeQuestionType(q.type, lang)}</Badge>
                                    <Badge variant="neutral">{localizeDifficulty(q.difficulty, lang)}</Badge>
                                    <Badge variant={answered ? "emerald" : "crimson"}>
                                      {answered
                                        ? isNum
                                          ? `${t("Ans", "उत्तर")}: ${q.numericalAnswer}`
                                          : `${t("Ans", "उत्तर")}: ${correctOpts.join(", ")}`
                                        : t("Answer Optional", "उत्तर वैकल्पिक")}
                                    </Badge>
                                    {q.imageUrl && <Badge variant="cobalt">{t("Photo", "फ़ोटो")}</Badge>}
                                    <span className="text-[10px] text-[var(--fg-muted)]">{q.chapter.name}</span>
                                  </div>
                                  <p className="text-xs text-[var(--fg)]"><MathText text={q.prompt} /></p>
                                  {q.imageUrl && (
                                    <div className="max-w-sm">
                                      <QuestionAttachment url={q.imageUrl} alt={`Q${qIdx + 1}`} compact />
                                    </div>
                                  )}

                                  {/* Inline Answer Marking — Value box for Integer/Numerical (NO options), clickable options for MCQ */}
                                  {isNum ? (
                                    <div className="flex flex-wrap items-center gap-2 pt-1">
                                      <span className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                                        {q.type === "INTEGER"
                                          ? t("Integer Value:", "पूर्णांक मान:")
                                          : t("Numerical Value:", "संख्यात्मक मान:")}
                                      </span>
                                      {canMark ? (
                                        <>
                                          <Input
                                            type="number"
                                            step={q.type === "INTEGER" ? "1" : "any"}
                                            value={draftNum}
                                            onChange={(e) =>
                                              setInlineNumVals((p) => ({ ...p, [q.id]: e.target.value }))
                                            }
                                            placeholder={q.type === "INTEGER" ? t("e.g. 5", "उदा. 5") : t("e.g. 12.5", "उदा. 12.5")}
                                            className="h-7 w-28 font-mono text-xs font-bold"
                                          />
                                          <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            disabled={savingAnsId === q.id || draftNum.trim() === ""}
                                            onClick={() =>
                                              saveQAnswer(q, { numericalAnswer: Number(draftNum) })
                                            }
                                            className="h-7 px-2.5 text-[11px]"
                                          >
                                            {savingAnsId === q.id ? t("Saving…", "सहेज रहे…") : t("Save Answer", "उत्तर सहेजें")}
                                          </Button>
                                        </>
                                      ) : (
                                        <span className="font-mono text-xs font-bold text-[var(--fg)]">
                                          {q.numericalAnswer ?? t("Not marked", "अचिह्नित")}
                                        </span>
                                      )}
                                    </div>
                                  ) : (q.options || []).length > 0 ? (
                                    <div className="grid grid-cols-1 gap-1.5 pt-1 sm:grid-cols-2">
                                      {(q.options || []).map((o) => {
                                        const isMulti = q.type === "MULTIPLE_CHOICE";
                                        const nextLabels = isMulti
                                          ? o.isCorrect
                                            ? correctOpts.filter((l) => l !== o.label)
                                            : [...correctOpts, o.label]
                                          : [o.label];
                                        return (
                                          <button
                                            key={o.id}
                                            type="button"
                                            disabled={!canMark || savingAnsId === q.id}
                                            onClick={() => {
                                              if (!canMark) return;
                                              if (nextLabels.length === 0) return;
                                              saveQAnswer(q, { correctOptions: nextLabels });
                                            }}
                                            className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left text-[11px] transition-colors ${
                                              o.isCorrect
                                                ? "border-emerald-500 bg-emerald-50 font-semibold text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200"
                                                : canMark
                                                ? "cursor-pointer border-[var(--border)] bg-[var(--surface-muted)]/30 hover:border-[#1E3A8A]"
                                                : "border-[var(--border)] bg-[var(--surface-muted)]/20 opacity-85"
                                            }`}
                                          >
                                            <span
                                              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded font-mono text-[10px] font-bold ${
                                                o.isCorrect
                                                  ? "bg-emerald-600 text-white"
                                                  : "bg-[var(--surface)] text-[var(--fg-muted)]"
                                              }`}
                                            >
                                              {o.label}
                                            </span>
                                            <span className="min-w-0 flex-1 truncate">
                                              <MathText text={o.text} />
                                            </span>
                                            {o.isCorrect && <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  ) : null}
                                </div>
                                {editable && sec.status !== "READY" && (
                                  <button
                                    onClick={() => removeQuestion(sec.id, q.id)}
                                    className="cursor-pointer rounded-lg p-1.5 text-red-500 hover:bg-red-50"
                                    title="Remove question"
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </button>
                                )}
                              </div>
                            );
                          })
                        )}
                      </div>
                    </Card>
                  );
                })}
              </>
            )}
          </div>
        </div>
      )}

      {/* Modal: Pick from Question Bank OR Write New Question */}
      {modalSec && activeTest && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-[var(--fg)]">
                  {modalSec.mode === "photo"
                    ? t(`Upload Photo, PDF, Word or File — ${modalSec.sec.name}`, `फ़ोटो / PDF / Word / फ़ाइल से प्रश्न जोड़ें — ${modalSec.sec.name}`)
                    : modalSec.mode === "bank"
                    ? t(`Add Questions to ${modalSec.sec.name}`, `${modalSec.sec.name} में प्रश्न जोड़ें`)
                    : t(`Write New Question — ${modalSec.sec.name}`, `नया प्रश्न लिखें — ${modalSec.sec.name}`)}
                </h3>
                <p className="text-xs text-[var(--fg-muted)]">
                  {activeTest.title} · {localizeMediumBadge(activeTest.medium, lang)}
                </p>
              </div>
              <button onClick={() => setModalSec(null)} className="cursor-pointer rounded-lg p-1 text-[var(--fg-muted)] hover:bg-[var(--surface-muted)]">
                <X className="h-5 w-5" />
              </button>
            </div>

            {modalSec.mode === "photo" ? (
              <ScreenshotQuestionUploader
                subjects={filterSubjectsForTrack(catalog.subjects, activeTest.examTrack)}
                defaultSubjectId={modalSec.sec.subjectId || undefined}
                defaultMedium={activeTest.medium}
                examTrack={activeTest.examTrack}
                onCancel={() => setModalSec(null)}
                onSave={async (items: ScreenshotDraftItem[], onProgress) => {
                  const CHUNK = 5;
                  let totalAdded = 0;
                  const errs: string[] = [];
                  for (let start = 0; start < items.length; start += CHUNK) {
                    const chunk = items.slice(start, start + CHUNK);
                    onProgress?.(start, items.length);
                    const res = await fetch(
                      `/api/tests/${activeTest.id}/sections/${modalSec.sec.id}/questions`,
                      {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ questions: chunk }),
                      }
                    );
                    const d = await safeReadJson(res);
                    if (!res.ok) {
                      throw new Error(
                        String(
                          d.error ||
                            `Failed while saving questions ${start + 1}–${start + chunk.length} (${totalAdded} saved so far).`
                        )
                      );
                    }
                    totalAdded += Number(d.added || 0);
                    if (Array.isArray(d.errors) && d.errors.length > 0) {
                      errs.push(...d.errors.map(String));
                    }
                    onProgress?.(Math.min(start + CHUNK, items.length), items.length);
                  }
                  if (totalAdded === 0) {
                    throw new Error(errs[0] || "Could not save any questions into this section.");
                  }
                  setMsg(
                    t(
                      `Saved & auto-arranged ${totalAdded} question(s) into "${modalSec.sec.name}".${errs.length ? ` (${errs.length} skipped)` : ""}`,
                      `"${modalSec.sec.name}" में ${totalAdded} प्रश्न स्वतः व्यवस्थित कर जोड़े गए।${errs.length ? ` (${errs.length} छोड़े गए)` : ""}`
                    )
                  );
                  setModalSec(null);
                  await loadAll();
                }}
              />
            ) : modalSec.mode === "bank" ? (
              <div className="space-y-4">
                <Input
                  value={bankSearch}
                  onChange={(e) => setBankSearch(e.target.value)}
                  placeholder={t("Search questions…", "प्रश्न खोजें…")}
                />
                <div className="max-h-80 space-y-2 overflow-y-auto rounded-xl border border-[var(--border)] p-3">
                  {bankQs
                    .filter((q) => !bankSearch.trim() || q.prompt.toLowerCase().includes(bankSearch.toLowerCase()))
                    .map((q) => {
                      const already = modalSec.sec.questions.some((x) => x.question.id === q.id);
                      const checked = pickedIds.includes(q.id);
                      return (
                        <label
                          key={q.id}
                          className={`flex cursor-pointer items-start gap-2.5 rounded-lg p-2.5 text-xs hover:bg-[var(--surface-muted)] ${already ? "opacity-50" : ""}`}
                        >
                          <input
                            type="checkbox"
                            disabled={already}
                            checked={checked || already}
                            onChange={(e) =>
                              setPickedIds((p) => (e.target.checked ? [...p, q.id] : p.filter((x) => x !== q.id)))
                            }
                            className="mt-0.5"
                          />
                          <div>
                            <div className="flex flex-wrap gap-1.5">
                              <Badge variant="neutral">{q.subject.name}</Badge>
                              <Badge variant="neutral">{localizeDifficulty(q.difficulty, lang)}</Badge>
                              {already && <Badge variant="emerald">{t("Already added", "जोड़ा गया")}</Badge>}
                            </div>
                            <p className="mt-1 text-[var(--fg)]"><MathText text={q.prompt} /></p>
                          </div>
                        </label>
                      );
                    })}
                  {bankQs.length === 0 && (
                    <p className="p-4 text-center text-xs text-[var(--fg-muted)]">
                      {t("No matching questions in bank yet. Use 'Write Question' to create one!", "बैंक में अभी कोई मेल खाने वाला प्रश्न नहीं है। नया प्रश्न लिखें!")}
                    </p>
                  )}
                </div>
                <div className="flex justify-end gap-2">
                  <Button variant="outline" onClick={() => setModalSec(null)}>{t("Cancel", "रद्द करें")}</Button>
                  <Button disabled={savingQ || pickedIds.length === 0} onClick={addSelectedFromBank}>
                    {savingQ ? t("Adding…", "जोड़ रहे हैं…") : t(`Add ${pickedIds.length} Selected`, `${pickedIds.length} प्रश्न जोड़ें`)}
                  </Button>
                </div>
              </div>
            ) : (
              <form onSubmit={saveNewInlineQuestion} className="space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold">{t("Chapter", "अध्याय")}</label>
                    <Select value={qChapterId} onChange={(e) => setQChapterId(e.target.value)}>
                      {(catalog.subjects.find((s) => s.id === modalSec.sec.subjectId)?.chapters || []).map((c) => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </Select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold">{t("Type", "प्रकार")}</label>
                    <Select value={qType} onChange={(e) => setQType(e.target.value)}>
                      <option value="SINGLE_CHOICE">Single Choice MCQ</option>
                      <option value="MULTIPLE_CHOICE">Multiple Choice MCQ</option>
                      <option value="INTEGER">Integer</option>
                      <option value="NUMERICAL">Numerical</option>
                    </Select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold">{t("Difficulty", "कठिनाई")}</label>
                    <Select value={qDiff} onChange={(e) => setQDiff(e.target.value)}>
                      <option value="EASY">Easy</option>
                      <option value="MEDIUM">Medium</option>
                      <option value="HARD">Hard</option>
                    </Select>
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">{t("Question Text", "प्रश्न लिखें")}</label>
                  <Textarea
                    rows={3}
                    value={qPrompt}
                    onChange={(e) => setQPrompt(e.target.value)}
                    placeholder={activeTest.medium === "HINDI" ? "यहाँ हिंदी में प्रश्न लिखें…" : "Write the question prompt…"}
                    required
                  />
                </div>
                {qType === "INTEGER" || qType === "NUMERICAL" ? (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-3 dark:border-amber-900/60 dark:bg-amber-950/20">
                    <label className="mb-1 block text-xs font-semibold text-amber-900 dark:text-amber-300">
                      {qType === "INTEGER"
                        ? t("Write Integer Answer Value (No Options) *", "पूर्णांक उत्तर मान लिखें (कोई विकल्प नहीं) *")
                        : t("Write Numerical Answer Value (No Options) *", "संख्यात्मक उत्तर मान लिखें (कोई विकल्प नहीं) *")}
                    </label>
                    <Input
                      type="number"
                      step={qType === "INTEGER" ? "1" : "any"}
                      placeholder={qType === "INTEGER" ? t("e.g. 5", "उदा. 5") : t("e.g. 12.5", "उदा. 12.5")}
                      value={qNum}
                      onChange={(e) => setQNum(e.target.value)}
                      className="max-w-xs bg-[var(--surface)] font-mono font-bold"
                      required
                    />
                  </div>
                ) : (
                  <div className="space-y-2">
                    <label className="block text-xs font-semibold">{t("Options (tick correct)", "विकल्प (सही उत्तर चुनें)")}</label>
                    {qOpts.map((o, idx) => (
                      <div key={o.label} className="flex items-center gap-2">
                        <input
                          type={qType === "MULTIPLE_CHOICE" ? "checkbox" : "radio"}
                          name="correctOpt"
                          checked={o.isCorrect}
                          onChange={() =>
                            setQOpts((prev) =>
                              prev.map((x, i) =>
                                qType === "MULTIPLE_CHOICE"
                                  ? i === idx ? { ...x, isCorrect: !x.isCorrect } : x
                                  : { ...x, isCorrect: i === idx }
                              )
                            )
                          }
                        />
                        <span className="w-5 text-xs font-bold">{o.label}.</span>
                        <Input
                          value={o.text}
                          onChange={(e) => setQOpts((p) => p.map((x, i) => (i === idx ? { ...x, text: e.target.value } : x)))}
                          placeholder={`Option ${o.label}`}
                          required
                        />
                      </div>
                    ))}
                  </div>
                )}
                <div>
                  <label className="mb-1 block text-xs font-semibold">{t("Detailed Solution (optional)", "विस्तृत हल (वैकल्पिक)")}</label>
                  <Textarea rows={2} value={qSol} onChange={(e) => setQSol(e.target.value)} />
                </div>
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="outline" onClick={() => setModalSec(null)}>{t("Cancel", "रद्द करें")}</Button>
                  <Button type="submit" disabled={savingQ}>
                    {savingQ ? t("Saving…", "सहेजा जा रहा है…") : t("Save & Add to Section", "सहेजें और अनुभाग में जोड़ें")}
                  </Button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {activeTest && (
        <PreSubmitReviewModal
          open={reviewSubmitStatus !== null}
          onClose={() => setReviewSubmitStatus(null)}
          title={activeTest.title}
          subtitle={`${activeTest.code} · ${localizeTrack(activeTest.examTrack, lang)} · ${activeTest.medium}`}
          metaChips={[
            `${activeTest.sections.length} ${t("Sections", "अनुभाग")}`,
            `${readyCount}/${activeTest.sections.length} ${t("Ready", "तैयार")}`,
          ]}
          durationMinutes={activeTest.durationMinutes}
          totalMarks={activeTest.totalMarks}
          questions={activeTest.sections.flatMap((sec) =>
            sec.questions.map((tq) => ({
              key: `${sec.id}:${tq.question.id}`,
              section: sec.name,
              subjectName: tq.question.subject.name,
              type: tq.question.type,
              difficulty: tq.question.difficulty,
              prompt: tq.question.prompt,
              imageUrl: tq.question.imageUrl,
              positiveMarks: tq.positiveMarks,
              negativeMarks: tq.negativeMarks,
              numericalAnswer: tq.question.numericalAnswer,
              options: tq.question.options?.map((o) => ({
                label: o.label,
                text: o.text,
                isCorrect: o.isCorrect,
              })),
            }))
          )}
          confirmLabel={
            reviewSubmitStatus === "PUBLISHED"
              ? t("Confirm & Publish Paper", "पुष्टि करें व प्रकाशित करें")
              : t("Confirm & Submit for Approval", "पुष्टि करें व अनुमोदन हेतु भेजें")
          }
          onConfirm={async () => {
            const target = reviewSubmitStatus;
            setReviewSubmitStatus(null);
            if (target) await publishOrSubmit(target);
          }}
          isHindi={activeTest.medium === "HINDI" || lang === "HI"}
        />
      )}
    </AppShell>
  );
}

export default function CombinedTestsPage() {
  return (
    <Suspense fallback={<LoadingState label="Loading combined papers…" />}>
      <CombinedTestsInner />
    </Suspense>
  );
}
