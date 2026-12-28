import { NextRequest, NextResponse } from "next/server";
import { requireApiUser, canAccessStudent } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  formatResultDateTime,
  getResultReleaseAt,
  isTestResultReleased,
  publishDueTestResults,
} from "@/lib/result-publisher";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ attemptId: string }> }
) {
  const { user, error } = await requireApiUser();
  if (error) return error;

  const { attemptId } = await context.params;
  const meta = await prisma.testAttempt.findUnique({
    where: { id: attemptId },
    select: {
      id: true,
      studentId: true,
      status: true,
      submittedAt: true,
      test: {
        select: {
          id: true,
          title: true,
          resultsPublished: true,
          scheduledEndAt: true,
          publishResultsAt: true,
        },
      },
    },
  });

  if (!meta) return NextResponse.json({ error: "Result not found" }, { status: 404 });

  const allowed = await canAccessStudent(user, meta.studentId);
  if (!allowed) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  if (meta.status === "IN_PROGRESS") {
    return NextResponse.json({ error: "Solutions are hidden until submission." }, { status: 403 });
  }

  const releaseAt = getResultReleaseAt(meta.test);
  const released = isTestResultReleased(meta.test);

  // Lazily auto-publish & notify parents ONCE when exam end time has passed
  if (released && !meta.test.resultsPublished) {
    await publishDueTestResults(meta.test.id);
  }

  if (!released && (user.role === "STUDENT" || user.role === "PARENT")) {
    return NextResponse.json({
      pending: true,
      resultPublished: false,
      attemptId: meta.id,
      testTitle: meta.test.title,
      submittedAt: meta.submittedAt,
      releaseAt: releaseAt?.toISOString() ?? null,
      releaseAtLabel: formatResultDateTime(releaseAt),
      message: `Exam submitted! Results will be published automatically after ${formatResultDateTime(releaseAt)}.`,
    });
  }

  const attempt = await prisma.testAttempt.findUnique({
    where: { id: attemptId },
    include: {
      result: true,
      answers: true,
      student: { include: { user: { select: { fullName: true } } } },
      test: {
        include: {
          results: { select: { totalMarks: true, percentage: true, accuracy: true } },
          sections: {
            orderBy: { orderIndex: "asc" },
            include: {
              questions: {
                orderBy: { orderIndex: "asc" },
                include: {
                  question: {
                    include: {
                      options: { orderBy: { orderIndex: "asc" } },
                      solution: true,
                      subject: { select: { name: true, color: true } },
                      chapter: { select: { name: true } },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  });

  if (!attempt) return NextResponse.json({ error: "Result not found" }, { status: 404 });

  const allScores = attempt.test.results.map((r) => r.totalMarks);
  const batchAverage =
    allScores.length > 0 ? Math.round((allScores.reduce((a, b) => a + b, 0) / allScores.length) * 10) / 10 : 0;
  const topperScore = allScores.length > 0 ? Math.max(...allScores) : 0;

  return NextResponse.json({
    pending: false,
    resultPublished: released,
    releaseAt: releaseAt?.toISOString() ?? null,
    attempt,
    comparison: {
      batchAverage,
      topperScore,
      participants: allScores.length,
    },
  });
}
