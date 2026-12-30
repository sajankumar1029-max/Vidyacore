import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiUser, ADMIN_ROLES } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const createChapterSchema = z.object({
  kind: z.literal("chapter"),
  subjectId: z.string().min(1),
  name: z.string().min(2).max(120),
  classLabel: z.string().max(40).optional().nullable(),
});

const createTopicSchema = z.object({
  kind: z.literal("topic"),
  chapterId: z.string().min(1),
  name: z.string().min(2).max(120),
  subtopic: z.string().max(120).optional().nullable(),
});

const payloadSchema = z.discriminatedUnion("kind", [createChapterSchema, createTopicSchema]);

/**
 * Allows teachers & admins to organize the shared institute Question Library by
 * Class -> Subject -> Chapter / Topic -> Subtopic (zero SQL migrations — reuses existing tables).
 */
export async function POST(req: NextRequest) {
  const { user, error } = await requireApiUser([...ADMIN_ROLES, "TEACHER"]);
  if (error) return error;

  const parsed = payloadSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid taxonomy details." },
      { status: 400 }
    );
  }

  if (parsed.data.kind === "chapter") {
    const { subjectId, name, classLabel } = parsed.data;
    const subject = await prisma.subject.findFirst({
      where: { id: subjectId, instituteId: user.instituteId },
      select: { id: true },
    });
    if (!subject) {
      return NextResponse.json({ error: "Subject not found." }, { status: 404 });
    }
    const cleanName = name.trim();
    const existing = await prisma.chapter.findFirst({
      where: { subjectId, name: { equals: cleanName, mode: "insensitive" } },
      include: { topics: { orderBy: { orderIndex: "asc" } } },
    });
    if (existing) {
      return NextResponse.json({ chapter: existing, reused: true });
    }
    const count = await prisma.chapter.count({ where: { subjectId } });
    const chapter = await prisma.chapter.create({
      data: {
        subjectId,
        name: cleanName,
        classLabel: classLabel?.trim() || null,
        orderIndex: count,
      },
      include: { topics: { orderBy: { orderIndex: "asc" } } },
    });
    return NextResponse.json({ chapter, reused: false }, { status: 201 });
  }

  const { chapterId, name, subtopic } = parsed.data;
  const chapter = await prisma.chapter.findFirst({
    where: { id: chapterId, subject: { instituteId: user.instituteId } },
    select: { id: true },
  });
  if (!chapter) {
    return NextResponse.json({ error: "Chapter not found." }, { status: 404 });
  }
  const cleanName = name.trim();
  const cleanSubtopic = subtopic?.trim() || null;

  const existing = await prisma.topic.findFirst({
    where: {
      chapterId,
      name: { equals: cleanName, mode: "insensitive" },
      subtopic: cleanSubtopic ? { equals: cleanSubtopic, mode: "insensitive" } : null,
    },
  });
  if (existing) {
    return NextResponse.json({ topic: existing, reused: true });
  }
  const count = await prisma.topic.count({ where: { chapterId } });
  const topic = await prisma.topic.create({
    data: {
      chapterId,
      name: cleanName,
      subtopic: cleanSubtopic,
      orderIndex: count,
    },
  });
  return NextResponse.json({ topic, reused: false }, { status: 201 });
}
