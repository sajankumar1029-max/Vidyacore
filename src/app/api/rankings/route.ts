import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth";
import { mediumFilterForUser } from "@/lib/medium";
import { prisma } from "@/lib/prisma";
import { isTestResultReleased, publishDueTestResults } from "@/lib/result-publisher";

export async function GET(req: NextRequest) {
  const { user, error } = await requireApiUser();
  if (error) return error;

  await publishDueTestResults();

  const testId = req.nextUrl.searchParams.get("testId");
  const scope = req.nextUrl.searchParams.get("scope") || "ALL_INDIA";
  const mf = mediumFilterForUser(user, req.nextUrl.searchParams.get("medium"));

  const rawPublishedTests = await prisma.test.findMany({
    where: {
      rankingsVisible: true,
      ...(mf ? { medium: mf } : {}),
    },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      title: true,
      examTrack: true,
      medium: true,
      isAllIndia: true,
      totalMarks: true,
      resultsPublished: true,
      scheduledEndAt: true,
      publishResultsAt: true,
      _count: { select: { results: true } },
    },
  });
  const publishedTests = rawPublishedTests.filter((t) => isTestResultReleased(t));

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
