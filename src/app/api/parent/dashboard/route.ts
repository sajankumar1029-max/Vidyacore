import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  formatResultDateTime,
  getResultReleaseAt,
  isTestResultReleased,
  publishDueTestResults,
} from "@/lib/result-publisher";

export async function GET(req: NextRequest) {
  const { user, error } = await requireApiUser(["PARENT", "SUPER_ADMIN", "INSTITUTE_ADMIN"]);
  if (error) return error;

  // Auto-release any tests whose exam end time has passed and notify parents once
  await publishDueTestResults();

  let linkedStudents: Array<{ id: string; relationship: string; fullName: string; rollNumber: string; targetExam: string; medium: string; batchName: string; courseName: string }> = [];

  if (user.parentId) {
    const rels = await prisma.parentStudentRelation.findMany({
      where: { parentId: user.parentId },
      include: {
        student: {
          include: {
            user: { select: { fullName: true } },
            enrollments: { where: { isActive: true }, include: { batch: { include: { course: true } } } },
          },
        },
      },
    });
    linkedStudents = rels.map((r) => ({
      id: r.student.id,
      relationship: r.relationship,
      fullName: r.student.user.fullName,
      rollNumber: r.student.rollNumber,
      targetExam: r.student.targetExam,
      medium: r.student.medium || r.student.enrollments[0]?.batch.medium || "ENGLISH",
      batchName: r.student.enrollments[0]?.batch.name ?? "—",
      courseName: r.student.enrollments[0]?.batch.course.name ?? "—",
    }));
  } else {
    // Admin preview fallback
    const all = await prisma.student.findMany({
      take: 3,
      include: {
        user: { select: { fullName: true } },
        enrollments: { where: { isActive: true }, include: { batch: { include: { course: true } } } },
      },
    });
    linkedStudents = all.map((s) => ({
      id: s.id,
      relationship: "Admin View",
      fullName: s.user.fullName,
      rollNumber: s.rollNumber,
      targetExam: s.targetExam,
      medium: s.medium || s.enrollments[0]?.batch.medium || "ENGLISH",
      batchName: s.enrollments[0]?.batch.name ?? "—",
      courseName: s.enrollments[0]?.batch.course.name ?? "—",
    }));
  }

  if (linkedStudents.length === 0) {
    return NextResponse.json({
      children: [],
      activeChild: null,
      message: "No children are linked to this parent account yet. Contact your institute admin.",
    });
  }

  const requestedId = req.nextUrl.searchParams.get("studentId");
  // Strict parent-child isolation: ignore any studentId not in linkedStudents
  const selectedChild = linkedStudents.find((c) => c.id === requestedId) ?? linkedStudents[0];

  const studentRec = await prisma.student.findUnique({
    where: { id: selectedChild.id },
    include: { enrollments: { where: { isActive: true } } },
  });
  const batchIds = studentRec?.enrollments.map((e) => e.batchId) ?? [];

  const allResults = await prisma.testResult.findMany({
    where: { studentId: selectedChild.id },
    include: {
      test: {
        select: {
          title: true,
          examTrack: true,
          totalMarks: true,
          resultsPublished: true,
          scheduledEndAt: true,
          publishResultsAt: true,
        },
      },
    },
    orderBy: { evaluatedAt: "asc" },
  });
  const results = allResults.filter((r) => isTestResultReleased(r.test));
  const pendingResults = allResults
    .filter((r) => !isTestResultReleased(r.test))
    .map((r) => {
      const releaseAt = getResultReleaseAt(r.test);
      return {
        testTitle: r.test.title,
        examTrack: r.test.examTrack,
        releaseAt: releaseAt?.toISOString() ?? null,
        releaseAtLabel: formatResultDateTime(releaseAt),
      };
    });
  const attendance = await prisma.attendance.findMany({
    where: { studentId: selectedChild.id },
    orderBy: { date: "desc" },
    take: 20,
  });
  const homeworks = await prisma.homework.findMany({
    where: { batchId: { in: batchIds } },
    include: {
      subject: { select: { name: true, color: true } },
      submissions: {
        where: { studentId: selectedChild.id },
        include: { corrections: { orderBy: { correctedAt: "desc" }, take: 1 } },
      },
    },
    orderBy: { dueDate: "desc" },
  });
  const remarks = await prisma.teacherRemark.findMany({
    where: { studentId: selectedChild.id, visibleToParent: true },
    include: { author: { select: { fullName: true } } },
    orderBy: { createdAt: "desc" },
  });
  const aiRecs = await prisma.aIRecommendation.findMany({
    where: { studentId: selectedChild.id, status: "ACTIVE" },
    orderBy: { createdAt: "desc" },
    take: 4,
  });
  const liveClasses = await prisma.liveClass.findMany({
    where: { batchId: { in: batchIds } },
    include: { subject: { select: { name: true } }, teacher: { include: { user: { select: { fullName: true } } } } },
    orderBy: { scheduledAt: "asc" },
    take: 4,
  });
  const teachers = await prisma.teacher.findMany({
    where: { assignments: { some: { batchId: { in: batchIds } } } },
    include: { user: { select: { id: true, fullName: true, email: true } }, assignments: { include: { subject: { select: { name: true } } } } },
  });
  const announcements = await prisma.announcement.findMany({
    where: { OR: [{ batchId: null }, { batchId: { in: batchIds } }] },
    orderBy: { createdAt: "desc" },
    take: 4,
  });

  const totalTests = results.length;
  const avgPct = totalTests > 0 ? Math.round((results.reduce((s, r) => s + r.percentage, 0) / totalTests) * 10) / 10 : 0;
  const highestMarks = totalTests > 0 ? Math.max(...results.map((r) => r.totalMarks)) : 0;
  const latest = results[results.length - 1];
  const present = attendance.filter((a) => a.status === "PRESENT" || a.status === "LATE").length;
  const attPct = attendance.length > 0 ? Math.round((present / attendance.length) * 100) : 100;
  const completedHw = homeworks.filter((h) => h.submissions[0] && ["SUBMITTED", "EVALUATED"].includes(h.submissions[0].status)).length;

  // Subject summary
  const subjMap: Record<string, { subject: string; obtained: number; max: number; correct: number; incorrect: number }> = {};
  for (const r of results) {
    const sb = (r.subjectBreakdown as Record<string, { obtained: number; max: number; correct: number; incorrect: number }>) || {};
    for (const [k, v] of Object.entries(sb)) {
      if (!subjMap[k]) subjMap[k] = { subject: k, obtained: 0, max: 0, correct: 0, incorrect: 0 };
      subjMap[k].obtained += v.obtained;
      subjMap[k].max += v.max;
      subjMap[k].correct += v.correct;
      subjMap[k].incorrect += v.incorrect;
    }
  }

  return NextResponse.json({
    children: linkedStudents,
    activeChild: selectedChild,
    kpis: {
      totalTests,
      averagePercent: avgPct,
      highestMarks,
      currentAir: latest?.airRank ?? null,
      batchRank: latest?.batchRank ?? null,
      attendancePercentage: attPct,
      homeworkCompleted: completedHw,
      homeworkTotal: homeworks.length,
      pendingHomework: homeworks.length - completedHw,
    },
    trendSeries: results.map((r) => ({
      name: r.test.title.slice(0, 22),
      percentage: r.percentage,
      accuracy: r.accuracy,
      airRank: r.airRank,
    })),
    subjectProgress: Object.values(subjMap).map((s) => ({
      ...s,
      percent: s.max > 0 ? Math.round((Math.max(0, s.obtained) / s.max) * 100) : 0,
      accuracy: s.correct + s.incorrect > 0 ? Math.round((s.correct / (s.correct + s.incorrect)) * 100) : 0,
    })),
    recentResults: [...results].reverse(),
    pendingResults,
    attendanceHistory: attendance,
    homeworkStatus: homeworks,
    teacherRemarks: remarks,
    aiRecommendations: aiRecs,
    upcomingClasses: liveClasses,
    assignedTeachers: teachers.map((t) => ({
      userId: t.user.id,
      fullName: t.user.fullName,
      email: t.user.email,
      subjects: [...new Set(t.assignments.map((a) => a.subject.name))],
    })),
    announcements,
  });
}
