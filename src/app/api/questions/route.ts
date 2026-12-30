import { NextRequest, NextResponse } from "next/server";
import { createHash } from "crypto";
import { z } from "zod";
import { Difficulty, ExamTrack, QuestionType } from "@prisma/client";
import { requireApiUser, isAdminRole } from "@/lib/auth";
import { mediumFilterForUser, normalizeMedium } from "@/lib/medium";
import { prisma } from "@/lib/prisma";

export async function GET(req: NextRequest) {
  const { user, error } = await requireApiUser();
  if (error) return error;

  const sp = req.nextUrl.searchParams;
  const subjectId = sp.get("subjectId");
  const chapterId = sp.get("chapterId");
  const topicId = sp.get("topicId");
  const classLabel = sp.get("classLabel");
  const subtopic = sp.get("subtopic")?.trim();
  const difficulty = sp.get("difficulty");
  const examTrack = sp.get("examTrack");
  const type = sp.get("type");
  const mediumParam = sp.get("medium");
  const pyqOnly = sp.get("pyqOnly") === "true";
  const bookmarked = sp.get("bookmarked") === "true";
  const q = sp.get("q")?.trim();
  const rawLimit = Number(sp.get("limit") || 150);
  const limit = Number.isFinite(rawLimit) ? Math.min(300, Math.max(20, Math.floor(rawLimit))) : 150;

  const where: Record<string, unknown> = {
    subject: { instituteId: user.instituteId },
  };
  if (subjectId && subjectId !== "ALL") where.subjectId = subjectId;
  if (chapterId && chapterId !== "ALL") where.chapterId = chapterId;
  if (topicId && topicId !== "ALL") where.topicId = topicId;
  if (classLabel && classLabel !== "ALL") {
    where.OR = [
      { classLabel },
      { chapter: { classLabel } },
    ];
  }
  if (subtopic && subtopic !== "ALL") {
    where.topic = { subtopic: { contains: subtopic, mode: "insensitive" } };
  }
  if (difficulty && difficulty !== "ALL") where.difficulty = difficulty;
  if (examTrack && examTrack !== "ALL") where.examTrack = examTrack;
  if (type && type !== "ALL") where.type = type;
  if (pyqOnly) where.isPyq = true;
  if (q) where.prompt = { contains: q, mode: "insensitive" };

  const mf = mediumFilterForUser(user, mediumParam);
  if (mf) where.medium = mf;

  if (user.role === "STUDENT") {
    where.approvalStatus = "APPROVED";
    if (bookmarked && user.studentId) {
      where.bookmarks = { some: { studentId: user.studentId } };
    }
  }

  const questions = await prisma.question.findMany({
    where,
    include: {
      subject: { select: { id: true, name: true, color: true } },
      chapter: { select: { id: true, name: true, classLabel: true } },
      topic: { select: { id: true, name: true, subtopic: true } },
      createdBy: { select: { id: true, user: { select: { fullName: true } } } },
      options: {
        orderBy: { orderIndex: "asc" },
        select: {
          id: true,
          label: true,
          text: true,
          // Protect answer key from students until checked via /api/practice/check
          ...(user.role !== "STUDENT" ? { isCorrect: true } : {}),
        },
      },
      ...(user.role !== "STUDENT" ? { solution: true } : {}),
      ...(user.studentId
        ? {
            bookmarks: { where: { studentId: user.studentId }, select: { id: true, collection: true } },
            practiceAttempts: {
              where: { studentId: user.studentId },
              orderBy: { createdAt: "desc" },
              take: 1,
              select: { isCorrect: true, createdAt: true },
            },
          }
        : {}),
    },
    orderBy: { createdAt: "desc" },
    take: limit,
  });

  return NextResponse.json({ questions });
}

