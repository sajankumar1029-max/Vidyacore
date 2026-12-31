import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  formatResultDateTime,
  getResultReleaseAt,
  isTestResultReleased,
  publishDueTestResults,
} from "@/lib/result-publisher";

export async function GET() {
  const { user, error } = await requireApiUser(["STUDENT", "SUPER_ADMIN", "INSTITUTE_ADMIN"]);
  if (error) return error;

  // Auto-release any tests whose exam end time has passed and notify parents once
  await publishDueTestResults();

  const student = user.studentId
    ? await prisma.student.findUnique({
        where: { id: user.studentId },
        include: {
          user: { select: { fullName: true, email: true, state: true } },
          enrollments: {
            where: { isActive: true },
            include: { batch: { include: { course: true } } },
          },
        },
      })
    : await prisma.student.findFirst({
        include: {
          user: { select: { fullName: true, email: true, state: true } },
          enrollments: {
            where: { isActive: true },
            include: { batch: { include: { course: true } } },
          },
        },
      });

  if (!student) {
    return NextResponse.json({ error: "Student profile not found" }, { status: 404 });
  }

  const batchIds = student.enrollments.map((e) => e.batchId);
  const studentMedium = student.medium || student.enrollments[0]?.batch.medium || "ENGLISH";
  const allowedMediums =
    studentMedium === "HINDI" ? ["HINDI", "BILINGUAL"] : ["ENGLISH", "BILINGUAL"];

  const allResults = await prisma.testResult.findMany({
    where: { studentId: student.id },
    include: {
      test: {
        select: {
          title: true,
          examTrack: true,
          category: true,
          isAllIndia: true,
          totalMarks: true,
          medium: true,
          resultsPublished: true,
          scheduledEndAt: true,
          publishResultsAt: true,
        },
      },
    },
    orderBy: { evaluatedAt: "asc" },
  });
  // Students receive their RESULT immediately after submitting an exam;
  // answers & step-by-step solutions unlock automatically after exam end time.
  const results = allResults;
  const pendingResults = allResults
    .filter((r) => !isTestResultReleased(r.test))
    .map((r) => {
      const releaseAt = getResultReleaseAt(r.test);
      return {
        attemptId: r.attemptId,
        testTitle: r.test.title,
        examTrack: r.test.examTrack,
        releaseAt: releaseAt?.toISOString() ?? null,
        releaseAtLabel: formatResultDateTime(releaseAt),
      };
    });
  const attendance = await prisma.attendance.findMany({ where: { studentId: student.id }, orderBy: { date: "desc" }, take: 30 });
  const homeworks = await prisma.homework.findMany({
    where: {
      medium: { in: allowedMediums },
      OR: [{ batchId: { in: batchIds } }, { targets: { some: { studentId: student.id } } }],
    },
    include: {
      subject: { select: { name: true, color: true } },
      chapter: { select: { name: true } },
      submissions: { where: { studentId: student.id } },
    },
    orderBy: { dueDate: "asc" },
  });
  const submissions = await prisma.homeworkSubmission.findMany({ where: { studentId: student.id } });
  const upcomingTests = await prisma.test.findMany({
    where: {
      approvalStatus: "PUBLISHED",
      medium: { in: allowedMediums },
      OR: [{ isAllIndia: true }, { batchLinks: { some: { batchId: { in: batchIds } } } }],
    },
    include: {
      attempts: { where: { studentId: student.id }, select: { id: true, status: true } },
      _count: { select: { sections: true } },
    },
    orderBy: { scheduledStartAt: "desc" },
    take: 8,
  });
  const liveClasses = await prisma.liveClass.findMany({
    where: {
      batchId: { in: batchIds },
      medium: { in: allowedMediums },
    },
    include: {
      subject: { select: { name: true, color: true } },
      teacher: { include: { user: { select: { fullName: true } } } },
    },
    orderBy: { scheduledAt: "asc" },
    take: 4,
  });
  const announcements = await prisma.announcement.findMany({
    where: {
      instituteId: student.enrollments[0]?.batch.instituteId ?? user.instituteId,
      OR: [{ batchId: null }, { batchId: { in: batchIds } }],
    },
    orderBy: { createdAt: "desc" },
    take: 5,
  });
  const aiRecs = await prisma.aIRecommendation.findMany({
    where: { studentId: student.id, status: "ACTIVE" },
    orderBy: { createdAt: "desc" },
    take: 5,
  });
  const remarks = await prisma.teacherRemark.findMany({
    where: { studentId: student.id },
    include: { author: { select: { fullName: true } } },
    orderBy: { createdAt: "desc" },
    take: 4,
  });

  const totalTests = results.length;
  const avgMarks = totalTests > 0 ? results.reduce((s, r) => s + r.percentage, 0) / totalTests : 0;
  const highestMarks = totalTests > 0 ? Math.max(...results.map((r) => r.totalMarks)) : 0;
  const avgAccuracy = totalTests > 0 ? results.reduce((s, r) => s + r.accuracy, 0) / totalTests : 0;
  const latestResult = results[results.length - 1];

  const presentCount = attendance.filter((a) => a.status === "PRESENT" || a.status === "LATE").length;
  const attendancePct = attendance.length > 0 ? Math.round((presentCount / attendance.length) * 100) : 100;

  const completedHw = submissions.filter((s) => s.status === "SUBMITTED" || s.status === "EVALUATED").length;
  const hwCompletionPct = homeworks.length > 0 ? Math.round((completedHw / homeworks.length) * 100) : 100;
  const pendingAssignments = homeworks.filter((h) => {
    const sub = h.submissions[0];
    return !sub || sub.status === "PENDING" || sub.status === "RESUBMIT_REQUESTED";
  });

  // Aggregate subject & chapter performance
  const subjAgg: Record<string, { subject: string; obtained: number; max: number; correct: number; incorrect: number }> = {};
  const chapAgg: Record<string, { chapter: string; subject: string; correct: number; incorrect: number; accuracy: number }> = {};
  for (const r of results) {
    const sb = (r.subjectBreakdown as Record<string, { obtained: number; max: number; correct: number; incorrect: number }>) || {};
    for (const [name, v] of Object.entries(sb)) {
      if (!subjAgg[name]) subjAgg[name] = { subject: name, obtained: 0, max: 0, correct: 0, incorrect: 0 };
      subjAgg[name].obtained += v.obtained;
      subjAgg[name].max += v.max;
      subjAgg[name].correct += v.correct;
      subjAgg[name].incorrect += v.incorrect;
    }
    const cb = (r.chapterBreakdown as Record<string, { subject: string; correct: number; incorrect: number }>) || {};
    for (const [name, v] of Object.entries(cb)) {
      if (!chapAgg[name]) chapAgg[name] = { chapter: name, subject: v.subject, correct: 0, incorrect: 0, accuracy: 0 };
      chapAgg[name].correct += v.correct;
      chapAgg[name].incorrect += v.incorrect;
      const tot = chapAgg[name].correct + chapAgg[name].incorrect;
      chapAgg[name].accuracy = tot > 0 ? Math.round((chapAgg[name].correct / tot) * 100) : 0;
    }
  }

  return NextResponse.json({
    student: {
      id: student.id,
      fullName: student.user.fullName,
      rollNumber: student.rollNumber,
      targetExam: student.targetExam,
      medium: studentMedium,
      state: student.state,
      batchName: student.enrollments[0]?.batch.name ?? "Unassigned",
      courseName: student.enrollments[0]?.batch.course.name ?? "General",
    },
    kpis: {
      totalTestsAttempted: totalTests,
      averagePercent: Math.round(avgMarks * 10) / 10,
      highestMarks,
      overallAccuracy: Math.round(avgAccuracy * 10) / 10,
      currentAir: latestResult?.airRank ?? null,
      batchRank: latestResult?.batchRank ?? null,
      percentile: latestResult?.percentile ?? null,
      attendancePercentage: attendancePct,
      homeworkCompletionPercentage: hwCompletionPct,
      pendingCount: pendingAssignments.length,
    },
    trendSeries: results.map((r) => ({
      name: r.test.title.length > 22 ? r.test.title.slice(0, 22) + "…" : r.test.title,
      percentage: r.percentage,
      accuracy: r.accuracy,
      score: r.totalMarks,
      maxMarks: r.maxMarks,
      airRank: r.airRank,
    })),
    subjectPerformance: Object.values(subjAgg).map((s) => ({
      ...s,
      accuracy: s.correct + s.incorrect > 0 ? Math.round((s.correct / (s.correct + s.incorrect)) * 100) : 0,
      percent: s.max > 0 ? Math.round((Math.max(0, s.obtained) / s.max) * 100) : 0,
    })),
    chapterPerformance: Object.values(chapAgg).sort((a, b) => a.accuracy - b.accuracy),
    upcomingTests,
    pendingAssignments,
    liveClasses,
    announcements,
    aiRecommendations: aiRecs,
    teacherRemarks: remarks,
    recentResults: [...results].reverse().slice(0, 5),
    pendingResults,
  });
}
