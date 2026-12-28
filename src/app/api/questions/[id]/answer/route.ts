import { NextRequest, NextResponse } from "next/server";
import { requireApiUser, ADMIN_ROLES } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireApiUser([...ADMIN_ROLES, "TEACHER"]);
  if (error) return error;

  try {
    const { id } = await context.params;
    const body = await req.json();

    const question = await prisma.question.findUnique({
      where: { id },
      include: { options: { orderBy: { orderIndex: "asc" } } },
    });
    if (!question) {
      return NextResponse.json({ error: "Question not found" }, { status: 404 });
    }

    const isNumeric = question.type === "INTEGER" || question.type === "NUMERICAL";

    if (isNumeric) {
      const raw = body.numericalAnswer;
      if (raw === null || raw === undefined || String(raw).trim() === "") {
        return NextResponse.json(
          { error: "Please enter a valid numeric value before saving." },
          { status: 400 }
        );
      }
      const num = Number(raw);
      if (!Number.isFinite(num)) {
        return NextResponse.json(
          { error: "Answer must be a valid number." },
          { status: 400 }
        );
      }
      if (question.type === "INTEGER" && !Number.isInteger(num)) {
        return NextResponse.json(
          { error: "Integer-type questions require a whole number (integer)." },
          { status: 400 }
        );
      }

      // Ensure integer/numerical questions never carry stray MCQ options
      await prisma.$transaction([
        prisma.questionOption.deleteMany({ where: { questionId: id } }),
        prisma.question.update({
          where: { id },
          data: { numericalAnswer: num },
        }),
      ]);

      const updated = await prisma.question.findUnique({
        where: { id },
        select: {
          id: true,
          type: true,
          numericalAnswer: true,
          options: { orderBy: { orderIndex: "asc" }, select: { id: true, label: true, text: true, isCorrect: true } },
        },
      });
      return NextResponse.json({ ok: true, question: updated });
    }

    // Choice questions (SINGLE_CHOICE, MULTIPLE_CHOICE, ASSERTION_REASON, etc.)
    const rawLabels: unknown[] = Array.isArray(body.correctOptions) ? body.correctOptions : [];
    const selected = Array.from(
      new Set(rawLabels.map((l) => String(l || "").trim().toUpperCase()).filter(Boolean))
    );

    if (selected.length === 0) {
      return NextResponse.json(
        { error: "Please mark at least one correct option." },
        { status: 400 }
      );
    }

    if (question.options.length === 0) {
      return NextResponse.json(
        { error: "This question has no options to mark. Add options or change its type to Integer/Numerical." },
        { status: 400 }
      );
    }

    const validLabels = new Set(question.options.map((o) => o.label.toUpperCase()));
    const filtered = selected.filter((l) => validLabels.has(l));
    if (filtered.length === 0) {
      return NextResponse.json(
        { error: "Selected option label does not match this question." },
        { status: 400 }
      );
    }

    const finalLabels =
      question.type === "MULTIPLE_CHOICE" ? filtered : [filtered[0]];

    await prisma.$transaction(
      question.options.map((o) =>
        prisma.questionOption.update({
          where: { id: o.id },
          data: { isCorrect: finalLabels.includes(o.label.toUpperCase()) },
        })
      )
    );

    const updated = await prisma.question.findUnique({
      where: { id },
      select: {
        id: true,
        type: true,
        numericalAnswer: true,
        options: { orderBy: { orderIndex: "asc" }, select: { id: true, label: true, text: true, isCorrect: true } },
      },
    });
    return NextResponse.json({ ok: true, question: updated });
  } catch (err) {
    console.error("Update question answer error:", err);
    return NextResponse.json(
      { error: "Failed to save question answer." },
      { status: 500 }
    );
  }
}
