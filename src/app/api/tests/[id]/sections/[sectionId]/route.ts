import { NextRequest, NextResponse } from "next/server";
import { requireApiUser, ADMIN_ROLES } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { sendNotification } from "@/lib/audit";
import { sortQuestionsForExam } from "@/lib/question-parser";

async function recalcTotalMarks(testId: string) {
  const sections = await prisma.testSection.findMany({
    where: { testId },
    include: { questions: { select: { positiveMarks: true } } },
  });
  const total = sections.reduce(
    (sum, s) => sum + s.questions.reduce((qs, q) => qs + q.positiveMarks, 0),
    0
  );
  await prisma.test.update({ where: { id: testId }, data: { totalMarks: total } });
  return total;
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string; sectionId: string }> }
) {
  const { user, error } = await requireApiUser([...ADMIN_ROLES, "TEACHER"]);
  if (error) return error;
  const { id: testId, sectionId } = await context.params;

  const section = await prisma.testSection.findUnique({
    where: { id: sectionId },
    include: {
      test: { include: { sections: { select: { assignedTeacherId: true } } } },
      _count: { select: { questions: true } },
    },
  });
  if (!section || section.testId !== testId) {
    return NextResponse.json({ error: "Section not found" }, { status: 404 });
  }

  const isAdmin = ADMIN_ROLES.includes(user.role);
  const isOwner = !!user.teacherId && section.assignedTeacherId === user.teacherId;
  const isCreator = !!user.teacherId && section.test.createdById === user.teacherId;
  const isCollaborator =
    !!user.teacherId && section.test.sections.some((s) => s.assignedTeacherId === user.teacherId);

  const body = await req.json();
  const isAssignOnly =
    Object.keys(body).length === 1 && "assignedTeacherId" in body;

  if (
    !isAdmin &&
    !isOwner &&
    !isCreator &&
    !(isCollaborator && (!section.assignedTeacherId || isAssignOnly))
  ) {
    return NextResponse.json(
      { error: "Only the assigned section teacher, paper creator, or admin can edit this section." },
      { status: 403 }
    );
  }

  if (body.action === "AUTO_ARRANGE") {
    const tqs = await prisma.testQuestion.findMany({
      where: { sectionId },
      include: {
        question: {
          select: { type: true, difficulty: true, prompt: true, subject: { select: { name: true } } },
        },
      },
    });
    const arranged = sortQuestionsForExam(
      tqs.map((tq) => ({
        id: tq.id,
        subjectName: tq.question.subject.name,
        type: tq.question.type,
        difficulty: tq.question.difficulty,
        fileName: tq.question.prompt,
      }))
    );
    for (let i = 0; i < arranged.length; i++) {
      await prisma.testQuestion.update({
        where: { id: arranged[i].id },
        data: { orderIndex: i },
      });
    }
    return NextResponse.json({ ok: true, arrangedCount: arranged.length });
  }
  // Answer keys are optional when marking a section READY (teachers can add or update them anytime).

  const data: Record<string, unknown> = {};
  if (body.status === "OPEN" || body.status === "READY") data.status = body.status;
  if (typeof body.name === "string" && body.name.trim().length >= 2) data.name = body.name.trim();
  if (typeof body.targetQuestions === "number") data.targetQuestions = Math.max(1, Math.min(100, body.targetQuestions));
  if (typeof body.positiveMarks === "number") data.positiveMarks = body.positiveMarks;
  if (typeof body.negativeMarks === "number") data.negativeMarks = body.negativeMarks;
  const prevTeacherId = section.assignedTeacherId;
  if ((isAdmin || isCreator || isCollaborator) && "assignedTeacherId" in body) {
    data.assignedTeacherId = body.assignedTeacherId || null;
  }

  const updated = await prisma.testSection.update({
    where: { id: sectionId },
    data,
    include: {
      subject: { select: { id: true, name: true } },
      assignedTeacher: { include: { user: { select: { id: true, fullName: true } } } },
      _count: { select: { questions: true } },
    },
  });

  // Notify newly assigned teacher so they can add questions to their section immediately
  if (
    updated.assignedTeacher?.user?.id &&
    updated.assignedTeacherId !== prevTeacherId &&
    updated.assignedTeacher.user.id !== user.id
  ) {
    await sendNotification({
      userId: updated.assignedTeacher.user.id,
      type: "TEST_ANNOUNCED",
      title: `Section Assigned: ${updated.name}`,
      message: `${user.fullName} assigned you "${updated.name}" in "${section.test.title}". Add your questions and submit when ready.`,
      linkUrl: `/teacher/combined-tests?testId=${testId}`,
    });
  }

  // Notify admins/coordinator when ALL sections are marked READY
  if (body.status === "READY") {
    const allSecs = await prisma.testSection.findMany({ where: { testId }, select: { status: true } });
    if (allSecs.length > 0 && allSecs.every((s) => s.status === "READY")) {
      const admins = await prisma.user.findMany({
        where: {
          instituteId: section.test.instituteId,
          role: { in: ["INSTITUTE_ADMIN", "ACADEMIC_COORDINATOR", "SUPER_ADMIN"] },
        },
        select: { id: true },
      });
      await Promise.all(
        admins.map((a) =>
          sendNotification({
            userId: a.id,
            type: "TEST_ANNOUNCED",
            title: `Combined Paper Ready: ${section.test.title}`,
            message: `All ${allSecs.length} sections are marked Ready for review and publishing.`,
            linkUrl: `/teacher/combined-tests?testId=${testId}`,
          })
        )
      );
    }
  }

  return NextResponse.json({ section: updated });
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string; sectionId: string }> }
) {
  const { user, error } = await requireApiUser([...ADMIN_ROLES, "TEACHER"]);
  if (error) return error;
  const { id: testId, sectionId } = await context.params;

  const section = await prisma.testSection.findUnique({ where: { id: sectionId }, include: { test: true } });
  if (!section || section.testId !== testId) {
    return NextResponse.json({ error: "Section not found" }, { status: 404 });
  }
  if (!ADMIN_ROLES.includes(user.role) && section.test.createdById !== user.teacherId) {
    return NextResponse.json({ error: "Only the paper creator or admin can delete a section." }, { status: 403 });
  }

  await prisma.testSection.delete({ where: { id: sectionId } });
  const totalMarks = await recalcTotalMarks(testId);
  return NextResponse.json({ ok: true, totalMarks });
}
