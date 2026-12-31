import { NextRequest, NextResponse } from "next/server";
import { requireApiUser, ADMIN_ROLES } from "@/lib/auth";
import { isSubjectAllowedForTrack } from "@/lib/exam-tracks";
import { prisma } from "@/lib/prisma";
import { sendNotification } from "@/lib/audit";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireApiUser([...ADMIN_ROLES, "TEACHER"]);
  if (error) return error;
  const { id } = await context.params;

  const test = await prisma.test.findUnique({
    where: { id },
    include: {
      createdBy: { include: { user: { select: { id: true, fullName: true } } } },
      batchLinks: { include: { batch: { select: { id: true, name: true, medium: true } } } },
      sections: {
        orderBy: { orderIndex: "asc" },
        include: {
          subject: { select: { id: true, name: true, color: true } },
          assignedTeacher: { include: { user: { select: { id: true, fullName: true, avatarUrl: true } } } },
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
                  positiveMarks: true,
                  negativeMarks: true,
                  subject: { select: { id: true, name: true } },
                  chapter: { select: { id: true, name: true } },
                },
              },
            },
          },
        },
      },
    },
  });

  if (!test) return NextResponse.json({ error: "Test not found" }, { status: 404 });
  return NextResponse.json({ test, currentTeacherId: user.teacherId });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireApiUser([...ADMIN_ROLES, "TEACHER"]);
  if (error) return error;
  const { id: testId } = await context.params;

  const test = await prisma.test.findUnique({
    where: { id: testId },
    include: {
      sections: { select: { assignedTeacherId: true } },
      _count: { select: { sections: true } },
    },
  });
  if (!test || (user.role !== "SUPER_ADMIN" && test.instituteId !== user.instituteId)) {
    return NextResponse.json({ error: "Test not found" }, { status: 404 });
  }

  const isAdmin = ADMIN_ROLES.includes(user.role);
  const isCreator = !!user.teacherId && test.createdById === user.teacherId;
  const isAssigned = !!user.teacherId && test.sections.some((s) => s.assignedTeacherId === user.teacherId);
  if (!isAdmin && !isCreator && !isAssigned) {
    return NextResponse.json(
      { error: "Only the test creator, an assigned section teacher, or an admin can add sections." },
      { status: 403 }
    );
  }

  const body = await req.json();
  const name = String(body.name || "").trim();
  if (name.length < 2) {
    return NextResponse.json({ error: "Section name is required." }, { status: 400 });
  }

  if (body.subjectId) {
    const subj = await prisma.subject.findUnique({
      where: { id: String(body.subjectId) },
      select: { name: true },
    });
    if (subj && !isSubjectAllowedForTrack(subj.name, test.examTrack)) {
      return NextResponse.json(
        { error: `${subj.name} cannot be added to a ${test.examTrack.replace("_", " ")} test.` },
        { status: 400 }
      );
    }
  } else if (!isSubjectAllowedForTrack(name, test.examTrack)) {
    return NextResponse.json(
      { error: `${name} cannot be added to a ${test.examTrack.replace("_", " ")} test.` },
      { status: 400 }
    );
  }

  const section = await prisma.testSection.create({
    data: {
      testId,
      name,
      subjectId: body.subjectId || undefined,
      assignedTeacherId: body.assignedTeacherId || undefined,
      targetQuestions: Number(body.targetQuestions) || 10,
      positiveMarks:
        body.positiveMarks !== undefined && body.positiveMarks !== null && body.positiveMarks !== ""
          ? Number(body.positiveMarks)
          : 4,
      negativeMarks:
        body.negativeMarks !== undefined && body.negativeMarks !== null && body.negativeMarks !== ""
          ? Number(body.negativeMarks)
          : 1,
      instructions: body.instructions || undefined,
      orderIndex: test._count.sections,
      status: "OPEN",
    },
    include: {
      subject: { select: { id: true, name: true, color: true } },
      assignedTeacher: { include: { user: { select: { id: true, fullName: true, avatarUrl: true } } } },
      questions: true,
    },
  });

  if (section.assignedTeacher?.user?.id) {
    await sendNotification({
      userId: section.assignedTeacher.user.id,
      type: "TEST_ANNOUNCED",
      title: `Section Assigned: ${section.name}`,
      message: `Add ${section.targetQuestions} questions to "${test.title}".`,
      linkUrl: `/teacher/combined-tests?testId=${test.id}`,
    });
  }

  // Flag test as combined when sections are managed collaboratively
  if (!test.isCombined) {
    await prisma.test.update({ where: { id: testId }, data: { isCombined: true } });
  }

  return NextResponse.json({ section }, { status: 201 });
}
