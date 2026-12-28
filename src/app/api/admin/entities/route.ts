import { NextRequest, NextResponse } from "next/server";
import { ExamTrack } from "@prisma/client";
import { requireApiUser, ADMIN_ROLES } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";

export async function POST(req: NextRequest) {
  const { user, error } = await requireApiUser(ADMIN_ROLES);
  if (error) return error;

  try {
    const body = await req.json();
    const { entityType } = body;
    let created: unknown;

    if (entityType === "COURSE") {
      created = await prisma.course.create({
        data: {
          instituteId: user.instituteId,
          name: body.name,
          code: String(body.code || body.name).toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 12),
          examTrack: (body.examTrack || "JEE_MAIN") as ExamTrack,
          description: body.description,
        },
      });
    } else if (entityType === "BATCH") {
      const session =
        (await prisma.academicSession.findFirst({ where: { instituteId: user.instituteId, isCurrent: true } })) ??
        (await prisma.academicSession.findFirst());
      if (!session) return NextResponse.json({ error: "No academic session found" }, { status: 400 });
      created = await prisma.batch.create({
        data: {
          instituteId: user.instituteId,
          academicSessionId: session.id,
          courseId: body.courseId,
          name: body.name,
          code: String(body.code || `B-${Date.now().toString(36).toUpperCase().slice(-5)}`),
          medium: ["ENGLISH", "HINDI", "BILINGUAL"].includes(String(body.medium || "").toUpperCase())
            ? String(body.medium).toUpperCase()
            : "ENGLISH",
          capacity: Number(body.capacity) || 60,
        },
      });
    } else if (entityType === "SUBJECT") {
      created = await prisma.subject.create({
        data: {
          instituteId: user.instituteId,
          name: body.name,
          code: String(body.code || body.name).toUpperCase().slice(0, 6),
          color: body.color || "#2563EB",
        },
      });
    } else if (entityType === "CHAPTER") {
      created = await prisma.chapter.create({
        data: {
          subjectId: body.subjectId,
          name: body.name,
          classLabel: body.classLabel || "Class 12",
        },
      });
    } else if (entityType === "TEACHER_ASSIGNMENT") {
      created = await prisma.teacherAssignment.upsert({
        where: {
          teacherId_batchId_subjectId: {
            teacherId: body.teacherId,
            batchId: body.batchId,
            subjectId: body.subjectId,
          },
        },
        update: {},
        create: {
          teacherId: body.teacherId,
          batchId: body.batchId,
          subjectId: body.subjectId,
        },
      });
    } else {
      return NextResponse.json({ error: "Unknown entityType" }, { status: 400 });
    }

    await writeAuditLog({ instituteId: user.instituteId, userId: user.id, action: `${entityType}_CREATED`, entityType });
    return NextResponse.json({ created }, { status: 201 });
  } catch (err) {
    console.error("Entity create error:", err);
    return NextResponse.json({ error: "Failed to create entity (check duplicates)." }, { status: 400 });
  }
}
