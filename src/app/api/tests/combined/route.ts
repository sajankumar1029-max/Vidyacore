import { NextResponse } from "next/server";
import { requireApiUser, ADMIN_ROLES } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(req: Request) {
  const { user, error } = await requireApiUser([...ADMIN_ROLES, "TEACHER"]);
  if (error) return error;

  const { searchParams } = new URL(req.url);
  const testId = searchParams.get("testId")?.trim() || "";

  const where: Record<string, unknown> = {
    ...(user.role === "SUPER_ADMIN" ? {} : { instituteId: user.instituteId }),
    ...(testId ? { OR: [{ isCombined: true }, { id: testId }] } : { isCombined: true }),
  };

  const tests = await prisma.test.findMany({
    where,
    include: {
      createdBy: { include: { user: { select: { id: true, fullName: true, avatarUrl: true } } } },
      batchLinks: { include: { batch: { select: { id: true, name: true, medium: true } } } },
      sections: {
        orderBy: { orderIndex: "asc" },
        include: {
          subject: { select: { id: true, name: true, color: true } },
          assignedTeacher: {
            include: { user: { select: { id: true, fullName: true, email: true, avatarUrl: true } } },
          },
          questions: {
            orderBy: { orderIndex: "asc" },
            include: {
              question: {
                select: {
                  id: true,
                  prompt: true,
                  imageUrl: true,
                  type: true,
                  difficulty: true,
                  medium: true,
                  numericalAnswer: true,
                  positiveMarks: true,
                  negativeMarks: true,
                  subject: { select: { id: true, name: true } },
                  chapter: { select: { id: true, name: true } },
                  options: {
                    orderBy: { orderIndex: "asc" },
                    select: { id: true, label: true, text: true, isCorrect: true },
                  },
                },
              },
            },
          },
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({
    tests,
    currentTeacherId: user.teacherId,
    isAdmin: ADMIN_ROLES.includes(user.role),
  });
}
