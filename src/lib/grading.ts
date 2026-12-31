import { Difficulty, Prisma, QuestionType } from "@prisma/client";
import { prisma } from "./prisma";

interface EvalQuestion {
  id: string;
  type: QuestionType;
  difficulty: Difficulty;
  numericalAnswer: number | null;
  numericalTolerance: number | null;
  subject: { name: string };
  chapter: { name: string };
  options: { label: string; isCorrect: boolean }[];
}

export function evaluateAnswer(
  question: EvalQuestion,
  selectedOptions: string[],
  numericAnswer: number | null | undefined,
  positiveMarks: number,
  negativeMarks: number
): { isCorrect: boolean | null; marksAwarded: number } {
  const isNumericType =
    question.type === "INTEGER" || question.type === "NUMERICAL";

  if (isNumericType) {
    if (numericAnswer === null || numericAnswer === undefined || Number.isNaN(numericAnswer)) {
      return { isCorrect: null, marksAwarded: 0 };
    }
    const expected = question.numericalAnswer;
    if (expected === null || expected === undefined || !Number.isFinite(expected)) {
      return { isCorrect: null, marksAwarded: 0 };
    }
    const tol = question.type === "INTEGER" ? 0.001 : (question.numericalTolerance ?? 0.01);
    const correct = Math.abs(numericAnswer - expected) <= tol;
    return {
      isCorrect: correct,
      marksAwarded: correct ? positiveMarks : -negativeMarks,
    };
  }

  // Option-based types (Single, Multiple, Assertion/Reason, Match, Paragraph)
  if (!selectedOptions || selectedOptions.length === 0) {
    return { isCorrect: null, marksAwarded: 0 };
  }

  const correctLabels = question.options
    .filter((o) => o.isCorrect)
    .map((o) => o.label.trim().toUpperCase())
    .sort();
  if (correctLabels.length === 0) {
    // Answer key not set yet — do not penalize students with negative marks
    return { isCorrect: null, marksAwarded: 0 };
  }
  const chosenLabels = [...new Set(selectedOptions.map((s) => s.trim().toUpperCase()))].sort();

  if (question.type === "MULTIPLE_CHOICE") {
    const exactMatch =
      chosenLabels.length === correctLabels.length &&
      chosenLabels.every((val, i) => val === correctLabels[i]);
    if (exactMatch) {
      return { isCorrect: true, marksAwarded: positiveMarks };
    }
    // Partial JEE Advanced marking: +1 per right option if NO wrong option chosen
    const allChosenAreCorrect = chosenLabels.every((c) => correctLabels.includes(c));
    if (allChosenAreCorrect && chosenLabels.length > 0 && chosenLabels.length < correctLabels.length) {
      return { isCorrect: false, marksAwarded: chosenLabels.length };
    }
    return { isCorrect: false, marksAwarded: -negativeMarks };
  }

  const isExact =
    chosenLabels.length === 1 &&
    correctLabels.length >= 1 &&
    correctLabels.includes(chosenLabels[0]);
  return {
    isCorrect: isExact,
    marksAwarded: isExact ? positiveMarks : -negativeMarks,
  };
}

