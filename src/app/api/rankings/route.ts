import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(req: NextRequest) {
  const { error } = await requireApiUser();
  if (error) return error;

  const testId = req.nextUrl.searchParams.get("testId");
  const scope = req.nextUrl.searchParams.get("scope") || "ALL_INDIA";

  const publishedTests = await prisma.test.findMany({
    where: { resultsPublished: true, rankingsVisible: true },
    orderBy: { createdAt: "desc" },
    select: { id: true, title: true, examTrack: true, isAllIndia: true, totalMarks: true, _count: { select: { results: true } } },
  });

  const sortedByParticipants = [...publishedTests].sort(
    (a, b) => b._count.results - a._count.results
  );
  const activeTestId = testId || sortedByParticipants[0]?.id;
  if (!activeTestId) {
    return NextResponse.json({ tests: [], rankings: [] });
  }

  const rankings = await prisma.ranking.findMany({
    where: { testId: activeTestId, scope },
    include: {
      student: {
        include: {
          user: { select: { fullName: true, state: true, institute: { select: { name: true, city: true } } } },
          enrollments: { include: { batch: { select: { name: true } } }, take: 1 },
        },
      },
    },
    orderBy: { rank: "asc" },
    take: 50,
  });

  return NextResponse.json({
    tests: publishedTests,
    activeTestId,
    scope,
    rankings: rankings.map((r) => ({
      rank: r.rank,
      studentName: r.student.user.fullName,
      instituteName: r.student.user.institute.name,
      batchName: r.student.enrollments[0]?.batch.name ?? "—",
      state: r.student.state || r.student.user.state || "India",
      score: r.score,
      accuracy: r.accuracy,
      percentile: r.percentile,
      totalTimeSec: r.totalTimeSec,
      scopeId: r.scopeId,
    })),
  });
}
