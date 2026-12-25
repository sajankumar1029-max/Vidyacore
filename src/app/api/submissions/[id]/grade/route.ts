import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { requireApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { notifyStudentAndParents, writeAuditLog } from "@/lib/audit";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireApiUser(["TEACHER", "SUPER_ADMIN", "INSTITUTE_ADMIN", "ACADEMIC_COORDINATOR"]);
  if (error) return error;

  const { id: submissionId } = await context.params;
  const sub = await prisma.homeworkSubmission.findUnique({
    where: { id: submissionId },
    include: {
      homework: { select: { title: true, maxMarks: true, teacherId: true } },
      corrections: { select: { version: true }, orderBy: { version: "desc" }, take: 1 },
    },
  });
  if (!sub) return NextResponse.json({ error: "Submission not found" }, { status: 404 });

  const body = await req.json();
  const questionMarks: Array<{ label: string; maxMarks: number; awarded: number; comment?: string }> =
    Array.isArray(body.questionMarks) ? body.questionMarks : [];
  const computedTotal =
    questionMarks.length > 0
      ? questionMarks.reduce((acc, q) => acc + (Number(q.awarded) || 0), 0)
      : Number(body.totalMarks) || 0;
  const finalTotal = Math.max(0, Math.min(sub.homework.maxMarks, computedTotal));
  const resubmitAsked = !!body.resubmitAsked;
  const nextVersion = (sub.corrections[0]?.version ?? 0) + 1;

  const teacherId = user.teacherId ?? sub.homework.teacherId;

  const correction = await prisma.homeworkCorrection.create({
    data: {
      submissionId,
      teacherId,
      version: nextVersion,
      annotationsJson: (body.annotations ?? []) as Prisma.InputJsonValue,
      questionMarks: questionMarks as Prisma.InputJsonValue,
      totalMarks: finalTotal,
      maxMarks: sub.homework.maxMarks,
      generalFeedback: body.generalFeedback || "",
      resubmitAsked,
      returnedToStudent: true,
    },
  });

  await prisma.homeworkSubmission.update({
    where: { id: submissionId },
    data: {
      status: resubmitAsked ? "RESUBMIT_REQUESTED" : "EVALUATED",
      marksAwarded: finalTotal,
    },
  });

  await notifyStudentAndParents({
    studentId: sub.studentId,
    type: "HOMEWORK_CORRECTED",
    title: resubmitAsked ? `Resubmission Requested: ${sub.homework.title}` : `Homework Evaluated: ${sub.homework.title}`,
    message: `Marks awarded: ${finalTotal}/${sub.homework.maxMarks}. ${body.generalFeedback || "Open to view annotated answer sheet."}`,
    studentLink: `/student/homework?submissionId=${submissionId}`,
    parentLink: "/parent",
  });

  await writeAuditLog({
    instituteId: user.instituteId,
    userId: user.id,
    action: "HOMEWORK_GRADED",
    entityType: "HomeworkSubmission",
    entityId: submissionId,
    details: { totalMarks: finalTotal, version: nextVersion, resubmitAsked },
  });

  return NextResponse.json({ correction, totalMarks: finalTotal });
}
