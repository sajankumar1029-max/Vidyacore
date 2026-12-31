import { NextResponse } from "next/server";
import { requireApiUser, ADMIN_ROLES, isPlatformAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const { user, error } = await requireApiUser(ADMIN_ROLES);
  if (error) return error;

  const instFilter = isPlatformAdmin(user.role) ? {} : { instituteId: user.instituteId };

  const activeStudents = await prisma.user.count({ where: { ...instFilter, role: "STUDENT", isActive: true } });
  const totalTeachers = await prisma.user.count({ where: { ...instFilter, role: "TEACHER", isActive: true } });
  const totalParents = await prisma.user.count({ where: { ...instFilter, role: "PARENT", isActive: true } });
  const totalBatches = await prisma.batch.count({ where: { ...instFilter, isActive: true } });
  const totalTests = await prisma.test.count({ where: instFilter });
  const pendingTests = await prisma.test.findMany({
    where: { ...instFilter, approvalStatus: "PENDING_APPROVAL" },
    include: {
      createdBy: { include: { user: { select: { fullName: true } } } },
      institute: { select: { id: true, name: true, code: true } },
    },
    orderBy: { createdAt: "desc" },
  });
  const totalQuestions = await prisma.question.count();
  const totalHomeworks = await prisma.homework.count();
  const pendingCorrections = await prisma.homeworkSubmission.count({ where: { status: { in: ["SUBMITTED", "LATE"] } } });
  const liveClasses = await prisma.liveClass.count({ where: { status: { in: ["LIVE", "SCHEDULED"] } } });
  const allResults = await prisma.testResult.findMany({
    include: {
      student: {
        include: {
          user: { select: { fullName: true, instituteId: true } },
          enrollments: { include: { batch: { select: { name: true } } } },
        },
      },
      test: { select: { title: true } },
    },
    orderBy: { totalMarks: "desc" },
  });
  const batches = await prisma.batch.findMany({
    where: instFilter,
    include: {
      course: { select: { name: true, examTrack: true } },
      _count: { select: { enrollments: true, teacherAssignments: true } },
    },
  });
  const attendance = await prisma.attendance.findMany({ take: 200 });
  const subscriptions = await prisma.subscription.findMany({ include: { plan: true, institute: { select: { name: true } } } });
  const payments = await prisma.payment.findMany({ orderBy: { createdAt: "desc" }, take: 10 });
  const auditLogs = await prisma.auditLog.findMany({
    include: { user: { select: { fullName: true, role: true } } },
    orderBy: { createdAt: "desc" },
    take: 15,
  });
  const institutes = await prisma.institute.findMany({ select: { id: true, name: true, code: true, storageUsedMb: true, storageLimitMb: true, maxStudents: true } });

  const avgMarks =
    allResults.length > 0 ? Math.round((allResults.reduce((s, r) => s + r.percentage, 0) / allResults.length) * 10) / 10 : 0;
  const avgAccuracy =
    allResults.length > 0 ? Math.round((allResults.reduce((s, r) => s + r.accuracy, 0) / allResults.length) * 10) / 10 : 0;
  const attPresent = attendance.filter((a) => a.status === "PRESENT" || a.status === "LATE").length;
  const attPct = attendance.length > 0 ? Math.round((attPresent / attendance.length) * 100) : 100;

  // Batch performance breakdown
  const batchPerfMap = new Map<string, { batch: string; sumPct: number; sumAcc: number; count: number }>();
  for (const r of allResults) {
    const bName = r.student.enrollments[0]?.batch.name ?? "General";
    const cur = batchPerfMap.get(bName) ?? { batch: bName, sumPct: 0, sumAcc: 0, count: 0 };
    cur.sumPct += r.percentage;
    cur.sumAcc += r.accuracy;
    cur.count++;
    batchPerfMap.set(bName, cur);
  }
  const batchPerformance = [...batchPerfMap.values()].map((b) => ({
    batch: b.batch,
    avgPercent: Math.round((b.sumPct / b.count) * 10) / 10,
    avgAccuracy: Math.round((b.sumAcc / b.count) * 10) / 10,
    attempts: b.count,
  }));

  const revenueTotal = payments.filter((p) => p.status === "COMPLETED").reduce((s, p) => s + p.amount, 0);

  return NextResponse.json({
    kpis: {
      activeStudents,
      totalTeachers,
      totalParents,
      totalBatches,
      totalTests,
      pendingApprovals: pendingTests.length,
      totalQuestions,
      totalHomeworks,
      pendingCorrections,
      liveClasses,
      averagePercent: avgMarks,
      averageAccuracy: avgAccuracy,
      attendancePercentage: attPct,
      totalRevenueInr: revenueTotal,
    },
    pendingTests,
    batchPerformance,
    batches,
    topPerformers: allResults.slice(0, 5).map((r) => ({
      studentName: r.student.user.fullName,
      batchName: r.student.enrollments[0]?.batch.name ?? "—",
      testTitle: r.test.title,
      score: r.totalMarks,
      maxMarks: r.maxMarks,
      percentage: r.percentage,
      airRank: r.airRank,
    })),
    atRiskStudents: allResults
      .filter((r) => r.percentage < 55)
      .slice(0, 5)
      .map((r) => ({
        studentName: r.student.user.fullName,
        batchName: r.student.enrollments[0]?.batch.name ?? "—",
        percentage: r.percentage,
        accuracy: r.accuracy,
      })),
    subscriptions,
    payments,
    institutes,
    auditLogs,
  });
}
