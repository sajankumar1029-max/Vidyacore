import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { ApprovalStatus, ExamTrack, TestCategory } from "@prisma/client";
import { requireApiUser, isAdminRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { writeAuditLog, sendNotification } from "@/lib/audit";

export async function GET(req: NextRequest) {
  const { user, error } = await requireApiUser();
  if (error) return error;

  const track = req.nextUrl.searchParams.get("track");
  const category = req.nextUrl.searchParams.get("category");

  const where: Record<string, unknown> = {};
  if (track && track !== "ALL") where.examTrack = track;
  if (category && category !== "ALL") where.category = category;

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
      batchLinks: { include: { batch: { select: { id: true, name: true } } } },
      sections: { include: { _count: { select: { questions: true } }, subject: { select: { name: true } } }, orderBy: { orderIndex: "asc" } },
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

const createTestSchema = z.object({
  title: z.string().min(3),
  description: z.string().optional(),
  instructions: z.string().optional(),
  examTrack: z.nativeEnum(ExamTrack),
  category: z.nativeEnum(TestCategory),
  durationMinutes: z.number().min(5).max(360),
  isAllIndia: z.boolean().optional(),
  batchIds: z.array(z.string()).default([]),
  questionIds: z.array(z.string()).min(1),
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
    const questions = await prisma.question.findMany({
      where: { id: { in: d.questionIds } },
      include: { subject: true },
    });
    if (questions.length === 0) {
      return NextResponse.json({ error: "No valid questions selected." }, { status: 400 });
    }

    // Group questions into sections by subject
    const bySubject = new Map<string, { subjectName: string; qs: typeof questions }>();
    for (const q of questions) {
      const entry = bySubject.get(q.subjectId) ?? { subjectName: q.subject.name, qs: [] };
      entry.qs.push(q);
      bySubject.set(q.subjectId, entry);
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
        instructions: d.instructions || `+${d.positiveMarks} for correct answer, -${d.negativeMarks} for incorrect MCQ.`,
        examTrack: d.examTrack,
        category: d.category,
        durationMinutes: d.durationMinutes,
        totalMarks,
        isAllIndia: d.isAllIndia ?? false,
        resultsPublished: true,
        showSolutions: true,
        rankingsVisible: true,
        approvalStatus: status,
        scheduledStartAt: d.scheduledStartAt ? new Date(d.scheduledStartAt) : new Date(),
        scheduledEndAt: d.scheduledEndAt ? new Date(d.scheduledEndAt) : new Date(Date.now() + 14 * 86400000),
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
