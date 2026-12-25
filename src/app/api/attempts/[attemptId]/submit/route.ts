import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { evaluateTestAttempt } from "@/lib/grading";
import { notifyStudentAndParents, writeAuditLog } from "@/lib/audit";
import { generateStudentAIRecommendations } from "@/lib/ai-engine";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ attemptId: string }> }
) {
  const { user, error } = await requireApiUser(["STUDENT"]);
  if (error) return error;

  const { attemptId } = await context.params;
  const attempt = await prisma.testAttempt.findUnique({
    where: { id: attemptId },
    include: { test: { select: { title: true, id: true } } },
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

  if (result) {
    await notifyStudentAndParents({
      studentId: attempt.studentId,
      type: "TEST_RESULT",
      title: `Result Ready: ${attempt.test.title}`,
      message: `Score ${result.totalMarks}/${result.maxMarks} (${result.percentage}%) · AIR #${result.airRank ?? "—"} · Accuracy ${result.accuracy}%`,
      studentLink: `/student/results?attemptId=${attemptId}`,
      parentLink: "/parent",
    });
    await generateStudentAIRecommendations(attempt.studentId);
    await writeAuditLog({
      instituteId: user.instituteId,
      userId: user.id,
      action: autoSubmitted ? "TEST_AUTO_SUBMITTED" : "TEST_SUBMITTED",
      entityType: "TestAttempt",
      entityId: attemptId,
      details: { score: result.totalMarks, maxMarks: result.maxMarks, airRank: result.airRank },
    });
  }

  return NextResponse.json({ result });
}
