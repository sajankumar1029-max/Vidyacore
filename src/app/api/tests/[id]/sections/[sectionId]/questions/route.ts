import { NextRequest, NextResponse } from "next/server";
import { createHash } from "crypto";
import { Difficulty, QuestionType } from "@prisma/client";
import { requireApiUser, ADMIN_ROLES } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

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

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string; sectionId: string }> }
) {
  const { user, error } = await requireApiUser([...ADMIN_ROLES, "TEACHER"]);
  if (error) return error;
  const { id: testId, sectionId } = await context.params;

  const section = await prisma.testSection.findUnique({
    where: { id: sectionId },
    include: { test: true, _count: { select: { questions: true } } },
  });
  if (!section || section.testId !== testId) {
    return NextResponse.json({ error: "Section not found" }, { status: 404 });
  }

  const isAdmin = ADMIN_ROLES.includes(user.role);
  const isOwner = !!user.teacherId && section.assignedTeacherId === user.teacherId;
  const isCreator = !!user.teacherId && section.test.createdById === user.teacherId;
  if (!isAdmin && !isOwner && !isCreator) {
    return NextResponse.json(
      { error: "Only the assigned section teacher, paper creator, or admin can add questions to this section." },
      { status: 403 }
    );
  }

  const body = await req.json();

  // Case 1: Attach existing Question Bank question(s)
  if (Array.isArray(body.questionIds) && body.questionIds.length > 0) {
    const startIdx = section._count.questions;
    const posMarks =
      body.positiveMarks !== undefined && body.positiveMarks !== null && body.positiveMarks !== ""
        ? Number(body.positiveMarks)
        : section.positiveMarks;
    const negMarks =
      body.negativeMarks !== undefined && body.negativeMarks !== null && body.negativeMarks !== ""
        ? Number(body.negativeMarks)
        : section.negativeMarks;
    let added = 0;
    for (let i = 0; i < body.questionIds.length; i++) {
      const qId = String(body.questionIds[i]);
      try {
        await prisma.testQuestion.upsert({
          where: { sectionId_questionId: { sectionId, questionId: qId } },
          update: {},
          create: {
            sectionId,
            questionId: qId,
            addedByTeacherId: user.teacherId ?? undefined,
            orderIndex: startIdx + i,
            positiveMarks: Number.isFinite(posMarks) ? posMarks : section.positiveMarks,
            negativeMarks: Number.isFinite(negMarks) ? negMarks : section.negativeMarks,
          },
        });
        added++;
      } catch (e) {
        console.error("Failed adding question to section:", e);
      }
    }
    const totalMarks = await recalcTotalMarks(testId);
    return NextResponse.json({ ok: true, added, totalMarks }, { status: 201 });
  }

  // Case 2: Write a brand-new question directly into this section (also saved in Question Bank)
  const prompt = String(body.prompt || "").trim();
  if (prompt.length < 5) {
    return NextResponse.json({ error: "Question text must be at least 5 characters." }, { status: 400 });
  }

  let subjectId = body.subjectId || section.subjectId;
  if (!subjectId) {
    const fallbackSubj = await prisma.subject.findFirst({ where: { instituteId: section.test.instituteId } });
    subjectId = fallbackSubj?.id;
  }
  if (!subjectId) return NextResponse.json({ error: "No subject linked to this section." }, { status: 400 });

  let chapterId = body.chapterId;
  if (!chapterId) {
    const fallbackChap = await prisma.chapter.findFirst({ where: { subjectId } });
    chapterId = fallbackChap?.id;
  }
  if (!chapterId) return NextResponse.json({ error: "Create at least one chapter for this subject first." }, { status: 400 });

  const qType = (body.type || "SINGLE_CHOICE") as QuestionType;
  const difficulty = (body.difficulty || "MEDIUM") as Difficulty;
  const posRaw =
    body.positiveMarks !== undefined && body.positiveMarks !== null && body.positiveMarks !== ""
      ? Number(body.positiveMarks)
      : section.positiveMarks;
  const negRaw =
    body.negativeMarks !== undefined && body.negativeMarks !== null && body.negativeMarks !== ""
      ? Number(body.negativeMarks)
      : section.negativeMarks;
  const posMarks = Number.isFinite(posRaw) ? posRaw : section.positiveMarks;
  const negMarks = Number.isFinite(negRaw) ? negRaw : section.negativeMarks;
  const contentHash = createHash("sha256").update(`${prompt.toLowerCase()}:${section.test.medium}`).digest("hex").slice(0, 24);

  const existing = await prisma.question.findFirst({ where: { contentHash } });
  const createdQuestion =
    existing ??
    (await prisma.question.create({
      data: {
        subjectId,
        chapterId,
        createdById: user.teacherId ?? undefined,
        examTrack: section.test.examTrack,
        medium: section.test.medium,
        type: qType,
        difficulty,
        prompt,
        numericalAnswer:
          body.numericalAnswer !== undefined && body.numericalAnswer !== "" && body.numericalAnswer !== null
            ? Number(body.numericalAnswer)
            : null,
        positiveMarks: posMarks,
        negativeMarks: negMarks,
        approvalStatus: "APPROVED",
        contentHash,
        tags: [section.test.examTrack, section.test.medium, "COMBINED_PAPER"],
        options: Array.isArray(body.options) && body.options.length > 0
          ? {
              create: body.options.map((o: { label: string; text: string; isCorrect: boolean }, idx: number) => ({
                label: o.label,
                text: o.text,
                isCorrect: !!o.isCorrect,
                orderIndex: idx,
              })),
            }
          : undefined,
        solution: body.solutionText
          ? { create: { solutionText: String(body.solutionText), keyConcept: body.keyConcept || undefined } }
          : undefined,
      },
    }));

  await prisma.testQuestion.upsert({
    where: { sectionId_questionId: { sectionId, questionId: createdQuestion.id } },
    update: {},
    create: {
      sectionId,
      questionId: createdQuestion.id,
      addedByTeacherId: user.teacherId ?? undefined,
      orderIndex: section._count.questions,
      positiveMarks: posMarks,
      negativeMarks: negMarks,
    },
  });

  const totalMarks = await recalcTotalMarks(testId);
  return NextResponse.json({ ok: true, question: createdQuestion, totalMarks }, { status: 201 });
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string; sectionId: string }> }
) {
  const { user, error } = await requireApiUser([...ADMIN_ROLES, "TEACHER"]);
  if (error) return error;
  const { id: testId, sectionId } = await context.params;
  const questionId = req.nextUrl.searchParams.get("questionId");
  if (!questionId) return NextResponse.json({ error: "questionId required" }, { status: 400 });

  const section = await prisma.testSection.findUnique({ where: { id: sectionId }, include: { test: true } });
  if (!section || section.testId !== testId) {
    return NextResponse.json({ error: "Section not found" }, { status: 404 });
  }

  const isAdmin = ADMIN_ROLES.includes(user.role);
  const isOwner = !!user.teacherId && section.assignedTeacherId === user.teacherId;
  const isCreator = !!user.teacherId && section.test.createdById === user.teacherId;
  if (!isAdmin && !isOwner && !isCreator) {
    return NextResponse.json({ error: "Forbidden for this section." }, { status: 403 });
  }

  await prisma.testQuestion.deleteMany({ where: { sectionId, questionId } });
  const totalMarks = await recalcTotalMarks(testId);
  return NextResponse.json({ ok: true, totalMarks });
}
