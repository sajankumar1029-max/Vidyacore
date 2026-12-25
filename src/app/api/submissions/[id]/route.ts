import { NextRequest, NextResponse } from "next/server";
import { requireApiUser, canAccessStudent } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireApiUser();
  if (error) return error;

  const { id } = await context.params;
  const sub = await prisma.homeworkSubmission.findUnique({
    where: { id },
    include: {
      student: { include: { user: { select: { fullName: true } } } },
      homework: {
        include: {
          subject: { select: { name: true, color: true } },
          batch: { select: { name: true } },
          chapter: { select: { name: true } },
          questions: { orderBy: { orderIndex: "asc" } },
        },
      },
      corrections: {
        include: { teacher: { include: { user: { select: { fullName: true } } } } },
        orderBy: { version: "desc" },
      },
      feedbacks: { orderBy: { createdAt: "desc" } },
    },
  });

  if (!sub) return NextResponse.json({ error: "Submission not found" }, { status: 404 });

  if (user.role === "STUDENT" || user.role === "PARENT") {
    const ok = await canAccessStudent(user, sub.studentId);
    if (!ok) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  return NextResponse.json({ submission: sub });
}
