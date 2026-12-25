import { NextRequest, NextResponse } from "next/server";
import { requireApiUser, canAccessStudent } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ attemptId: string }> }
) {
  const { user, error } = await requireApiUser();
  if (error) return error;

  const { attemptId } = await context.params;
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

  const allowed = await canAccessStudent(user, attempt.studentId);
  if (!allowed) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  if (attempt.status === "IN_PROGRESS") {
    return NextResponse.json({ error: "Solutions are hidden until submission." }, { status: 403 });
  }

  const allScores = attempt.test.results.map((r) => r.totalMarks);
  const batchAverage =
    allScores.length > 0 ? Math.round((allScores.reduce((a, b) => a + b, 0) / allScores.length) * 10) / 10 : 0;
  const topperScore = allScores.length > 0 ? Math.max(...allScores) : 0;

  return NextResponse.json({
    attempt,
    comparison: {
      batchAverage,
      topperScore,
      participants: allScores.length,
    },
  });
}