export async function evaluateTestAttempt(attemptId: string) {
  const attempt = await prisma.testAttempt.findUnique({
    where: { id: attemptId },
    include: {
      test: {
        include: {
          sections: {
            include: {
              questions: {
                include: {
                  question: {
                    include: {
                      options: true,
                      subject: { select: { name: true } },
                      chapter: { select: { name: true } },
                    },
                  },
                },
              },
            },
          },
        },
      },
      answers: true,
      student: {
        include: {
          user: { select: { instituteId: true, state: true } },
          enrollments: { where: { isActive: true }, select: { batchId: true } },
        },
      },
    },
  });

  if (!attempt) throw new Error("Attempt not found");

  const answerMap = new Map(attempt.answers.map((a) => [a.questionId, a]));

  let totalMarks = 0;
  let maxMarks = 0;
  let correctCount = 0;
  let incorrectCount = 0;
  let unattemptedCount = 0;
  let totalTimeSec = 0;

  const subjectMap: Record<
    string,
    { obtained: number; max: number; correct: number; incorrect: number; unattempted: number; timeSec: number }
  > = {};
  const chapterMap: Record<
    string,
    { subject: string; obtained: number; max: number; correct: number; incorrect: number; unattempted: number }
  > = {};
  const diffMap: Record<
    string,
    { obtained: number; max: number; correct: number; incorrect: number; unattempted: number }
  > = {
    EASY: { obtained: 0, max: 0, correct: 0, incorrect: 0, unattempted: 0 },
    MEDIUM: { obtained: 0, max: 0, correct: 0, incorrect: 0, unattempted: 0 },
    HARD: { obtained: 0, max: 0, correct: 0, incorrect: 0, unattempted: 0 },
  };

  for (const section of attempt.test.sections) {
    for (const tq of section.questions) {
      const q = tq.question;
      const pos = tq.positiveMarks ?? q.positiveMarks;
      const neg = tq.negativeMarks ?? q.negativeMarks;
      maxMarks += pos;

      const ans = answerMap.get(q.id);
      const timeSec = ans?.timeSpentSec ?? 0;
      totalTimeSec += timeSec;

      const { isCorrect, marksAwarded } = evaluateAnswer(
        q,
        ans?.selectedOptions ?? [],
        ans?.numericAnswer,
        pos,
        neg
      );

      totalMarks += marksAwarded;

      if (!subjectMap[q.subject.name]) {
        subjectMap[q.subject.name] = {
          obtained: 0,
          max: 0,
          correct: 0,
          incorrect: 0,
          unattempted: 0,
          timeSec: 0,
        };
      }
      if (!chapterMap[q.chapter.name]) {
        chapterMap[q.chapter.name] = {
          subject: q.subject.name,
          obtained: 0,
          max: 0,
          correct: 0,
          incorrect: 0,
          unattempted: 0,
        };
      }

      subjectMap[q.subject.name].max += pos;
      subjectMap[q.subject.name].obtained += marksAwarded;
      subjectMap[q.subject.name].timeSec += timeSec;

      chapterMap[q.chapter.name].max += pos;
      chapterMap[q.chapter.name].obtained += marksAwarded;

      diffMap[q.difficulty].max += pos;
      diffMap[q.difficulty].obtained += marksAwarded;

      if (isCorrect === null) {
        unattemptedCount++;
        subjectMap[q.subject.name].unattempted++;
        chapterMap[q.chapter.name].unattempted++;
        diffMap[q.difficulty].unattempted++;
      } else if (isCorrect) {
        correctCount++;
        subjectMap[q.subject.name].correct++;
        chapterMap[q.chapter.name].correct++;
        diffMap[q.difficulty].correct++;
      } else {
        incorrectCount++;
        subjectMap[q.subject.name].incorrect++;
        chapterMap[q.chapter.name].incorrect++;
        diffMap[q.difficulty].incorrect++;
      }

      if (ans) {
        await prisma.studentAnswer.update({
          where: { id: ans.id },
          data: { isCorrect, marksAwarded },
        });
      }
    }
  }

  const effectiveTime =
    totalTimeSec > 0
      ? totalTimeSec
      : Math.max(
          1,
          Math.round(
            ((attempt.submittedAt ?? new Date()).getTime() - attempt.startedAt.getTime()) / 1000
          )
        );

  const attempted = correctCount + incorrectCount;
  const accuracy = attempted > 0 ? Math.round((correctCount / attempted) * 1000) / 10 : 0;
  const percentage = maxMarks > 0 ? Math.round((Math.max(0, totalMarks) / maxMarks) * 1000) / 10 : 0;

  const result = await prisma.testResult.upsert({
    where: { attemptId: attempt.id },
    update: {
      totalMarks,
      maxMarks,
      percentage,
      accuracy,
      correctCount,
      incorrectCount,
      unattemptedCount,
      subjectBreakdown: subjectMap as unknown as Prisma.InputJsonValue,
      chapterBreakdown: chapterMap as unknown as Prisma.InputJsonValue,
      difficultyStats: diffMap as unknown as Prisma.InputJsonValue,
      totalTimeSec: effectiveTime,
      evaluatedAt: new Date(),
    },
    create: {
      attemptId: attempt.id,
      testId: attempt.testId,
      studentId: attempt.studentId,
      totalMarks,
      maxMarks,
      percentage,
      accuracy,
      correctCount,
      incorrectCount,
      unattemptedCount,
      subjectBreakdown: subjectMap as unknown as Prisma.InputJsonValue,
      chapterBreakdown: chapterMap as unknown as Prisma.InputJsonValue,
      difficultyStats: diffMap as unknown as Prisma.InputJsonValue,
      totalTimeSec: effectiveTime,
    },
  });

  await prisma.testAttempt.update({
    where: { id: attempt.id },
    data: { status: "EVALUATED", totalTimeSec: effectiveTime },
  });

  await recalculateTestRankings(attempt.testId);

  return prisma.testResult.findUnique({ where: { id: result.id } });
}

