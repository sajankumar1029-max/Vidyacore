import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireApiUser(["STUDENT"]);
  if (error) return error;
  if (!user.studentId) return NextResponse.json({ error: "Student profile missing" }, { status: 400 });

  const { id: questionId } = await context.params;
  const existing = await prisma.questionBookmark.findUnique({
    where: { studentId_questionId: { studentId: user.studentId, questionId } },
  });

  if (existing) {
    await prisma.questionBookmark.delete({ where: { id: existing.id } });
    return NextResponse.json({ bookmarked: false });
  }
  await prisma.questionBookmark.create({
    data: { studentId: user.studentId, questionId },
  });
  return NextResponse.json({ bookmarked: true });
}
