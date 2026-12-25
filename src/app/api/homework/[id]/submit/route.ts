import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { sendNotification } from "@/lib/audit";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireApiUser(["STUDENT"]);
  if (error) return error;
  if (!user.studentId) return NextResponse.json({ error: "Student missing" }, { status: 400 });

  const { id: homeworkId } = await context.params;
  const hw = await prisma.homework.findUnique({
    where: { id: homeworkId },
    include: { teacher: { select: { userId: true } } },
  });
  if (!hw) return NextResponse.json({ error: "Homework not found" }, { status: 404 });

  const { textAnswer = "", fileUrls = [] } = await req.json();
  const isLate = new Date() > hw.dueDate;

  const existing = await prisma.homeworkSubmission.findUnique({
    where: { homeworkId_studentId: { homeworkId, studentId: user.studentId } },
  });

  const sub = await prisma.homeworkSubmission.upsert({
    where: { homeworkId_studentId: { homeworkId, studentId: user.studentId } },
    update: {
      textAnswer,
      fileUrls,
      status: isLate ? "LATE" : "SUBMITTED",
      isLate,
      submittedAt: new Date(),
      attemptNo: (existing?.attemptNo ?? 0) + 1,
    },
    create: {
      homeworkId,
      studentId: user.studentId,
      textAnswer,
      fileUrls,
      status: isLate ? "LATE" : "SUBMITTED",
      isLate,
      submittedAt: new Date(),
    },
  });

  await sendNotification({
    userId: hw.teacher.userId,
    type: "HOMEWORK_NEW",
    title: `Answer Sheet Submitted: ${hw.title}`,
    message: `${user.fullName} uploaded their solution for evaluation.`,
    linkUrl: `/teacher/grading?submissionId=${sub.id}`,
  });

  return NextResponse.json({ submission: sub });
}