export async function recalculateTestRankings(testId: string) {
  const test = await prisma.test.findUnique({
    where: { id: testId },
    select: { id: true, tieBreakRule: true },
  });
  if (!test) return;

  const results = await prisma.testResult.findMany({
    where: { testId },
    include: {
      student: {
        include: {
          user: { select: { instituteId: true, state: true } },
          enrollments: { where: { isActive: true }, select: { batchId: true } },
        },
      },
    },
  });

  if (results.length === 0) return;

  const sorter = (a: (typeof results)[0], b: (typeof results)[0]) => {
    if (b.totalMarks !== a.totalMarks) return b.totalMarks - a.totalMarks;
    if (test.tieBreakRule === "TIME_THEN_ACCURACY") {
      if (a.totalTimeSec !== b.totalTimeSec) return a.totalTimeSec - b.totalTimeSec;
      return b.accuracy - a.accuracy;
    }
    // Default: ACCURACY_THEN_TIME
    if (b.accuracy !== a.accuracy) return b.accuracy - a.accuracy;
    return a.totalTimeSec - b.totalTimeSec;
  };

  const sortedAll = [...results].sort(sorter);
  const totalCount = sortedAll.length;

  await prisma.ranking.deleteMany({ where: { testId } });

  const rankingRows: Prisma.RankingCreateManyInput[] = [];
  const airMap = new Map<string, { rank: number; percentile: number }>();

  sortedAll.forEach((r, idx) => {
    const rank = idx + 1;
    const percentile =
      totalCount === 1
        ? 100
        : Math.round(((totalCount - rank) / (totalCount - 1)) * 1000) / 10;
    airMap.set(r.id, { rank, percentile });
    rankingRows.push({
      testId,
      studentId: r.studentId,
      scope: "ALL_INDIA",
      scopeId: "INDIA",
      rank,
      score: r.totalMarks,
      accuracy: r.accuracy,
      totalTimeSec: r.totalTimeSec,
      percentile,
    });
  });

  // Group by Institute
  const byInstitute = new Map<string, typeof results>();
  const byBatch = new Map<string, typeof results>();
  const byState = new Map<string, typeof results>();

  for (const r of sortedAll) {
    const inst = r.student.user.instituteId;
    byInstitute.set(inst, [...(byInstitute.get(inst) ?? []), r]);

    for (const en of r.student.enrollments) {
      byBatch.set(en.batchId, [...(byBatch.get(en.batchId) ?? []), r]);
    }

    const st = r.student.state || r.student.user.state;
    if (st) {
      byState.set(st, [...(byState.get(st) ?? []), r]);
    }
  }

  const instRankMap = new Map<string, number>();
  for (const [instId, list] of byInstitute.entries()) {
    list.sort(sorter).forEach((r, i) => {
      instRankMap.set(r.id, i + 1);
      rankingRows.push({
        testId,
        studentId: r.studentId,
        scope: "INSTITUTE",
        scopeId: instId,
        rank: i + 1,
        score: r.totalMarks,
        accuracy: r.accuracy,
        totalTimeSec: r.totalTimeSec,
        percentile:
          list.length === 1
            ? 100
            : Math.round(((list.length - (i + 1)) / (list.length - 1)) * 1000) / 10,
      });
    });
  }

  const batchRankMap = new Map<string, number>();
  for (const [batchId, list] of byBatch.entries()) {
    list.sort(sorter).forEach((r, i) => {
      if (!batchRankMap.has(r.id)) batchRankMap.set(r.id, i + 1);
      rankingRows.push({
        testId,
        studentId: r.studentId,
        scope: "BATCH",
        scopeId: batchId,
        rank: i + 1,
        score: r.totalMarks,
        accuracy: r.accuracy,
        totalTimeSec: r.totalTimeSec,
        percentile:
          list.length === 1
            ? 100
            : Math.round(((list.length - (i + 1)) / (list.length - 1)) * 1000) / 10,
      });
    });
  }

  for (const [stateName, list] of byState.entries()) {
    list.sort(sorter).forEach((r, i) => {
      rankingRows.push({
        testId,
        studentId: r.studentId,
        scope: "STATE",
        scopeId: stateName,
        rank: i + 1,
        score: r.totalMarks,
        accuracy: r.accuracy,
        totalTimeSec: r.totalTimeSec,
        percentile:
          list.length === 1
            ? 100
            : Math.round(((list.length - (i + 1)) / (list.length - 1)) * 1000) / 10,
      });
    });
  }

  await prisma.ranking.createMany({ data: rankingRows });

  for (const r of sortedAll) {
    const air = airMap.get(r.id);
    await prisma.testResult.update({
      where: { id: r.id },
      data: {
        airRank: air?.rank ?? 1,
        percentile: air?.percentile ?? 100,
        instituteRank: instRankMap.get(r.id) ?? 1,
        batchRank: batchRankMap.get(r.id) ?? 1,
      },
    });
  }
}
