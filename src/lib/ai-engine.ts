import { Difficulty, ExamTrack, Prisma, QuestionType } from "@prisma/client";
import { prisma } from "./prisma";

interface ChapterPerf {
  chapter: string;
  subject: string;
  obtained: number;
  max: number;
  correct: number;
  incorrect: number;
  unattempted: number;
  accuracy: number;
}

export async function generateStudentAIRecommendations(studentId: string) {
  const studentRec = await prisma.student.findUnique({
    where: { id: studentId },
    select: { medium: true },
  });
  const isHindi = String(studentRec?.medium || "ENGLISH").toUpperCase() === "HINDI";

  const results = await prisma.testResult.findMany({
    where: { studentId },
    orderBy: { evaluatedAt: "asc" },
    include: { test: { select: { title: true, examTrack: true } } },
  });

  const practice = await prisma.practiceAttempt.findMany({
    where: { studentId },
    include: {
      question: {
        include: {
          subject: { select: { name: true } },
          chapter: { select: { name: true } },
        },
      },
    },
  });

  const homework = await prisma.homeworkSubmission.findMany({
    where: { studentId },
    include: { homework: { select: { title: true, maxMarks: true, subject: { select: { name: true } } } } },
  });

  const chapterAgg = new Map<string, ChapterPerf>();

  for (const r of results) {
    const cb = (r.chapterBreakdown as Record<string, { subject: string; obtained: number; max: number; correct: number; incorrect: number; unattempted: number }>) || {};
    for (const [chName, stats] of Object.entries(cb)) {
      const existing = chapterAgg.get(chName) ?? {
        chapter: chName,
        subject: stats.subject,
        obtained: 0,
        max: 0,
        correct: 0,
        incorrect: 0,
        unattempted: 0,
        accuracy: 0,
      };
      existing.obtained += stats.obtained;
      existing.max += stats.max;
      existing.correct += stats.correct;
      existing.incorrect += stats.incorrect;
      existing.unattempted += stats.unattempted;
      const att = existing.correct + existing.incorrect;
      existing.accuracy = att > 0 ? Math.round((existing.correct / att) * 100) : 0;
      chapterAgg.set(chName, existing);
    }
  }

  for (const p of practice) {
    const chName = p.question.chapter.name;
    const existing = chapterAgg.get(chName) ?? {
      chapter: chName,
      subject: p.question.subject.name,
      obtained: 0,
      max: 0,
      correct: 0,
      incorrect: 0,
      unattempted: 0,
      accuracy: 0,
    };
    if (p.isCorrect) existing.correct++;
    else existing.incorrect++;
    const att = existing.correct + existing.incorrect;
    existing.accuracy = att > 0 ? Math.round((existing.correct / att) * 100) : 0;
    chapterAgg.set(chName, existing);
  }

  const allChapters = [...chapterAgg.values()];
  const weakChapters = allChapters
    .filter((c) => c.correct + c.incorrect > 0 && c.accuracy < 60)
    .sort((a, b) => a.accuracy - b.accuracy)
    .slice(0, 3);
  const strongChapters = allChapters
    .filter((c) => c.correct + c.incorrect > 0 && c.accuracy >= 75)
    .sort((a, b) => b.accuracy - a.accuracy)
    .slice(0, 2);

  const generated: Array<{
    category: string;
    priority: string;
    title: string;
    summary: string;
    chapterRef?: string;
    subjectRef?: string;
    actionItems: string[];
  }> = [];

  for (const wc of weakChapters) {
    generated.push(
      isHindi
        ? {
            category: "WEAK_CHAPTER",
            priority: wc.accuracy < 40 ? "HIGH" : "MEDIUM",
            title: `${wc.chapter} को मज़बूत करें (${wc.accuracy}% सटीकता)`,
            summary: `${wc.chapter} (${wc.subject}) में आपकी कुल सटीकता ${wc.accuracy}% है (${wc.incorrect} गलत उत्तर)। मुख्य सूत्रों का पुनरावलोकन और मध्यम स्तर के PYQs हल करने से अंक तेजी से बढ़ेंगे।`,
            chapterRef: wc.chapter,
            subjectRef: wc.subject,
            actionItems: [
              `${wc.chapter} से 15 आसान → मध्यम अभ्यास प्रश्न हल करें`,
              `${wc.chapter} की गलती नोटबुक और सूत्र पत्रक दोहराएँ`,
              `20 मिनट का अध्याय-वार अभ्यास टेस्ट दें`,
            ],
          }
        : {
            category: "WEAK_CHAPTER",
            priority: wc.accuracy < 40 ? "HIGH" : "MEDIUM",
            title: `Strengthen ${wc.chapter} (${wc.accuracy}% accuracy)`,
            summary: `Your combined test and practice accuracy in ${wc.chapter} (${wc.subject}) is ${wc.accuracy}% with ${wc.incorrect} incorrect attempts. Targeted revision of core formulas and medium-difficulty PYQs can recover marks rapidly.`,
            chapterRef: wc.chapter,
            subjectRef: wc.subject,
            actionItems: [
              `Solve 15 Easy → Medium practice questions from ${wc.chapter}`,
              `Review mistake log and formula sheet for ${wc.chapter}`,
              `Attempt a 20-minute chapter-wise diagnostic quiz`,
            ],
          }
    );
  }

  if (results.length >= 2) {
    const last = results[results.length - 1];
    const prev = results[results.length - 2];
    const delta = Math.round((last.percentage - prev.percentage) * 10) / 10;
    if (delta < -5) {
      generated.push(
        isHindi
          ? {
              category: "TREND_ALERT",
              priority: "HIGH",
              title: `अंकों में गिरावट (${delta}% पिछले टेस्ट की तुलना में)`,
              summary: `आपका प्रतिशत "${prev.test.title}" में ${prev.percentage}% से घटकर "${last.test.title}" में ${last.percentage}% रह गया है। ${last.incorrectCount} गलत उत्तरों के कारण नकारात्मक अंकन बढ़ा।`,
              actionItems: [
                "अनिश्चित प्रश्नों पर अनुमान लगाने से बचें",
                "पिछली परीक्षा के सभी गलत प्रश्न पुनः हल करें",
                "अपने बैच शिक्षक के साथ 15 मिनट का डाउट सत्र लें",
              ],
            }
          : {
              category: "TREND_ALERT",
              priority: "HIGH",
              title: `Score dip detected (${delta}% vs previous test)`,
              summary: `Your percentage moved from ${prev.percentage}% in "${prev.test.title}" to ${last.percentage}% in "${last.test.title}". Negative marking from ${last.incorrectCount} incorrect responses contributed heavily.`,
              actionItems: [
                "Pause guessing on uncertain MCQs to eliminate negative marking",
                "Re-attempt all incorrect questions from the last exam",
                "Schedule a 15-min doubt review with your batch coordinator",
              ],
            }
      );
    } else if (delta > 3) {
      generated.push(
        isHindi
          ? {
              category: "DIFFICULTY_SHIFT",
              priority: "LOW",
              title: `शानदार सुधार (+${delta}%) — अब कठिन PYQs हल करें`,
              summary: `आपने ${prev.percentage}% से ${last.percentage}% तक बेहतरीन प्रगति की है! अपने मज़बूत अध्यायों में अब उच्च स्तर के प्रश्न हल करें।`,
              subjectRef: strongChapters[0]?.subject,
              chapterRef: strongChapters[0]?.chapter,
              actionItems: [
                strongChapters[0]
                  ? `${strongChapters[0].chapter} के कठिन / बोर्ड स्तर के प्रश्न हल करें`
                  : "इस सप्ताहांत एक पूर्ण समयबद्ध मॉक टेस्ट दें",
                "प्रति प्रश्न समय 120 सेकंड से कम रखने का अभ्यास करें",
              ],
            }
          : {
              category: "DIFFICULTY_SHIFT",
              priority: "LOW",
              title: `Momentum upward (+${delta}%). Advance to Hard PYQs`,
              summary: `Strong improvement from ${prev.percentage}% to ${last.percentage}%! You are ready to shift practice difficulty upward on your strongest topics.`,
              subjectRef: strongChapters[0]?.subject,
              chapterRef: strongChapters[0]?.chapter,
              actionItems: [
                strongChapters[0]
                  ? `Level up ${strongChapters[0].chapter} to Hard / JEE Advanced pattern`
                  : "Attempt a full-length timed mock this weekend",
                "Focus on time per question under 120 seconds",
              ],
            }
      );
    }
  }

  const pendingHw = homework.filter((h) => h.status === "PENDING" || h.status === "LATE");
  if (pendingHw.length > 0) {
    generated.push(
      isHindi
        ? {
            category: "REMEDIAL_HW",
            priority: "MEDIUM",
            title: `${pendingHw.length} लंबित गृहकार्य पूरे करें`,
            summary: `लंबित कार्य: ${pendingHw.map((p) => p.homework.title).slice(0, 2).join(", ")}। समय पर उत्तर-पुस्तिका जमा करने से लिखने का अभ्यास बेहतर होता है।`,
            actionItems: [
              "अंतिम तिथि से पहले हस्तलिखित उत्तर-पुस्तिका अपलोड करें",
              "शिक्षक जाँच के तुरंत बाद मॉडल उत्तर देखें",
            ],
          }
        : {
            category: "REMEDIAL_HW",
            priority: "MEDIUM",
            title: `Complete ${pendingHw.length} pending homework assignment${pendingHw.length > 1 ? "s" : ""}`,
            summary: `Pending assignments: ${pendingHw.map((p) => p.homework.title).slice(0, 2).join(", ")}. Timely subjective practice boosts step-wise clarity and exam confidence.`,
            actionItems: [
              "Upload scanned handwritten sheets before the deadline",
              "Check model solutions immediately after teacher evaluation",
            ],
          }
    );
  }

  if (generated.length === 0) {
    generated.push(
      isHindi
        ? {
            category: "REVISION_PLAN",
            priority: "MEDIUM",
            title: "अपनी 7-दिवसीय संतुलित पुनरावलोकन योजना बनाएँ",
            summary:
              "भौतिकी, रसायन विज्ञान और गणित में नियमित गति बनाए रखने के लिए प्रतिदिन मुख्य अवधारणाओं, PYQs और समयबद्ध मॉक टेस्ट का संतुलित अभ्यास करें।",
            actionItems: [
              "प्रतिदिन 1 अध्याय-वार अभ्यास सेट (15–20 प्रश्न) हल करें",
              "कठिन प्रश्नों को बुकमार्क करें और सप्ताहांत में दोहराएँ",
              "आगामी साप्ताहिक अखिल भारतीय मॉक टेस्ट समय पर दें",
            ],
          }
        : {
            category: "REVISION_PLAN",
            priority: "MEDIUM",
            title: "Build your 7-day balanced revision sprint",
            summary:
              "Maintain steady momentum across Physics, Chemistry, and Mathematics with a structured daily mix of concept recall, PYQ drills, and timed mock analysis.",
            actionItems: [
              "Attempt 1 chapter-wise practice set daily (15–20 questions)",
              "Bookmark high-effort questions for weekend active recall",
              "Take the upcoming weekly All India Mock Test on schedule",
            ],
          }
    );
  }

  // Clear old ACTIVE auto-generated ones to avoid duplicates on refresh
  await prisma.aIRecommendation.deleteMany({
    where: { studentId, status: "ACTIVE", generatedBy: "VIDYACORE_AI_ENGINE" },
  });

  await prisma.aIRecommendation.createMany({
    data: generated.map((g) => ({
      studentId,
      category: g.category,
      priority: g.priority,
      title: g.title,
      summary: g.summary,
      chapterRef: g.chapterRef,
      subjectRef: g.subjectRef,
      actionItems: g.actionItems as unknown as Prisma.InputJsonValue,
      status: "ACTIVE",
      generatedBy: "VIDYACORE_AI_ENGINE",
    })),
  });

  return prisma.aIRecommendation.findMany({
    where: { studentId },
    orderBy: { createdAt: "desc" },
  });
}

