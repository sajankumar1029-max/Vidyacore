import { NextRequest, NextResponse } from "next/server";
import { requireApiUser, ADMIN_ROLES } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { recalculateTestRankings } from "@/lib/grading";
import { writeAuditLog, sendNotification } from "@/lib/audit";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { error } = await requireApiUser();
  if (error) return error;
  const { id } = await context.params;

  const test = await prisma.test.findUnique({
    where: { id },
    include: {
      batchLinks: { include: { batch: true } },
      sections: { include: { _count: { select: { questions: true } }, subject: true }, orderBy: { orderIndex: "asc" } },
      results: {
        include: { student: { include: { user: { select: { fullName: true } } } } },
        orderBy: { totalMarks: "desc" },
      },
    },
  });

  if (!test) return NextResponse.json({ error: "Test not found" }, { status: 404 });
  return NextResponse.json({ test });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireApiUser([...ADMIN_ROLES, "TEACHER"]);
  if (error) return error;

  const { id } = await context.params;
  const body = await req.json();

  const updateData: Record<string, unknown> = {};
  if (body.approvalStatus && ADMIN_ROLES.includes(user.role)) {
    updateData.approvalStatus = body.approvalStatus;
  }
  if (typeof body.resultsPublished === "boolean") updateData.resultsPublished = body.resultsPublished;
  if (typeof body.showSolutions === "boolean") updateData.showSolutions = body.showSolutions;
  if (typeof body.rankingsVisible === "boolean") updateData.rankingsVisible = body.rankingsVisible;
  if (body.tieBreakRule) updateData.tieBreakRule = body.tieBreakRule;

  const test = await prisma.test.update({
    where: { id },
    data: updateData,
    include: { batchLinks: true },
  });

  if (body.recalculateRankings) {
    await recalculateTestRankings(id);
  }

  if (body.approvalStatus === "PUBLISHED" && test.batchLinks.length > 0) {
    const enrolls = await prisma.batchEnrollment.findMany({
      where: { batchId: { in: test.batchLinks.map((b) => b.batchId) }, isActive: true },
      include: { student: { select: { userId: true } } },
    });
    await Promise.all(
      enrolls.map((e) =>
        sendNotification({
          userId: e.student.userId,
          type: "TEST_ANNOUNCED",
          title: `Test Published: ${test.title}`,
          message: `Now open in your Test Series portal.`,
          linkUrl: "/student/tests",
        })
      )
    );
  }

  await writeAuditLog({
    instituteId: user.instituteId,
    userId: user.id,
    action: "TEST_UPDATED",
    entityType: "Test",
    entityId: id,
    details: updateData,
  });

  return NextResponse.json({ test });
}
