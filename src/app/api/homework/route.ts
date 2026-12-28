import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { HomeworkType } from "@prisma/client";
import { requireApiUser } from "@/lib/auth";
import { mediumFilterForUser, normalizeMedium } from "@/lib/medium";
import { prisma } from "@/lib/prisma";
import { sendNotification } from "@/lib/audit";

export async function GET(req: NextRequest) {
  const { user, error } = await requireApiUser();
  if (error) return error;

  let where: Record<string, unknown> = {};
  const mf = mediumFilterForUser(user, req.nextUrl.searchParams.get("medium"));
  if (mf) where.medium = mf;
  if (user.role === "STUDENT" && user.studentId) {
    const enrolls = await prisma.batchEnrollment.findMany({
      where: { studentId: user.studentId, isActive: true },
      select: { batchId: true },
    });
    const batchIds = enrolls.map((e) => e.batchId);
    where.OR = [{ batchId: { in: batchIds } }, { targets: { some: { studentId: user.studentId } } }];
  } else if (user.role === "TEACHER" && user.teacherId) {
    where.teacherId = user.teacherId;
  }

  const homeworks = await prisma.homework.findMany({
    where,
    include: {
      subject: { select: { id: true, name: true, color: true } },
      chapter: { select: { id: true, name: true } },
      batch: { select: { id: true, name: true, medium: true } },
      teacher: { include: { user: { select: { fullName: true } } } },
      questions: { orderBy: { orderIndex: "asc" } },
      submissions: user.studentId
        ? {
            where: { studentId: user.studentId },
            include: { corrections: { orderBy: { version: "desc" }, take: 1 } },
          }
        : {
            include: {
              student: { include: { user: { select: { fullName: true } } } },
              corrections: { orderBy: { version: "desc" }, take: 1 },
            },
            orderBy: { submittedAt: "desc" },
          },
    },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ homeworks });
}

const createHwSchema = z.object({
  title: z.string().min(3),
  description: z.string().min(5),
  instructions: z.string().optional(),
  batchId: z.string().optional(),
  subjectId: z.string(),
  chapterId: z.string().optional(),
  homeworkType: z.nativeEnum(HomeworkType).default("DESCRIPTIVE"),
  medium: z.enum(["ENGLISH", "HINDI", "BILINGUAL"]).default("ENGLISH"),
  maxMarks: z.number().min(1).max(200).default(20),
  dueDate: z.string(),
  questionPaperUrl: z.string().optional(),
  modelSolutionText: z.string().optional(),
  questions: z
    .array(z.object({ label: z.string(), prompt: z.string(), maxMarks: z.number() }))
    .optional(),
});

export async function POST(req: NextRequest) {
  const { user, error } = await requireApiUser(["TEACHER", "SUPER_ADMIN", "INSTITUTE_ADMIN", "ACADEMIC_COORDINATOR"]);
  if (error) return error;

  const parsed = createHwSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid homework" }, { status: 400 });
  }

  let teacherId = user.teacherId;
  if (!teacherId) {
    const t = await prisma.teacher.findFirst();
    teacherId = t?.id ?? null;
  }
  if (!teacherId) {
    return NextResponse.json({ error: "No teacher profile available" }, { status: 400 });
  }

  const d = parsed.data;
  const hw = await prisma.homework.create({
    data: {
      title: d.title,
      description: d.description,
      instructions: d.instructions,
      batchId: d.batchId || undefined,
      subjectId: d.subjectId,
      chapterId: d.chapterId || undefined,
      teacherId,
      homeworkType: d.homeworkType,
      medium: normalizeMedium(d.medium),
      maxMarks: d.maxMarks,
      dueDate: new Date(d.dueDate),
      questionPaperUrl: d.questionPaperUrl,
      modelSolutionText: d.modelSolutionText,
      questions: d.questions?.length
        ? { create: d.questions.map((q, i) => ({ ...q, orderIndex: i })) }
        : { create: [{ label: "Q1", prompt: d.description, maxMarks: d.maxMarks, orderIndex: 0 }] },
    },
    include: { subject: true, batch: true, questions: true },
  });

  if (d.batchId) {
    const enrolls = await prisma.batchEnrollment.findMany({
      where: { batchId: d.batchId, isActive: true },
      include: { student: { select: { userId: true } } },
    });
    await Promise.all(
      enrolls.map((e) =>
        sendNotification({
          userId: e.student.userId,
          type: "HOMEWORK_NEW",
          title: `New Homework: ${hw.title}`,
          message: `${hw.subject.name} · Due ${new Date(hw.dueDate).toLocaleDateString("en-IN")} · ${hw.maxMarks} marks`,
          linkUrl: "/student/homework",
        })
      )
    );
  }

  return NextResponse.json({ homework: hw }, { status: 201 });
}
