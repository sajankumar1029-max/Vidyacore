import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const answerSchema = z.object({
  questionId: z.string(),
  selectedOptions: z.array(z.string()).default([]),
  numericAnswer: z.number().nullable().optional(),
  markedForReview: z.boolean().default(false),
  timeSpentSec: z.number().min(0).default(0),
  tabSwitchIncrement: z.number().min(0).optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ attemptId: string }> }
) {
  const { user, error } = await requireApiUser(["STUDENT"]);
  if (error) return error;

  const { attemptId } = await context.params;
  const attempt = await prisma.testAttempt.findUnique({ where: { id: attemptId } });
  if (!attempt || attempt.studentId !== user.studentId) {
    return NextResponse.json({ error: "Attempt not found" }, { status: 404 });
  }
  if (attempt.status !== "IN_PROGRESS") {
    return NextResponse.json({ error: "Attempt already submitted" }, { status: 409 });
  }

  const parsed = answerSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid answer data" }, { status: 400 });
  }
  const d = parsed.data;

  const saved = await prisma.studentAnswer.upsert({
    where: { attemptId_questionId: { attemptId, questionId: d.questionId } },
    update: {
      selectedOptions: d.selectedOptions,
      numericAnswer: d.numericAnswer ?? null,
      markedForReview: d.markedForReview,
      visited: true,
      timeSpentSec: d.timeSpentSec,
    },
    create: {
      attemptId,
      questionId: d.questionId,
      selectedOptions: d.selectedOptions,
      numericAnswer: d.numericAnswer ?? null,
      markedForReview: d.markedForReview,
      visited: true,
      timeSpentSec: d.timeSpentSec,
    },
  });

  await prisma.testAttempt.update({
    where: { id: attemptId },
    data: {
      lastSavedAt: new Date(),
      ...(d.tabSwitchIncrement ? { tabSwitchCount: { increment: d.tabSwitchIncrement } } : {}),
    },
  });

  return NextResponse.json({ savedAt: saved.updatedAt, ok: true });
}
