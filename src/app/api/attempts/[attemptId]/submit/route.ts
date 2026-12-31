import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { evaluateTestAttempt } from "@/lib/grading";
import { sendNotification, writeAuditLog } from "@/lib/audit";
import { generateStudentAIRecommendations } from "@/lib/ai-engine";
import {
  formatResultDateTime,
  getResultReleaseAt,
  isTestResultReleased,
  publishDueTestResults,
} from "@/lib/result-publisher";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ attemptId: string }> }
) {
  const { user, error } = await requireApiUser(["STUDENT"]);
  if (error) return error;

  const { attemptId } = await context.params;
  const attempt = await prisma.testAttempt.findUnique({
    where: { id: attemptId },
    include: {
      test: {
        select: {
          title: true,
          id: true,
          resultsPublished: true,
          scheduledEndAt: true,
          publishResultsAt: true,
        },
      },
    },
  });
  if (!attempt || attempt.studentId !== user.studentId) {
    return NextResponse.json({ error: "Attempt not found" }, { status: 404 });
  }

  let autoSubmitted = false;
  try {
    const body = await req.json();
    autoSubmitted = !!body?.autoSubmitted;
  } catch {
    // empty body ok
  }

  if (attempt.status === "IN_PROGRESS") {
    await prisma.testAttempt.update({
      where: { id: attemptId },
      data: {
        status: autoSubmitted ? "AUTO_SUBMITTED" : "SUBMITTED",
        submittedAt: new Date(),
      },
    });
  }

  const result = await evaluateTestAttempt(attemptId);
  const releaseAt = getResultReleaseAt(attempt.test);
  const released = isTestResultReleased(attempt.test);

  if (result) {
    await generateStudentAIRecommendations(attempt.studentId);
    await writeAuditLog({
      instituteId: user.instituteId,
      userId: user.id,
      action: autoSubmitted ? "TEST_AUTO_SUBMITTED" : "TEST_SUBMITTED",
      entityType: "TestAttempt",
      entityId: attemptId,
      details: {
        testId: attempt.test.id,
        resultsPublished: released,
        releaseAt: releaseAt?.toISOString() ?? null,
      },
    });

    if (released) {
      await publishDueTestResults(attempt.test.id);
      return NextResponse.json({
        resultPublished: true,
        solutionsReleased: true,
        releaseAt: releaseAt?.toISOString() ?? null,
        releaseAtLabel: formatResultDateTime(releaseAt),
        result,
      });
    }

    // Exam is still running: student gets their RESULT immediately,
    // while answers & detailed solutions unlock after the exam time is over.
    const whenText = formatResultDateTime(releaseAt);
    await sendNotification({
      userId: user.id,
      type: "TEST_RESULT",
      title: `Result Ready: ${attempt.test.title}`,
      message: `Score: ${result.totalMarks}/${result.maxMarks} (${result.percentage}%). Answer key & solutions will unlock after ${whenText}.`,
      linkUrl: `/student/results?attemptId=${attemptId}`,
    });

    return NextResponse.json({
      resultPublished: true,
      solutionsReleased: false,
      pendingSolutions: true,
      releaseAt: releaseAt?.toISOString() ?? null,
      releaseAtLabel: whenText,
      result,
      message: `Result is ready! Answer key and detailed solutions will be unlocked automatically after ${whenText}.`,
    });
  }

  return NextResponse.json({
    resultPublished: false,
    solutionsReleased: false,
    pending: true,
    releaseAt: releaseAt?.toISOString() ?? null,
    message: `Exam submitted! Your responses are saved.`,
  });
}
