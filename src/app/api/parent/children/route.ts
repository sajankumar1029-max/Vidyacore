import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import { findVerifiedStudent } from "@/lib/student-lookup";

const linkChildSchema = z.object({
  studentId: z.string().min(3, "Enter a valid Student ID / Roll Number."),
  studentName: z.string().min(2, "Enter the student's full name."),
  relationship: z.string().min(2).max(40).optional(),
});

export async function POST(req: NextRequest) {
  const { user, error } = await requireApiUser(["PARENT"]);
  if (error) return error;

  try {
    let parentId = user.parentId;
    if (!parentId) {
      const created = await prisma.parent.upsert({
        where: { userId: user.id },
        update: {},
        create: { userId: user.id },
      });
      parentId = created.id;
    }

    const body = await req.json();
    const parsed = linkChildSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Enter both student name and Student ID." },
        { status: 400 }
      );
    }

    const verified = await findVerifiedStudent(
      parsed.data.studentId,
      parsed.data.studentName
    );
    if (!verified) {
      return NextResponse.json(
        {
          error: "No active student matched both that exact Name and Student ID / Roll Number.",
        },
        { status: 404 }
      );
    }

    const existingCount = await prisma.parentStudentRelation.count({
      where: { parentId },
    });

    await prisma.parentStudentRelation.upsert({
      where: {
        parentId_studentId: {
          parentId,
          studentId: verified.studentDbId,
        },
      },
      update: {
        ...(parsed.data.relationship ? { relationship: parsed.data.relationship } : {}),
      },
      create: {
        parentId,
        studentId: verified.studentDbId,
        relationship: parsed.data.relationship || "Parent",
        isPrimary: existingCount === 0,
      },
    });

    await writeAuditLog({
      instituteId: user.instituteId,
      userId: user.id,
      action: "PARENT_CHILD_LINKED",
      entityType: "ParentStudentRelation",
      entityId: verified.studentDbId,
      details: {
        rollNumber: verified.rollNumber,
        studentName: verified.fullName,
      },
    });

    return NextResponse.json(
      {
        ok: true,
        child: {
          id: verified.studentDbId,
          rollNumber: verified.rollNumber,
          fullName: verified.fullName,
          batchName: verified.batchName,
          targetExam: verified.targetExam,
          medium: verified.medium,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("Link child error:", err);
    return NextResponse.json(
      { error: "Unable to link child account right now." },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const { user, error } = await requireApiUser(["PARENT"]);
  if (error) return error;

  if (!user.parentId) {
    return NextResponse.json({ error: "Parent profile not found." }, { status: 404 });
  }
  const studentId = req.nextUrl.searchParams.get("studentId")?.trim();
  if (!studentId) {
    return NextResponse.json({ error: "studentId is required." }, { status: 400 });
  }

  await prisma.parentStudentRelation.deleteMany({
    where: {
      parentId: user.parentId,
      studentId,
    },
  });

  await writeAuditLog({
    instituteId: user.instituteId,
    userId: user.id,
    action: "PARENT_CHILD_UNLINKED",
    entityType: "ParentStudentRelation",
    entityId: studentId,
  });

  return NextResponse.json({ ok: true });
}
