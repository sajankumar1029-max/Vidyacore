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

      const missingLabels: string[] = [];
      let totalQuestions = 0;
      for (const sec of targetTest.sections) {
        sec.questions.forEach((tq, i) => {
          totalQuestions++;
          const q = tq.question;
          const isNum = q.type === "INTEGER" || q.type === "NUMERICAL";
          if (isNum) {
            if (q.numericalAnswer === null || !Number.isFinite(q.numericalAnswer)) {
              missingLabels.push(`${sec.name} Q${i + 1}`);
            } else if (q.type === "INTEGER" && !Number.isInteger(q.numericalAnswer)) {
              missingLabels.push(`${sec.name} Q${i + 1}`);
            }
          } else if (!q.options.some((o) => o.isCorrect)) {
            missingLabels.push(`${sec.name} Q${i + 1}`);
          }
        });
      }

      if (totalQuestions === 0) {
        return NextResponse.json(
          { error: "Add at least one question before submitting this paper for approval." },
          { status: 400 }
        );
      }

      if (missingLabels.length > 0) {
        return NextResponse.json(
          {
            error: `Mark the correct answer on all questions before submitting (${missingLabels.slice(0, 10).join(", ")}${missingLabels.length > 10 ? ` +${missingLabels.length - 10} more` : ""}).`,
          },
          { status: 400 }
        );
      }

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
    const admins = await prisma.user.findMany({
      where: {
        instituteId: test.instituteId,
        role: { in: ["INSTITUTE_ADMIN", "ACADEMIC_COORDINATOR", "SUPER_ADMIN"] },
      },
      select: { id: true },
    });
    await Promise.all(
      admins.map((a) =>
        sendNotification({
          userId: a.id,
          type: "TEST_ANNOUNCED",
          title: `Paper Submitted for Approval: ${test.title}`,
          message: `${user.fullName} marked all answers and submitted "${test.title}" for approval.`,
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
