import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const { user, error } = await requireApiUser(["TEACHER", "SUPER_ADMIN", "INSTITUTE_ADMIN", "ACADEMIC_COORDINATOR"]);
  if (error) return error;

  const teacher = user.teacherId
    ? await prisma.teacher.findUnique({
        where: { id: user.teacherId },
        include: {
          user: { select: { fullName: true, email: true } },
          assignments: {
            include: {
              batch: { include: { _count: { select: { enrollments: true } }, course: true } },
              subject: true,
            },
          },
        },
      })
    : await prisma.teacher.findFirst({
        include: {
          user: { select: { fullName: true, email: true } },
          assignments: {
            include: {
              batch: { include: { _count: { select: { enrollments: true } }, course: true } },
              subject: true,
            },
          },
        },
      });

  if (!teacher) {
    return NextResponse.json({ error: "Teacher profile not found" }, { status: 404 });
  }

  const batchIds = [...new Set(teacher.assignments.map((a) => a.batchId))];
  const subjectIds = [...new Set(teacher.assignments.map((a) => a.subjectId))];

  const [students, pendingSubmissions, liveClasses, tests, homeworks, attendanceToday] =
    await Promise.all([
      prisma.student.findMany({
        where: { enrollments: { some: { batchId: { in: batchIds }, isActive: true } } },
        include: {
          user: { select: { fullName: true, email: true } },
          enrollments: { include: { batch: { select: { name: true } } } },
          testResults: { orderBy: { evaluatedAt: "desc" }, take: 3 },
          homeworkSubmissions: true,
          attendance: { take: 15, orderBy: { date: "desc" } },
        },
      }),
      prisma.homeworkSubmission.findMany({
        where: {
          homework: { teacherId: teacher.id },
          status: { in: ["SUBMITTED", "LATE"] },
        },
        include: {
          homework: { include: { subject: { select: { name: true } }, batch: { select: { name: true } } } },
          student: { include: { user: { select: { fullName: true } } } },
        },
        orderBy: { submittedAt: "asc" },
      }),
      prisma.liveClass.findMany({
        where: { teacherId: teacher.id },
        include: {
          batch: { select: { name: true } },
          subject: { select: { name: true, color: true } },
        },
        orderBy: { scheduledAt: "asc" },
        take: 6,
      }),
      prisma.test.findMany({
        where: { OR: [{ createdById: teacher.id }, { batchLinks: { some: { batchId: { in: batchIds } } } }] },
        include: {
          _count: { select: { attempts: true, sections: true } },
          results: { select: { percentage: true, accuracy: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 8,
      }),
      prisma.homework.findMany({
        where: { teacherId: teacher.id },
        include: {
          subject: { select: { name: true } },
          batch: { select: { name: true } },
          _count: { select: { submissions: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 6,
      }),
      prisma.attendance.findMany({
        where: { batchId: { in: batchIds } },
        take: 100,
        orderBy: { date: "desc" },
      }),
    ]);

  const present = attendanceToday.filter((a) => a.status === "PRESENT" || a.status === "LATE").length;
  const attRate = attendanceToday.length > 0 ? Math.round((present / attendanceToday.length) * 100) : 100;

  const studentSummary = students.map((st) => {
    const avgPct =
      st.testResults.length > 0
        ? Math.round((st.testResults.reduce((s, r) => s + r.percentage, 0) / st.testResults.length) * 10) / 10
        : 0;
    const avgAcc =
      st.testResults.length > 0
        ? Math.round((st.testResults.reduce((s, r) => s + r.accuracy, 0) / st.testResults.length) * 10) / 10
        : 0;
    const pres = st.attendance.filter((a) => a.status === "PRESENT" || a.status === "LATE").length;
    const attPct = st.attendance.length > 0 ? Math.round((pres / st.attendance.length) * 100) : 100;
    return {
      id: st.id,
      fullName: st.user.fullName,
      rollNumber: st.rollNumber,
      batchName: st.enrollments[0]?.batch.name ?? "—",
      avgPercent: avgPct,
      avgAccuracy: avgAcc,
      attendancePct: attPct,
      needsAttention: (st.testResults.length > 0 && avgPct < 55) || attPct < 75,
      airRank: st.testResults[0]?.airRank ?? null,
    };
  });

  return NextResponse.json({
    teacher: {
      id: teacher.id,
      fullName: teacher.user.fullName,
      employeeCode: teacher.employeeCode,
      qualification: teacher.qualification,
      specialization: teacher.specialization,
    },
    kpis: {
      assignedStudents: students.length,
      assignedBatches: batchIds.length,
      assignedSubjects: subjectIds.length,
      pendingCorrections: pendingSubmissions.length,
      upcomingClasses: liveClasses.filter((c) => c.status !== "ENDED").length,
      attendanceSummary: attRate,
    },
    batches: teacher.assignments.map((a) => ({
      batchId: a.batchId,
      batchName: a.batch.name,
      courseName: a.batch.course.name,
      subjectId: a.subjectId,
      subjectName: a.subject.name,
      subjectColor: a.subject.color,
      studentCount: a.batch._count.enrollments,
    })),
    pendingSubmissions,
    liveClasses,
    tests,
    homeworks,
    students: studentSummary,
  });
}
