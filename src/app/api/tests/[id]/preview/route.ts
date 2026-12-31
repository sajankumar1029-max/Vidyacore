import { NextRequest, NextResponse } from "next/server";
import { requireApiUser, ADMIN_ROLES } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/**
 * Read-only CBT exam preview for teachers and admins (institute-scoped).
 * Returns the full ordered question paper, options, answer keys, and solutions
 * without creating any student TestAttempt.
 */
export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireApiUser([...ADMIN_ROLES, "TEACHER"]);
  if (error) return error;

  const { id } = await context.params;
  if (!id) {
    return NextResponse.json({ error: "Missing test ID." }, { status: 400 });
  }

  const test = await prisma.test.findFirst({
    where: { id, instituteId: user.instituteId },
    include: {
      batchLinks: {
        include: {
          batch: { select: { id: true, name: true, medium: true } },
        },
      },
      createdBy: {
        include: {
          user: { select: { fullName: true } },
        },
      },
      sections: {
        orderBy: { orderIndex: "asc" },
        include: {
          subject: { select: { id: true, name: true, color: true } },
          assignedTeacher: {
            include: { user: { select: { fullName: true } } },
          },
          questions: {
            orderBy: { orderIndex: "asc" },
            include: {
              question: {
                include: {
                  subject: { select: { id: true, name: true, color: true } },
                  chapter: { select: { id: true, name: true, classLabel: true } },
                  topic: { select: { id: true, name: true, subtopic: true } },
                  options: {
                    orderBy: { orderIndex: "asc" },
                    select: {
                      id: true,
                      label: true,
                      text: true,
                      isCorrect: true,
                    },
                  },
                  solution: {
                    select: {
                      solutionText: true,
                      keyConcept: true,
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  });

  if (!test) {
    return NextResponse.json({ error: "Test not found." }, { status: 404 });
  }

  return NextResponse.json({ test });
}
