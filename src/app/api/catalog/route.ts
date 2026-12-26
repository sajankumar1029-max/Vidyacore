import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const { user, error } = await requireApiUser();
  if (error) return error;

  const courses = await prisma.course.findMany({ orderBy: { name: "asc" } });
  const subjects = await prisma.subject.findMany({
    include: {
      chapters: {
        orderBy: { orderIndex: "asc" },
        include: { topics: { orderBy: { orderIndex: "asc" } } },
      },
    },
    orderBy: { name: "asc" },
  });
  const batches = await prisma.batch.findMany({
    include: {
      course: { select: { name: true, examTrack: true } },
      classLevel: { select: { name: true } },
      _count: { select: { enrollments: true } },
    },
    orderBy: { name: "asc" },
  });
  const classes = await prisma.classLevel.findMany({ orderBy: { level: "asc" } });
  const sessions = await prisma.academicSession.findMany({ orderBy: { startDate: "desc" } });
  const teachers = await prisma.teacher.findMany({
    include: { user: { select: { id: true, fullName: true, email: true } } },
  });
  const institutes =
    user.role === "SUPER_ADMIN" || user.role === "INSTITUTE_ADMIN"
      ? await prisma.institute.findMany({ orderBy: { name: "asc" } })
      : await prisma.institute.findMany({ where: { id: user.instituteId } });

  return NextResponse.json({
    courses,
    subjects,
    batches,
    classes,
    sessions,
    teachers,
    institutes,
  });
}
