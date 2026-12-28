import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { ApprovalStatus, ExamTrack, TestCategory } from "@prisma/client";
import { requireApiUser, isAdminRole } from "@/lib/auth";
import { mediumFilterForUser, normalizeMedium } from "@/lib/medium";
import { sortQuestionsForExam } from "@/lib/question-parser";
import { isSubjectAllowedForTrack, isTrackAllowedForTeacher } from "@/lib/exam-tracks";
import { prisma } from "@/lib/prisma";
import { writeAuditLog, sendNotification } from "@/lib/audit";

export async function GET(req: NextRequest) {
  const { user, error } = await requireApiUser();
  if (error) return error;

  const track = req.nextUrl.searchParams.get("track");
  const category = req.nextUrl.searchParams.get("category");
  const mediumParam = req.nextUrl.searchParams.get("medium");

  const where: Record<string, unknown> = {};
  if (track === "JEE") where.examTrack = { in: ["JEE_MAIN", "JEE_ADVANCED"] };
  else if (track && track !== "ALL") where.examTrack = track;
  if (category && category !== "ALL") where.category = category;
  const mf = mediumFilterForUser(user, mediumParam);
  if (mf) where.medium = mf;

  if (user.role === "STUDENT" && user.studentId) {
    const enroll = await prisma.batchEnrollment.findMany({
      where: { studentId: user.studentId, isActive: true },
      select: { batchId: true },
    });
    const batchIds = enroll.map((e) => e.batchId);
    where.approvalStatus = "PUBLISHED";
    where.OR = [{ isAllIndia: true }, { batchLinks: { some: { batchId: { in: batchIds } } } }];
  }

  const tests = await prisma.test.findMany({
    where,
    include: {
      testSeries: { select: { title: true } },
      createdBy: { include: { user: { select: { fullName: true } } } },
      batchLinks: { include: { batch: { select: { id: true, name: true, medium: true } } } },
      sections: {
        include: {
          _count: { select: { questions: true } },
          subject: { select: { id: true, name: true } },
          assignedTeacher: { include: { user: { select: { fullName: true } } } },
        },
        orderBy: { orderIndex: "asc" },
      },
      _count: { select: { attempts: true } },
      ...(user.studentId
        ? {
            attempts: {
              where: { studentId: user.studentId },
              select: { id: true, status: true, result: { select: { totalMarks: true, maxMarks: true, percentage: true, airRank: true, batchRank: true, accuracy: true } } },
            },
          }
        : {}),
    },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ tests });
}

const sectionDraftSchema = z.object({
  name: z.string().min(2),
  subjectId: z.string().optional(),
  assignedTeacherId: z.string().optional(),
  targetQuestions: z.number().min(1).max(100).default(10),
  positiveMarks: z.number().min(0.5).max(20).default(4),
  negativeMarks: z.number().min(0).max(10).default(1),
  instructions: z.string().optional(),
});

const createTestSchema = z.object({
  title: z.string().min(3),
  description: z.string().optional(),
  instructions: z.string().optional(),
  examTrack: z.nativeEnum(ExamTrack),
  category: z.nativeEnum(TestCategory),
  medium: z.enum(["ENGLISH", "HINDI", "BILINGUAL"]).default("ENGLISH"),
  durationMinutes: z.number().min(5).max(360),
  isAllIndia: z.boolean().optional(),
  isCombined: z.boolean().optional(),
  batchIds: z.array(z.string()).default([]),
  questionIds: z.array(z.string()).default([]),
  sections: z.array(sectionDraftSchema).optional(),
  positiveMarks: z.number().min(0.5).max(20).default(4),
  negativeMarks: z.number().min(0).max(10).default(1),
  publishNow: z.boolean().optional(),
  scheduledStartAt: z.string().optional(),
  scheduledEndAt: z.string().optional(),
});