export interface GeneratedDraftQuestion {
  prompt: string;
  type: QuestionType;
  difficulty: Difficulty;
  examTrack: ExamTrack;
  options?: { label: string; text: string; isCorrect: boolean }[];
  numericalAnswer?: number;
  solutionText: string;
  keyConcept: string;
  requiresTeacherReview: boolean;
}

export async function generateTeacherQuestionDrafts(params: {
  subjectName: string;
  chapterName: string;
  examTrack: ExamTrack;
  difficulty: Difficulty;
  count: number;
  questionType: QuestionType;
}): Promise<{ drafts: GeneratedDraftQuestion[]; engine: string }> {
  const count = Math.min(Math.max(params.count || 3, 1), 6);

  // Pull real matching questions from bank to inspire variations when no external LLM key is set
  const existing = await prisma.question.findMany({
    where: {
      subject: { name: { contains: params.subjectName, mode: "insensitive" } },
      chapter: { name: { contains: params.chapterName, mode: "insensitive" } },
    },
    include: { options: true, solution: true },
    take: count,
  });

  // Optional live Gemini call if configured
  if (process.env.GEMINI_API_KEY) {
    try {
      const prompt = `Generate ${count} original ${params.examTrack} ${params.difficulty} ${params.questionType} questions for ${params.subjectName} chapter "${params.chapterName}". Return STRICT JSON array with fields: prompt, options ([{label,text,isCorrect}] for MCQ), numericalAnswer (number if numeric), solutionText, keyConcept.`;
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${process.env.GEMINI_API_KEY}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
          }),
        }
      );
      if (resp.ok) {
        const json = await resp.json();
        const text: string = json?.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
        const match = text.match(/\[[\s\S]*\]/);
        if (match) {
          const parsed = JSON.parse(match[0]) as GeneratedDraftQuestion[];
          return {
            engine: "GEMINI_2_FLASH",
            drafts: parsed.map((d) => ({
              ...d,
              type: params.questionType,
              difficulty: params.difficulty,
              examTrack: params.examTrack,
              requiresTeacherReview: true,
            })),
          };
        }
      }
    } catch (e) {
      console.error("Gemini draft fallback:", e);
    }
  }

  // Deterministic curriculum-aware draft builder (always marked for teacher review)
  const drafts: GeneratedDraftQuestion[] = [];
  for (let i = 0; i < count; i++) {
    const seed = existing[i % Math.max(1, existing.length)];
    const k = i + 2;
    if (params.questionType === "INTEGER" || params.questionType === "NUMERICAL") {
      drafts.push({
        prompt: seed
          ? `[Variation ${k}] ${seed.prompt} (Verify adjusted parameter: scale constant by ${k} and compute the final magnitude.)`
          : `[${params.examTrack} · ${params.chapterName}] A system operates under ${params.difficulty.toLowerCase()} boundary conditions with characteristic ratio k = ${k}. Calculate the resulting equilibrium value to the nearest integer.`,
        type: params.questionType,
        difficulty: params.difficulty,
        examTrack: params.examTrack,
        numericalAnswer: seed?.numericalAnswer ? Math.round(seed.numericalAnswer * 10) / 10 : k * 5,
        solutionText:
          seed?.solution?.solutionText ??
          `Step 1: Identify governing conservation law for ${params.chapterName}. Step 2: Substitute parameter k = ${k}. Step 3: Simplify and double-check units before publishing.`,
        keyConcept: seed?.solution?.keyConcept ?? `${params.chapterName} core quantitative relation`,
        requiresTeacherReview: true,
      });
    } else {
      drafts.push({
        prompt: seed
          ? `[AI Variation #${i + 1}] Based on ${params.chapterName}: ${seed.prompt}`
          : `[${params.examTrack} · ${params.difficulty}] Which statement accurately characterizes the governing principle of ${params.chapterName} (Set ${i + 1})?`,
        type: params.questionType,
        difficulty: params.difficulty,
        examTrack: params.examTrack,
        options: seed && seed.options.length > 0
          ? seed.options.map((o) => ({ label: o.label, text: o.text, isCorrect: o.isCorrect }))
          : [
              { label: "A", text: `Directly proportional to the square of the controlling variable in ${params.chapterName}`, isCorrect: true },
              { label: "B", text: "Strictly independent of boundary conditions and frame of reference", isCorrect: false },
              { label: "C", text: "Always vanishes at equilibrium regardless of damping", isCorrect: false },
              { label: "D", text: "Inversely proportional to the total conserved quantity", isCorrect: false },
            ],
        solutionText:
          seed?.solution?.solutionText ??
          `Draft solution for teacher verification: Apply the primary theorem from ${params.chapterName} and eliminate boundary-violating choices.`,
        keyConcept: seed?.solution?.keyConcept ?? `${params.chapterName} — Conceptual Application`,
        requiresTeacherReview: true,
      });
    }
  }

  return { drafts, engine: "VIDYACORE_CURRICULUM_AI" };
}
