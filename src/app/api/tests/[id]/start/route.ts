import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireApiUser(["STUDENT"]);
  if (error) return error;
  if (!user.studentId) {
    return NextResponse.json({ error: "Student profile missing" }, { status: 400 });
  }

  const { id: testId } = await context.params;

  const test = await prisma.test.findUnique({
    where: { id: testId },
    include: {
      sections: {
        orderBy: { orderIndex: "asc" },
        include: {
          subject: { select: { name: true, color: true } },
          questions: {
            orderBy: { orderIndex: "asc" },
            include: {
              question: {
                select: {
                  id: true,
                  type: true,
                  difficulty: true,
                  prompt: true,
                  paragraphText: true,
                  matchPairs: true,
                  positiveMarks: true,
                  negativeMarks: true,
                  subject: { select: { name: true } },
                  chapter: { select: { name: true } },
                  // SECURITY: NEVER expose isCorrect, numericalAnswer, or solution during active exam!
                  options: {
                    orderBy: { orderIndex: "asc" },
                    select: { id: true, label: true, text: true },
                  },
                },
              },
            },
          },
        },
      },
    },
  });

  if (!test || test.approvalStatus !== "PUBLISHED") {
    return NextResponse.json({ error: "Test is not available." }, { status: 404 });
  }

  let attempt = await prisma.testAttempt.findUnique({
    where: { testId_studentId: { testId, studentId: user.studentId } },
    include: { answers: true },
  });

  if (!attempt) {
    const expiresAt = new Date(Date.now() + test.durationMinutes * 60 * 1000);
    attempt = await prisma.testAttempt.create({
      data: {
        testId,
        studentId: user.studentId,
        expiresAt,
        status: "IN_PROGRESS",
      },
      include: { answers: true },
    });
  }

  return NextResponse.json({
    attempt: {
      id: attempt.id,
      status: attempt.status,
      startedAt: attempt.startedAt,
      expiresAt: attempt.expiresAt,
      tabSwitchCount: attempt.tabSwitchCount,
      answers: attempt.answers.map((a) => ({
        questionId: a.questionId,
        selectedOptions: a.selectedOptions,
        numericAnswer: a.numericAnswer,
        markedForReview: a.markedForReview,
        timeSpentSec: a.timeSpentSec,
      })),
    },
    test,
  });
}
