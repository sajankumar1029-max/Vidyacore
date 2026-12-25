import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const { user, error } = await requireApiUser();
  if (error) return error;

  const [courses, subjects, batches, classes, sessions, teachers, institutes] =
    await Promise.all([
      prisma.course.findMany({ orderBy: { name: "asc" } }),
      prisma.subject.findMany({
        include: {
          chapters: {
            orderBy: { orderIndex: "asc" },
            include: { topics: { orderBy: { orderIndex: "asc" } } },
          },
        },
        orderBy: { name: "asc" },
      }),
      prisma.batch.findMany({
        include: {
          course: { select: { name: true, examTrack: true } },
          classLevel: { select: { name: true } },
          _count: { select: { enrollments: true } },
        },
        orderBy: { name: "asc" },
      }),
      prisma.classLevel.findMany({ orderBy: { level: "asc" } }),
      prisma.academicSession.findMany({ orderBy: { startDate: "desc" } }),
      prisma.teacher.findMany({
        include: { user: { select: { id: true, fullName: true, email: true } } },
      }),
      user.role === "SUPER_ADMIN" || user.role === "INSTITUTE_ADMIN"
        ? prisma.institute.findMany({ orderBy: { name: "asc" } })
        : prisma.institute.findMany({ where: { id: user.instituteId } }),
    ]);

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
