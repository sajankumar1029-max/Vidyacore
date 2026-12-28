import { NextRequest, NextResponse } from "next/server";
import { createHash } from "crypto";
import { Difficulty, QuestionType } from "@prisma/client";
import { requireApiUser, ADMIN_ROLES } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const maxDuration = 60;

const VALID_QTYPES = new Set<string>([
  "SINGLE_CHOICE",
  "MULTIPLE_CHOICE",
  "INTEGER",
  "NUMERICAL",
  "ASSERTION_REASON",
  "MATCH_FOLLOWING",
  "PARAGRAPH",
]);

const VALID_DIFFS = new Set<string>(["EASY", "MEDIUM", "HARD"]);

function toFiniteOr(val: unknown, fallback: number): number {
  if (val === undefined || val === null || val === "") return fallback;
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

function toNullableFinite(val: unknown): number | null {
  if (val === undefined || val === null || val === "") return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function safeMedium(val: unknown, fallback: string): "ENGLISH" | "HINDI" | "BILINGUAL" {
  const s = String(val || "").toUpperCase();
  if (s === "HINDI" || s === "ENGLISH" || s === "BILINGUAL") return s;
  const f = String(fallback || "ENGLISH").toUpperCase();
  if (f === "HINDI" || f === "BILINGUAL") return f;
  return "ENGLISH";
}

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

  try {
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
      const posMarks = toFiniteOr(body.positiveMarks, section.positiveMarks);
      const negMarks = toFiniteOr(body.negativeMarks, section.negativeMarks);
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
              positiveMarks: posMarks,
              negativeMarks: negMarks,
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

    // Case 1b: Batch create & auto-arrange uploaded questions directly into this section
    if (Array.isArray(body.questions) && body.questions.length > 0) {
      const startIdx = section._count.questions;

      // Pre-fetch institute subjects & first chapter ONCE (cuts Supabase round-trips dramatically!)
      const subjects = await prisma.subject.findMany({
        where: { instituteId: section.test.instituteId },
        include: { chapters: { orderBy: { orderIndex: "asc" }, take: 1, select: { id: true } } },
      });
      const fallbackSubj =
        subjects.find((s) => s.id === section.subjectId) ||
        subjects.find((s) => s.chapters.length > 0) ||
        subjects[0];
      const subjMap = new Map(subjects.map((s) => [s.id, s]));

      if (!fallbackSubj) {
        return NextResponse.json(
          { error: "No subject configured for this institute." },
          { status: 400 }
        );
      }

      const fallbackChapterId = fallbackSubj.chapters[0]?.id;
      const prepared = body.questions.map((item: Record<string, unknown>, i: number) => {
        const imageUrl = item.imageUrl ? String(item.imageUrl) : undefined;
        const promptRaw = String(item.prompt || "").trim();
        const prompt =
          promptRaw.length >= 1
            ? promptRaw
            : imageUrl
            ? "Question — Refer to attached image"
            : `Question ${startIdx + i + 1}`;
        const medium = safeMedium(item.medium, section.test.medium);
        const qType = (
          VALID_QTYPES.has(String(item.type || "")) ? String(item.type) : "SINGLE_CHOICE"
        ) as QuestionType;
        const difficulty = (
          VALID_DIFFS.has(String(item.difficulty || "")) ? String(item.difficulty) : "MEDIUM"
        ) as Difficulty;
        const posMarks = toFiniteOr(item.positiveMarks, section.positiveMarks);
        const negMarks = toFiniteOr(item.negativeMarks, section.negativeMarks);
        const reqSubj = item.subjectId ? subjMap.get(String(item.subjectId)) : undefined;
        const chosenSubj = reqSubj || subjMap.get(section.subjectId || "") || fallbackSubj;
        const chapterId =
          (item.chapterId ? String(item.chapterId) : "") ||
          chosenSubj.chapters[0]?.id ||
          fallbackChapterId;

        const hashSeed = imageUrl
          ? `${prompt.toLowerCase()}:${imageUrl}`
          : `${prompt.toLowerCase()}:${medium}`;
        const contentHash = createHash("sha256").update(hashSeed).digest("hex").slice(0, 24);
        const isNumeric = qType === "INTEGER" || qType === "NUMERICAL";
        const rawOpts = Array.isArray(item.options) ? item.options : [];
        const options = isNumeric
          ? []
          : rawOpts.map((o: { label?: string; text?: string; isCorrect?: boolean }, idx: number) => ({
              label: String(o?.label || ["A", "B", "C", "D"][idx] || idx + 1),
              text: String(o?.text || "").trim() || `Option ${["A", "B", "C", "D"][idx] || idx + 1}`,
              isCorrect: Boolean(o?.isCorrect),
              orderIndex: idx,
            }));

        return {
          idx: i,
          prompt,
          imageUrl,
          medium,
          qType,
          difficulty,
          posMarks,
          negMarks,
          subjectId: chosenSubj.id,
          chapterId,
          contentHash,
          numericalAnswer: isNumeric ? toNullableFinite(item.numericalAnswer) : null,
          options,
          solutionText: item.solutionText ? String(item.solutionText).trim() : "",
        };
      });

      // Require faculty to mark every answer directly before saving into section
      const unansweredBatch: string[] = [];
      for (const p of prepared) {
        const isNum = p.qType === "INTEGER" || p.qType === "NUMERICAL";
        if (isNum) {
          if (p.numericalAnswer === null || !Number.isFinite(p.numericalAnswer)) {
            unansweredBatch.push(`Q${p.idx + 1}`);
          } else if (p.qType === "INTEGER" && !Number.isInteger(p.numericalAnswer)) {
            return NextResponse.json(
              { error: `Q${p.idx + 1}: Integer-type questions require a whole number.` },
              { status: 400 }
            );
          }
        } else if (!p.options.some((o: { isCorrect: boolean }) => o.isCorrect)) {
          unansweredBatch.push(`Q${p.idx + 1}`);
        }
      }
      if (unansweredBatch.length > 0) {
        return NextResponse.json(
          {
            error: `Please mark the correct answer on ${unansweredBatch.join(", ")} before saving.`,
          },
          { status: 400 }
        );
      }

      // ONE batch duplicate lookup
      const hashes = Array.from(new Set(prepared.map((p: { contentHash: string }) => p.contentHash)));
      const existingRows = await prisma.question.findMany({
        where: { contentHash: { in: hashes as string[] } },
        select: { id: true, contentHash: true },
      });
      const existingByHash = new Map<string, string>();
      for (const r of existingRows) {
        if (r.contentHash) existingByHash.set(r.contentHash, r.id);
      }

      let added = 0;
      const errors: string[] = [];

      for (const p of prepared) {
        if (!p.chapterId) {
          errors.push(`Q${p.idx + 1}: No chapter available for subject.`);
          continue;
        }
        try {
          let qId = existingByHash.get(p.contentHash);
          if (!qId) {
            const createdQ = await prisma.question.create({
              data: {
                subjectId: p.subjectId,
                chapterId: p.chapterId,
                createdById: user.teacherId ?? undefined,
                examTrack: section.test.examTrack,
                medium: p.medium,
                type: p.qType,
                difficulty: p.difficulty,
                prompt: p.prompt,
                imageUrl: p.imageUrl,
                numericalAnswer: p.numericalAnswer,
                positiveMarks: p.posMarks,
                negativeMarks: p.negMarks,
                approvalStatus: "APPROVED",
                contentHash: p.contentHash,
                tags: [section.test.examTrack, p.medium, "FILE_UPLOAD"],
                options: p.options.length > 0 ? { create: p.options } : undefined,
                solution: p.solutionText
                  ? { create: { solutionText: p.solutionText } }
                  : undefined,
              },
              select: { id: true },
            });
            qId = createdQ.id;
            existingByHash.set(p.contentHash, qId);
          }

          await prisma.testQuestion.upsert({
            where: { sectionId_questionId: { sectionId, questionId: qId } },
            update: { orderIndex: startIdx + p.idx },
            create: {
              sectionId,
              questionId: qId,
              addedByTeacherId: user.teacherId ?? undefined,
              orderIndex: startIdx + p.idx,
              positiveMarks: p.posMarks,
              negativeMarks: p.negMarks,
            },
          });
          added++;
        } catch (err) {
          console.error(`Failed saving batch Q${p.idx + 1} into section:`, err);
          errors.push(`Q${p.idx + 1}: ${err instanceof Error ? err.message : "Database error"}`);
        }
      }

      if (added === 0 && errors.length > 0) {
        return NextResponse.json(
          { ok: false, added: 0, failed: errors.length, errors, error: errors[0] },
          { status: 500 }
        );
      }

      const totalMarks = await recalcTotalMarks(testId);
      return NextResponse.json(
        { ok: true, added, failed: errors.length, errors, totalMarks },
        { status: 201 }
      );
    }

    // Case 2: Write a brand-new question directly into this section (also saved in Question Bank)
    const prompt = String(body.prompt || (body.imageUrl ? "Question — Refer to attached image" : "")).trim();
    if (prompt.length < 3) {
      return NextResponse.json({ error: "Question text or an image is required." }, { status: 400 });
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

    const qType = (VALID_QTYPES.has(String(body.type || "")) ? String(body.type) : "SINGLE_CHOICE") as QuestionType;
    const difficulty = (VALID_DIFFS.has(String(body.difficulty || "")) ? String(body.difficulty) : "MEDIUM") as Difficulty;
    const imageUrl = body.imageUrl ? String(body.imageUrl) : undefined;
    const posMarks = toFiniteOr(body.positiveMarks, section.positiveMarks);
    const negMarks = toFiniteOr(body.negativeMarks, section.negativeMarks);
    const isNumeric = qType === "INTEGER" || qType === "NUMERICAL";
    const parsedNum = isNumeric ? toNullableFinite(body.numericalAnswer) : null;
    if (isNumeric) {
      if (parsedNum === null) {
        return NextResponse.json(
          { error: "Please enter the numeric answer value before saving this question." },
          { status: 400 }
        );
      }
      if (qType === "INTEGER" && !Number.isInteger(parsedNum)) {
        return NextResponse.json(
          { error: "Integer-type questions require a whole number." },
          { status: 400 }
        );
      }
    } else if (!Array.isArray(body.options) || !body.options.some((o: { isCorrect?: boolean }) => Boolean(o?.isCorrect))) {
      return NextResponse.json(
        { error: "Please mark at least one correct option before saving this question." },
        { status: 400 }
      );
    }

    const hashSeed = imageUrl ? `${prompt.toLowerCase()}:${imageUrl}` : `${prompt.toLowerCase()}:${section.test.medium}`;
    const contentHash = createHash("sha256").update(hashSeed).digest("hex").slice(0, 24);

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
          imageUrl,
          numericalAnswer: isNumeric ? toNullableFinite(body.numericalAnswer) : null,
          positiveMarks: posMarks,
          negativeMarks: negMarks,
          approvalStatus: "APPROVED",
          contentHash,
          tags: [section.test.examTrack, section.test.medium, "COMBINED_PAPER"],
          options:
            !isNumeric && Array.isArray(body.options) && body.options.length > 0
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
  } catch (err) {
    console.error("Section question save error:", err);
    const msg = err instanceof Error ? err.message : "Failed to save question into section.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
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