export async function POST(req: NextRequest) {
  const { user, error } = await requireApiUser(["TEACHER", "SUPER_ADMIN", "INSTITUTE_ADMIN", "ACADEMIC_COORDINATOR"]);
  if (error) return error;

  try {
    const body = await req.json();
    const parsed = createTestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid test payload" }, { status: 400 });
    }
    const d = parsed.data;
    const medium = normalizeMedium(d.medium);

    // Enforce teacher track permissions: Maths -> JEE only, Biology -> NEET only, Physics/Chemistry/Admin -> Both
    if (user.role === "TEACHER" && user.teacherId) {
      const teacherRec = await prisma.teacher.findUnique({
        where: { id: user.teacherId },
        select: {
          specialization: true,
          assignments: { select: { subject: { select: { name: true } } } },
        },
      });
      const tSubjNames = Array.from(
        new Set((teacherRec?.assignments || []).map((a) => a.subject.name))
      );
      if (!isTrackAllowedForTeacher(d.examTrack, tSubjNames, teacherRec?.specialization)) {
        return NextResponse.json(
          {
            error: `Your subject assignment does not permit creating ${d.examTrack.replace("_", " ")} tests. Mathematics teachers get JEE only, Biology teachers get NEET only, and Physics/Chemistry teachers get both.`,
          },
          { status: 403 }
        );
      }
    }

    // Mode 1: Combined Multi-Teacher Collaborative Paper (teachers add questions into their own sections)
    if (d.isCombined) {
      if (!d.sections || d.sections.length === 0) {
        return NextResponse.json({ error: "Add at least one section for a combined test paper." }, { status: 400 });
      }
      const secSubjIds = d.sections.map((s) => s.subjectId).filter((x): x is string => Boolean(x));
      if (secSubjIds.length > 0) {
        const subjs = await prisma.subject.findMany({
          where: { id: { in: secSubjIds } },
          select: { id: true, name: true },
        });
        const subjNameById = new Map(subjs.map((s) => [s.id, s.name]));
        for (const s of d.sections) {
          const sName = (s.subjectId && subjNameById.get(s.subjectId)) || s.name;
          if (!isSubjectAllowedForTrack(sName, d.examTrack)) {
            return NextResponse.json(
              {
                error: `${sName} cannot be included in a ${d.examTrack.replace("_", " ")} test. JEE tests contain Physics, Chemistry & Mathematics only; NEET tests contain Physics, Chemistry & Biology only.`,
              },
              { status: 400 }
            );
          }
        }
      } else {
        for (const s of d.sections) {
          if (!isSubjectAllowedForTrack(s.name, d.examTrack)) {
            return NextResponse.json(
              {
                error: `${s.name} cannot be included in a ${d.examTrack.replace("_", " ")} test.`,
              },
              { status: 400 }
            );
          }
        }
      }

      const startAt = d.scheduledStartAt ? new Date(d.scheduledStartAt) : new Date();
      const endAt = d.scheduledEndAt
        ? new Date(d.scheduledEndAt)
        : new Date(startAt.getTime() + d.durationMinutes * 60_000);
      if (endAt.getTime() <= startAt.getTime()) {
        return NextResponse.json(
          { error: "Exam end time must be after the exam start time." },
          { status: 400 }
        );
      }

      const test = await prisma.test.create({
        data: {
          instituteId: user.instituteId,
          createdById: user.teacherId ?? undefined,
          title: d.title,
          code: `CMB-${Date.now().toString(36).toUpperCase().slice(-6)}`,
          description: d.description,
          instructions:
            d.instructions ||
            (medium === "HINDI"
              ? `सही उत्तर के लिए +${d.positiveMarks}, गलत उत्तर के लिए -${d.negativeMarks}। परिणाम परीक्षा समाप्त होने के बाद घोषित होगा।`
              : `+${d.positiveMarks} for correct answer, -${d.negativeMarks} for incorrect MCQ. Result publishes after exam ends.`),
          examTrack: d.examTrack,
          category: d.category,
          medium,
          durationMinutes: d.durationMinutes,
          totalMarks: 0,
          isAllIndia: d.isAllIndia ?? false,
          isCombined: true,
          resultsPublished: false,
          publishResultsAt: endAt,
          showSolutions: true,
          rankingsVisible: true,
          approvalStatus: "DRAFT",
          scheduledStartAt: startAt,
          scheduledEndAt: endAt,
          batchLinks: { create: d.batchIds.map((batchId) => ({ batchId })) },
          sections: {
            create: d.sections.map((s, idx) => ({
              name: s.name,
              subjectId: s.subjectId || undefined,
              assignedTeacherId: s.assignedTeacherId || undefined,
              targetQuestions: s.targetQuestions || 10,
              status: "OPEN",
              positiveMarks: s.positiveMarks,
              negativeMarks: s.negativeMarks,
              instructions: s.instructions,
              orderIndex: idx,
            })),
          },
        },
        include: {
          sections: {
            include: {
              subject: { select: { id: true, name: true } },
              assignedTeacher: { include: { user: { select: { id: true, fullName: true } } } },
              _count: { select: { questions: true } },
            },
            orderBy: { orderIndex: "asc" },
          },
          batchLinks: { include: { batch: { select: { id: true, name: true } } } },
        },
      });

      // Notify every assigned section teacher
      const notifiedUsers = new Set<string>();
      for (const sec of test.sections) {
        const targetUserId = sec.assignedTeacher?.user?.id;
        if (targetUserId && !notifiedUsers.has(targetUserId)) {
          notifiedUsers.add(targetUserId);
          await sendNotification({
            userId: targetUserId,
            type: "TEST_ANNOUNCED",
            title: `Combined Paper Section Assigned: ${sec.name}`,
            message: `Add ${sec.targetQuestions} questions to "${test.title}" (${medium}).`,
            linkUrl: `/teacher/combined-tests?testId=${test.id}`,
          });
        }
      }

      await writeAuditLog({
        instituteId: user.instituteId,
        userId: user.id,
        action: "COMBINED_TEST_CREATED",
        entityType: "Test",
        entityId: test.id,
        details: { title: test.title, medium, sections: test.sections.length },
      });

      return NextResponse.json({ test }, { status: 201 });
    }

    // Mode 2: Standard single-step test creation
    if (!d.questionIds || d.questionIds.length === 0) {
      return NextResponse.json({ error: "Select at least one question." }, { status: 400 });
    }
    const rawQuestions = await prisma.question.findMany({
      where: { id: { in: d.questionIds } },
      include: { subject: true, options: { select: { isCorrect: true } } },
    });
    const questions = rawQuestions.filter((q) => isSubjectAllowedForTrack(q.subject.name, d.examTrack));
    if (questions.length === 0) {
      return NextResponse.json(
        {
          error: `No valid ${d.examTrack.replace("_", " ")} questions selected. (Biology is excluded from JEE; Mathematics is excluded from NEET.)`,
        },
        { status: 400 }
      );
    }

    const unansweredQs = questions
      .map((q, i) => {
        const isNum = q.type === "INTEGER" || q.type === "NUMERICAL";
        if (isNum) {
          if (q.numericalAnswer === null || !Number.isFinite(q.numericalAnswer)) return `Q${i + 1}`;
          if (q.type === "INTEGER" && !Number.isInteger(q.numericalAnswer)) return `Q${i + 1}`;
          return null;
        }
        return q.options.some((o) => o.isCorrect) ? null : `Q${i + 1}`;
      })
      .filter((x): x is string => Boolean(x));

    if (unansweredQs.length > 0 && d.publishNow) {
      return NextResponse.json(
        {
          error: `Please mark the correct answer on ${unansweredQs.join(", ")} before submitting the test for approval.`,
        },
        { status: 400 }
      );
    }

    // Group and auto-arrange questions into sections by subject (Physics -> Chemistry -> Maths / Biology)
    const sortedAll = sortQuestionsForExam(
      questions.map((q) => ({ ...q, subjectName: q.subject.name, fileName: q.prompt }))
    );
    const bySubject = new Map<string, { subjectName: string; qs: typeof sortedAll }>();
    for (const q of sortedAll) {
      const entry = bySubject.get(q.subjectId) ?? { subjectName: q.subject.name, qs: [] };
      entry.qs.push(q);
      bySubject.set(q.subjectId, entry);
    }

    const startAt = d.scheduledStartAt ? new Date(d.scheduledStartAt) : new Date();
    const endAt = d.scheduledEndAt
      ? new Date(d.scheduledEndAt)
      : new Date(startAt.getTime() + d.durationMinutes * 60_000);
    if (endAt.getTime() <= startAt.getTime()) {
      return NextResponse.json(
        { error: "Exam end time must be after the exam start time." },
        { status: 400 }
      );
    }

    const totalMarks = questions.length * d.positiveMarks;
    const canPublishDirectly = isAdminRole(user.role) && d.publishNow;
    const status: ApprovalStatus = canPublishDirectly ? "PUBLISHED" : d.publishNow ? "PENDING_APPROVAL" : "DRAFT";

    const test = await prisma.test.create({
      data: {
        instituteId: user.instituteId,
        createdById: user.teacherId ?? undefined,
        title: d.title,
        code: `VC-${Date.now().toString(36).toUpperCase().slice(-6)}`,
        description: d.description,
        instructions:
          d.instructions ||
          (medium === "HINDI"
            ? `सही उत्तर के लिए +${d.positiveMarks}, गलत MCQ के लिए -${d.negativeMarks}। परिणाम परीक्षा समाप्त होने के बाद घोषित होगा।`
            : `+${d.positiveMarks} for correct answer, -${d.negativeMarks} for incorrect MCQ. Result publishes after exam ends.`),
        examTrack: d.examTrack,
        category: d.category,
        medium,
        durationMinutes: d.durationMinutes,
        totalMarks,
        isAllIndia: d.isAllIndia ?? false,
        resultsPublished: false,
        publishResultsAt: endAt,
        showSolutions: true,
        rankingsVisible: true,
        approvalStatus: status,
        scheduledStartAt: startAt,
        scheduledEndAt: endAt,
        batchLinks: { create: d.batchIds.map((batchId) => ({ batchId })) },
        sections: {
          create: [...bySubject.entries()].map(([subjectId, grp], idx) => ({
            subjectId,
            name: `Section ${String.fromCharCode(65 + idx)} — ${grp.subjectName}`,
            positiveMarks: d.positiveMarks,
            negativeMarks: d.negativeMarks,
            orderIndex: idx,
            questions: {
              create: grp.qs.map((q, qi) => ({
                questionId: q.id,
                orderIndex: qi,
                positiveMarks: d.positiveMarks,
                negativeMarks: q.type === "INTEGER" || q.type === "NUMERICAL" ? 0 : d.negativeMarks,
              })),
            },
          })),
        },
      },
      include: { sections: true },
    });

    if (status === "PUBLISHED" && d.batchIds.length > 0) {
      const enrollments = await prisma.batchEnrollment.findMany({
        where: { batchId: { in: d.batchIds }, isActive: true },
        include: { student: { select: { userId: true } } },
      });
      await Promise.all(
        enrollments.map((e) =>
          sendNotification({
            userId: e.student.userId,
            type: "TEST_ANNOUNCED",
            title: `New Test Scheduled: ${test.title}`,
            message: `${test.durationMinutes} min · ${test.totalMarks} marks. Open CBT Exam Center to begin.`,
            linkUrl: "/student/tests",
          })
        )
      );
    }

    await writeAuditLog({
      instituteId: user.instituteId,
      userId: user.id,
      action: "TEST_CREATED",
      entityType: "Test",
      entityId: test.id,
      details: { title: test.title, status },
    });

    return NextResponse.json({ test }, { status: 201 });
  } catch (err) {
    console.error("Create test error:", err);
    return NextResponse.json({ error: "Failed to create test" }, { status: 500 });
  }
}