const createQSchema = z.object({
  subjectId: z.string(),
  chapterId: z.string(),
  topicId: z.string().optional().nullable(),
  topicName: z.string().optional().nullable(),
  subtopic: z.string().optional().nullable(),
  classLabel: z.string().optional().nullable(),
  examTrack: z.nativeEnum(ExamTrack),
  medium: z.enum(["ENGLISH", "HINDI", "BILINGUAL"]).default("ENGLISH"),
  type: z.nativeEnum(QuestionType),
  difficulty: z.nativeEnum(Difficulty),
  prompt: z.string().min(3),
  imageUrl: z.string().optional().nullable(),
  paragraphText: z.string().optional(),
  numericalAnswer: z.number().nullable().optional(),
  positiveMarks: z.number().default(4),
  negativeMarks: z.number().default(1),
  isPyq: z.boolean().default(false),
  yearAsked: z.number().nullable().optional(),
  isAiGenerated: z.boolean().default(false),
  options: z
    .array(z.object({ label: z.string(), text: z.string(), isCorrect: z.boolean() }))
    .optional(),
  solutionText: z.string().optional(),
  keyConcept: z.string().optional(),
});

export async function POST(req: NextRequest) {
  const { user, error } = await requireApiUser(["TEACHER", "SUPER_ADMIN", "INSTITUTE_ADMIN", "ACADEMIC_COORDINATOR"]);
  if (error) return error;

  const parsed = createQSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid question" }, { status: 400 });
  }
  const d = parsed.data;
  const hashSeed = d.imageUrl ? `${d.prompt.trim().toLowerCase()}:${d.imageUrl}` : d.prompt.trim().toLowerCase();
  const contentHash = createHash("sha256").update(hashSeed).digest("hex").slice(0, 24);

  const dup = await prisma.question.findFirst({ where: { contentHash } });
  if (dup) {
    return NextResponse.json({ error: "Duplicate question detected in the Question Bank." }, { status: 409 });
  }

  let resolvedTopicId: string | undefined = d.topicId || undefined;
  const cleanTopicName = d.topicName?.trim() || "";
  const cleanSubtopic = d.subtopic?.trim() || "";
  if (!resolvedTopicId && (cleanTopicName || cleanSubtopic)) {
    const existingTopic = await prisma.topic.findFirst({
      where: {
        chapterId: d.chapterId,
        name: cleanTopicName || cleanSubtopic,
        subtopic: cleanSubtopic || null,
      },
      select: { id: true },
    });
    if (existingTopic) {
      resolvedTopicId = existingTopic.id;
    } else {
      const createdTopic = await prisma.topic.create({
        data: {
          chapterId: d.chapterId,
          name: cleanTopicName || cleanSubtopic,
          subtopic: cleanSubtopic || null,
        },
        select: { id: true },
      });
      resolvedTopicId = createdTopic.id;
    }
  }

  const isNum = d.type === "INTEGER" || d.type === "NUMERICAL";
  const tags: string[] = [d.examTrack, d.difficulty];
  if (d.classLabel?.trim()) tags.push(d.classLabel.trim());
  if (cleanSubtopic) tags.push(cleanSubtopic);

  const question = await prisma.question.create({
    data: {
      subjectId: d.subjectId,
      chapterId: d.chapterId,
      topicId: resolvedTopicId,
      classLabel: d.classLabel?.trim() || undefined,
      createdById: user.teacherId ?? undefined,
      examTrack: d.examTrack,
      medium: normalizeMedium(d.medium),
      type: d.type,
      difficulty: d.difficulty,
      prompt: d.prompt,
      imageUrl: d.imageUrl || undefined,
      paragraphText: d.paragraphText,
      numericalAnswer: isNum ? d.numericalAnswer ?? null : null,
      positiveMarks: d.positiveMarks,
      negativeMarks: d.negativeMarks,
      isPyq: d.isPyq,
      yearAsked: d.yearAsked ?? null,
      isAiGenerated: d.isAiGenerated,
      approvalStatus: isAdminRole(user.role) || user.role === "TEACHER" ? "APPROVED" : "PENDING_APPROVAL",
      visibility: "INSTITUTE",
      contentHash,
      tags,
      options: !isNum && d.options?.length
        ? { create: d.options.map((o, i) => ({ ...o, orderIndex: i })) }
        : undefined,
      solution: d.solutionText
        ? { create: { solutionText: d.solutionText, keyConcept: d.keyConcept } }
        : undefined,
    },
    include: {
      options: true,
      solution: true,
      subject: true,
      chapter: true,
      topic: true,
      createdBy: { select: { id: true, user: { select: { fullName: true } } } },
    },
  });

  return NextResponse.json({ question }, { status: 201 });
}
