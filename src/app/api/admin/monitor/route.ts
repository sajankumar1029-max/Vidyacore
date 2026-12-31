import { NextRequest, NextResponse } from "next/server";
import { ADMIN_ROLES, isPlatformAdmin, requireApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(req: NextRequest) {
  const { user, error } = await requireApiUser(ADMIN_ROLES);
  if (error) return error;

  try {
    const requestedInstId = req.nextUrl.searchParams.get("instituteId") || "ALL";
    const platformScope = isPlatformAdmin(user.role);

    const instituteWhere = platformScope
      ? {}
      : { id: user.instituteId };

    const activeFilterInstId = platformScope
      ? requestedInstId !== "ALL"
        ? requestedInstId
        : null
      : user.instituteId;

    const allInstitutes = await prisma.institute.findMany({
      where: instituteWhere,
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        code: true,
        city: true,
        state: true,
        isActive: true,
        settings: true,
      },
    });

    const targetInstIds = activeFilterInstId
      ? [activeFilterInstId]
      : allInstitutes.map((i) => i.id);

    if (targetInstIds.length === 0) {
      return NextResponse.json({
        role: user.role,
        isSuperAdmin: user.role === "SUPER_ADMIN",
        isPlatformAdmin: platformScope,
        schoolsList: allInstitutes,
        kpis: {
          totalSchools: 0,
          activeTeachers: 0,
          pendingTeachers: 0,
          activeStudents: 0,
          pendingCbts: 0,
          publishedCbts: 0,
          avgScorePct: 0,
          avgAttendancePct: 0,
          liveClassesConducted: 0,
        },
        schoolSummaries: [],
        teacherRecords: [],
        studentRecords: [],
        cbtQueue: [],
      });
    }

    const [
      teachers,
      students,
      tests,
      liveClasses,
      attendanceRows,
      schoolInfoLogs,
    ] = await Promise.all([
      prisma.teacher.findMany({
        where: { user: { instituteId: { in: targetInstIds } } },
        include: {
          user: {
            select: {
              id: true,
              fullName: true,
              email: true,
              phone: true,
              isActive: true,
              instituteId: true,
              lastLoginAt: true,
              institute: { select: { id: true, name: true, code: true } },
            },
          },
          _count: {
            select: {
              questionsCreated: true,
              testsCreated: true,
              homeworksCreated: true,
              corrections: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.student.findMany({
        where: { user: { instituteId: { in: targetInstIds } } },
        include: {
          user: {
            select: {
              id: true,
              fullName: true,
              email: true,
              phone: true,
              isActive: true,
              instituteId: true,
              institute: { select: { id: true, name: true, code: true } },
            },
          },
          classLevel: { select: { name: true } },
          enrollments: {
            where: { isActive: true },
            take: 1,
            include: { batch: { select: { name: true } } },
          },
          testResults: {
            select: { percentage: true, accuracy: true, airRank: true },
          },
          _count: {
            select: {
              homeworkSubmissions: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.test.findMany({
        where: { instituteId: { in: targetInstIds } },
        include: {
          institute: { select: { id: true, name: true, code: true } },
          createdBy: { include: { user: { select: { fullName: true } } } },
          sections: { select: { _count: { select: { questions: true } } } },
          _count: { select: { attempts: true } },
        },
        orderBy: [{ createdAt: "desc" }],
      }),
      prisma.liveClass.findMany({
        where: { batch: { instituteId: { in: targetInstIds } } },
        select: {
          id: true,
          teacherId: true,
          scheduledAt: true,
          durationMin: true,
          teacherJoinedAt: true,
          actualDurationMin: true,
          status: true,
          batch: { select: { instituteId: true } },
        },
      }),
      prisma.attendance.findMany({
        where: {
          studentId: { not: null },
          batch: { instituteId: { in: targetInstIds } },
        },
        select: {
          studentId: true,
          status: true,
          batch: { select: { instituteId: true } },
        },
      }),
      prisma.auditLog.findMany({
        where: {
          action: "STUDENT_SCHOOL_INFO",
          instituteId: { in: targetInstIds },
        },
        select: {
          entityId: true,
          details: true,
        },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    // Map studentId -> self-reported school name entered during registration
    const reportedSchoolByStudent = new Map<string, string>();
    for (const log of schoolInfoLogs) {
      if (!log.entityId || reportedSchoolByStudent.has(log.entityId)) continue;
      const d = log.details as Record<string, unknown> | null;
      if (d && typeof d.schoolName === "string" && d.schoolName.trim()) {
        reportedSchoolByStudent.set(log.entityId, d.schoolName.trim());
      }
    }

    // Teacher live-class metrics
    const teacherClassStats = new Map<
      string,
      { scheduled: number; conducted: number; late: number; totalMin: number }
    >();
    for (const lc of liveClasses) {
      const cur = teacherClassStats.get(lc.teacherId) ?? {
        scheduled: 0,
        conducted: 0,
        late: 0,
        totalMin: 0,
      };
      cur.scheduled++;
      if (lc.teacherJoinedAt) {
        cur.conducted++;
        cur.totalMin += lc.actualDurationMin ?? 0;
        const lateMin =
          (new Date(lc.teacherJoinedAt).getTime() - new Date(lc.scheduledAt).getTime()) /
          60000;
        if (lateMin > 5) cur.late++;
      }
      teacherClassStats.set(lc.teacherId, cur);
    }

    // Student attendance metrics
    const studentAttStats = new Map<string, { present: number; total: number }>();
    for (const a of attendanceRows) {
      if (!a.studentId) continue;
      const cur = studentAttStats.get(a.studentId) ?? { present: 0, total: 0 };
      cur.total++;
      if (a.status === "PRESENT" || a.status === "LATE") cur.present++;
      studentAttStats.set(a.studentId, cur);
    }

    const teacherRecords = teachers.map((t) => {
      const cs = teacherClassStats.get(t.id) ?? {
        scheduled: 0,
        conducted: 0,
        late: 0,
        totalMin: 0,
      };
      return {
        id: t.id,
        userId: t.user.id,
        fullName: t.user.fullName,
        email: t.user.email,
        phone: t.user.phone,
        employeeCode: t.employeeCode,
        specialization: t.specialization || "Faculty",
        isActive: t.user.isActive,
        lastLoginAt: t.user.lastLoginAt,
        instituteId: t.user.institute.id,
        instituteName: t.user.institute.name,
        instituteCode: t.user.institute.code,
        classesScheduled: cs.scheduled,
        classesConducted: cs.conducted,
        onTimePct:
          cs.conducted > 0
            ? Math.round(((cs.conducted - cs.late) / cs.conducted) * 100)
            : 100,
        hoursTaught: Math.round((cs.totalMin / 60) * 10) / 10,
        questionsCreated: t._count.questionsCreated,
        testsCreated: t._count.testsCreated,
        homeworksCreated: t._count.homeworksCreated,
        correctionsDone: t._count.corrections,
      };
    });

    const studentRecords = students.map((s) => {
      const resCount = s.testResults.length;
      const avgPct =
        resCount > 0
          ? Math.round(
              (s.testResults.reduce((acc, r) => acc + r.percentage, 0) / resCount) * 10
            ) / 10
          : 0;
      const avgAcc =
        resCount > 0
          ? Math.round(
              (s.testResults.reduce((acc, r) => acc + r.accuracy, 0) / resCount) * 10
            ) / 10
          : 0;
      const ranks = s.testResults
        .map((r) => r.airRank)
        .filter((x): x is number => typeof x === "number" && x > 0);
      const bestAir = ranks.length > 0 ? Math.min(...ranks) : null;
      const att = studentAttStats.get(s.id) ?? { present: 0, total: 0 };
      const reportedSchool = reportedSchoolByStudent.get(s.id) || null;
      return {
        id: s.id,
        userId: s.user.id,
        fullName: s.user.fullName,
        email: s.user.email,
        rollNumber: s.rollNumber,
        targetExam: s.targetExam,
        medium: s.medium,
        isActive: s.user.isActive,
        classLabel: s.classLevel?.name || s.enrollments[0]?.batch.name || "Unassigned",
        batchName: s.enrollments[0]?.batch.name || "—",
        instituteId: s.user.institute.id,
        instituteName: s.user.institute.name,
        instituteCode: s.user.institute.code,
        reportedSchoolName: reportedSchool,
        testsTaken: resCount,
        avgScorePct: avgPct,
        avgAccuracyPct: avgAcc,
        bestAir,
        homeworksSubmitted: s._count.homeworkSubmissions,
        attendancePct: att.total > 0 ? Math.round((att.present / att.total) * 100) : 0,
        attendanceRecords: att.total,
      };
    });

    const cbtQueue = [...tests]
      .sort((a, b) => {
        const order: Record<string, number> = {
          PENDING_APPROVAL: 0,
          DRAFT: 1,
          REJECTED: 2,
          APPROVED: 3,
          PUBLISHED: 4,
          ARCHIVED: 5,
        };
        return (order[a.approvalStatus] ?? 9) - (order[b.approvalStatus] ?? 9);
      })
      .map((t) => ({
        id: t.id,
        title: t.title,
        code: t.code,
        examTrack: t.examTrack,
        medium: t.medium,
        durationMinutes: t.durationMinutes,
        totalMarks: t.totalMarks,
        approvalStatus: t.approvalStatus,
        createdByName: t.createdBy?.user.fullName || "Admin",
        instituteId: t.institute.id,
        instituteName: t.institute.name,
        instituteCode: t.institute.code,
        questionCount: t.sections.reduce((acc, s) => acc + s._count.questions, 0),
        attemptsCount: t._count.attempts,
        createdAt: t.createdAt,
      }));

    // School-wise rollup summaries
    const filteredInstitutes = allInstitutes.filter((i) =>
      targetInstIds.includes(i.id)
    );
    const schoolSummaries = filteredInstitutes.map((inst) => {
      const sTeachers = teacherRecords.filter((t) => t.instituteId === inst.id);
      const sStudents = studentRecords.filter((s) => s.instituteId === inst.id);
      const sTests = cbtQueue.filter((t) => t.instituteId === inst.id);
      const sLive = liveClasses.filter((lc) => lc.batch.instituteId === inst.id);
      const sAtt = attendanceRows.filter((a) => a.batch.instituteId === inst.id);
      const sAttPresent = sAtt.filter(
        (a) => a.status === "PRESENT" || a.status === "LATE"
      ).length;
      const scoredStudents = sStudents.filter((s) => s.testsTaken > 0);
      const avgScorePct =
        scoredStudents.length > 0
          ? Math.round(
              (scoredStudents.reduce((acc, s) => acc + s.avgScorePct, 0) /
                scoredStudents.length) *
                10
            ) / 10
          : 0;
      const settingsObj =
        inst.settings && typeof inst.settings === "object" && !Array.isArray(inst.settings)
          ? (inst.settings as Record<string, unknown>)
          : {};

      return {
        id: inst.id,
        name: inst.name,
        code: inst.code,
        city: inst.city,
        state: inst.state,
        isActive: inst.isActive,
        approvalStatus: String(
          settingsObj.approvalStatus || (inst.isActive ? "APPROVED" : "PENDING_APPROVAL")
        ),
        activeTeachers: sTeachers.filter((t) => t.isActive).length,
        pendingTeachers: sTeachers.filter((t) => !t.isActive).length,
        activeStudents: sStudents.filter((s) => s.isActive).length,
        pendingCbts: sTests.filter((t) => t.approvalStatus === "PENDING_APPROVAL").length,
        publishedCbts: sTests.filter((t) => t.approvalStatus === "PUBLISHED").length,
        liveConducted: sLive.filter((lc) => lc.teacherJoinedAt).length,
        hoursTaught:
          Math.round(
            (sLive.reduce((acc, lc) => acc + (lc.actualDurationMin ?? 0), 0) / 60) * 10
          ) / 10,
        avgScorePct,
        attendancePct:
          sAtt.length > 0 ? Math.round((sAttPresent / sAtt.length) * 100) : 0,
      };
    });

    const scoredAll = studentRecords.filter((s) => s.testsTaken > 0);
    const totalAttPresent = attendanceRows.filter(
      (a) => a.status === "PRESENT" || a.status === "LATE"
    ).length;

    return NextResponse.json({
      role: user.role,
      isSuperAdmin: user.role === "SUPER_ADMIN",
      isPlatformAdmin: platformScope,
      schoolsList: allInstitutes.map((i) => ({
        id: i.id,
        name: i.name,
        code: i.code,
        isActive: i.isActive,
      })),
      kpis: {
        totalSchools: schoolSummaries.length,
        activeTeachers: teacherRecords.filter((t) => t.isActive).length,
        pendingTeachers: teacherRecords.filter((t) => !t.isActive).length,
        activeStudents: studentRecords.filter((s) => s.isActive).length,
        pendingCbts: cbtQueue.filter((t) => t.approvalStatus === "PENDING_APPROVAL").length,
        publishedCbts: cbtQueue.filter((t) => t.approvalStatus === "PUBLISHED").length,
        avgScorePct:
          scoredAll.length > 0
            ? Math.round(
                (scoredAll.reduce((acc, s) => acc + s.avgScorePct, 0) / scoredAll.length) *
                  10
              ) / 10
            : 0,
        avgAttendancePct:
          attendanceRows.length > 0
            ? Math.round((totalAttPresent / attendanceRows.length) * 100)
            : 0,
        liveClassesConducted: liveClasses.filter((lc) => lc.teacherJoinedAt).length,
      },
      schoolSummaries,
      teacherRecords,
      studentRecords,
      cbtQueue,
    });
  } catch (err) {
    console.error("Admin monitor GET error:", err);
    return NextResponse.json(
      { error: "Failed to load school-wise monitoring data." },
      { status: 500 }
    );
  }
}
