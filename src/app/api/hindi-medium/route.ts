import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const { user, error } = await requireApiUser();
  if (error) return error;

  const batches = await prisma.batch.findMany({
    where: { medium: { in: ["HINDI", "BILINGUAL"] } },
    include: { classLevel: { select: { name: true, level: true } }, course: { select: { name: true } } },
    orderBy: { code: "asc" },
  });

  const liveClasses = await prisma.liveClass.findMany({
    where: { medium: { in: ["HINDI", "BILINGUAL"] } },
    include: {
      batch: { select: { name: true, code: true, classLevel: { select: { level: true } } } },
      subject: { select: { name: true, color: true } },
      teacher: { include: { user: { select: { fullName: true, avatarUrl: true } } } },
    },
    orderBy: { scheduledAt: "asc" },
  });

  const tests = await prisma.test.findMany({
    where: { medium: { in: ["HINDI", "BILINGUAL"] }, approvalStatus: "PUBLISHED" },
    include: {
      sections: { include: { _count: { select: { questions: true } } } },
      ...(user.studentId
        ? {
            attempts: {
              where: { studentId: user.studentId },
              select: { id: true, status: true, result: { select: { totalMarks: true, maxMarks: true, percentage: true } } },
            },
          }
        : {}),
    },
    orderBy: { createdAt: "desc" },
  });

  const homeworks = await prisma.homework.findMany({
    where: { medium: { in: ["HINDI", "BILINGUAL"] } },
    include: {
      batch: { select: { name: true, code: true, classLevel: { select: { level: true } } } },
      subject: { select: { name: true } },
      teacher: { include: { user: { select: { fullName: true } } } },
      submissions: {
        include: { student: { include: { user: { select: { fullName: true } } } } },
        orderBy: { submittedAt: "desc" },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  const questions = await prisma.question.findMany({
    where: { medium: { in: ["HINDI", "BILINGUAL"] } },
    select: {
      id: true,
      prompt: true,
      classLabel: true,
      type: true,
      difficulty: true,
      subject: { select: { name: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 20,
  });

  return NextResponse.json({
    batches,
    liveClasses,
    tests,
    homeworks,
    questions,
  });
}
