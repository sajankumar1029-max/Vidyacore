import { NextRequest, NextResponse } from "next/server";
import { AttendanceStatus } from "@prisma/client";
import { requireApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { notifyStudentAndParents } from "@/lib/audit";

export async function GET(req: NextRequest) {
  const { error } = await requireApiUser();
  if (error) return error;
  const batchId = req.nextUrl.searchParams.get("batchId");
  const records = await prisma.attendance.findMany({
    where: batchId ? { batchId } : {},
    include: {
      student: { include: { user: { select: { fullName: true } } } },
      batch: { select: { name: true } },
    },
    orderBy: { date: "desc" },
    take: 120,
  });
  return NextResponse.json({ records });
}

export async function POST(req: NextRequest) {
  const { user, error } = await requireApiUser(["TEACHER", "SUPER_ADMIN", "INSTITUTE_ADMIN", "ACADEMIC_COORDINATOR"]);
  if (error) return error;

  const { batchId, date, entries, sessionTag = "Regular Lecture" } = await req.json();
  const dt = date ? new Date(date) : new Date();

  const created = [];
  for (const e of (entries as Array<{ studentId: string; status: AttendanceStatus }>) || []) {
    const rec = await prisma.attendance.create({
      data: {
        batchId,
        studentId: e.studentId,
        markedById: user.teacherId ?? undefined,
        date: dt,
        status: e.status,
        sessionTag,
      },
    });
    created.push(rec);
    if (e.status === "ABSENT") {
      await notifyStudentAndParents({
        studentId: e.studentId,
        type: "ATTENDANCE",
        title: "Absence Marked",
        message: `Marked absent on ${dt.toLocaleDateString("en-IN")} (${sessionTag}).`,
        studentLink: "/student",
        parentLink: "/parent",
      });
    }
  }
  return NextResponse.json({ count: created.length }, { status: 201 });
}
