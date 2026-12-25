import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { evaluateAnswer } from "@/lib/grading";

export async function POST(req: NextRequest) {
  const { user, error } = await requireApiUser();
  if (error) return error;

  const { questionId, selectedOptions = [], numericAnswer = null, timeSpentSec = 0 } = await req.json();

  const question = await prisma.question.findUnique({
    where: { id: questionId },
    include: {
      options: { orderBy: { orderIndex: "asc" } },
      solution: true,
      subject: { select: { name: true } },
      chapter: { select: { name: true } },
    },
  });
  if (!question) return NextResponse.json({ error: "Question not found" }, { status: 404 });

  const { isCorrect, marksAwarded } = evaluateAnswer(
    question,
    selectedOptions,
    numericAnswer,
    question.positiveMarks,
    question.negativeMarks
  );

  if (user.studentId) {
    await prisma.practiceAttempt.create({
      data: {
        studentId: user.studentId,
        questionId,
        selectedOptions,
        numericAnswer: numericAnswer !== null && numericAnswer !== "" ? Number(numericAnswer) : null,
        isCorrect: !!isCorrect,
        timeSpentSec: Number(timeSpentSec) || 0,
      },
    });
  }

  return NextResponse.json({
    isCorrect: !!isCorrect,
    marksAwarded,
    correctOptions: question.options.filter((o) => o.isCorrect).map((o) => o.label),
    numericalAnswer: question.numericalAnswer,
    solution: question.solution,
  });
}
