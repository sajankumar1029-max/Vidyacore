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

  const isAdmin = ADMIN_ROLES.includes(user.role);
  const updateData: Record<string, unknown> = {};

  if (body.approvalStatus === "PENDING_APPROVAL" || body.approvalStatus === "PUBLISHED" || body.approvalStatus === "DRAFT" || body.approvalStatus === "REJECTED") {
    if (body.approvalStatus === "PUBLISHED" && !isAdmin) {
      return NextResponse.json(
        { error: "Only admins can publish tests directly. Teachers can submit for approval." },
        { status: 403 }
      );
    }

    if (body.approvalStatus === "PENDING_APPROVAL" || body.approvalStatus === "PUBLISHED") {
      const targetTest = await prisma.test.findUnique({
        where: { id },
        include: {
          sections: {
            orderBy: { orderIndex: "asc" },
            include: {
              questions: {
                orderBy: { orderIndex: "asc" },
                include: {
                  question: {
                    select: {
                      type: true,
                      numericalAnswer: true,
                      options: { select: { isCorrect: true } },
                    },
                  },
                },
              },
            },
          },
        },
      });
      if (!targetTest) return NextResponse.json({ error: "Test not found" }, { status: 404 });

      if (!isAdmin) {
        const isCreator = !!user.teacherId && targetTest.createdById === user.teacherId;
        const isAssigned = !!user.teacherId && targetTest.sections.some((s) => s.assignedTeacherId === user.teacherId);
        if (!isCreator && !isAssigned) {
          return NextResponse.json(
            { error: "Only the paper creator, assigned teacher, or admin can submit this test." },
            { status: 403 }
          );
        }
      }

      let totalQuestions = 0;
      for (const sec of targetTest.sections) {
        totalQuestions += sec.questions.length;
      }

      if (totalQuestions === 0) {
        return NextResponse.json(
          { error: "Add at least one question before submitting this paper for approval." },
          { status: 400 }
        );
      }

      // Answer keys are optional while creating/submitting tests (grading safely awards 0 pending when unset).
      updateData.approvalStatus = body.approvalStatus;
    } else if (isAdmin) {
      updateData.approvalStatus = body.approvalStatus;
    }
  }

  if (typeof body.resultsPublished === "boolean" && isAdmin) {
    if (body.resultsPublished) {
      updateData.resultsPublished = true;
      if (!body.scheduledEndAt && !body.publishResultsAt) {
        updateData.publishResultsAt = new Date();
      }
    } else {
      updateData.resultsPublished = false;
    }
  }
  if (body.scheduledEndAt && isAdmin) {
    const endDate = new Date(String(body.scheduledEndAt));
    if (!Number.isNaN(endDate.getTime())) {
      updateData.scheduledEndAt = endDate;
      updateData.publishResultsAt = endDate;
    }
  }
  if (body.publishResultsAt && isAdmin) {
    const pubDate = new Date(String(body.publishResultsAt));
    if (!Number.isNaN(pubDate.getTime())) {
      updateData.publishResultsAt = pubDate;
    }
  }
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

  let notifySummary = null;
  if (isAdmin && body.resultsPublished === true) {
    const { publishDueTestResults } = await import("@/lib/result-publisher");
    notifySummary = await publishDueTestResults(id, { force: true });
  }

  if (body.approvalStatus === "PENDING_APPROVAL") {
    const [admins, collab] = await Promise.all([
      prisma.user.findMany({
        where: {
          isActive: true,
          OR: [
            { role: { in: ["SUPER_ADMIN", "ACADEMIC_COORDINATOR"] } },
            { instituteId: test.instituteId, role: "INSTITUTE_ADMIN" },
          ],
        },
        select: { id: true },
      }),
      prisma.test.findUnique({
        where: { id },
        select: {
          createdBy: { select: { userId: true } },
          sections: { select: { assignedTeacher: { select: { userId: true } } } },
        },
      }),
    ]);
    const recipientIds = new Set<string>(admins.map((a) => a.id));
    if (collab?.createdBy?.userId) recipientIds.add(collab.createdBy.userId);
    for (const s of collab?.sections || []) {
      if (s.assignedTeacher?.userId) recipientIds.add(s.assignedTeacher.userId);
    }
    recipientIds.delete(user.id);
    await Promise.all(
      Array.from(recipientIds).map((uid) =>
        sendNotification({
          userId: uid,
          type: "TEST_ANNOUNCED",
          title: `Paper Submitted for Approval: ${test.title}`,
          message: `${user.fullName} submitted "${test.title}" for approval.`,
          linkUrl: test.isCombined ? `/teacher/combined-tests?testId=${id}` : "/admin",
        })
      )
    );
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

  return NextResponse.json({ test, notifySummary });
}
