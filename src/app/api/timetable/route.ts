import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(req: NextRequest) {
  const { error } = await requireApiUser();
  if (error) return error;
  const batchId = req.nextUrl.searchParams.get("batchId");
  const slots = await prisma.timetable.findMany({
    where: batchId ? { batchId } : {},
    include: {
      batch: { select: { name: true } },
      subject: { select: { name: true, color: true } },
      teacher: { include: { user: { select: { fullName: true } } } },
    },
    orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }],
  });
  return NextResponse.json({ slots });
}

export async function POST(req: NextRequest) {
  const { error } = await requireApiUser(["SUPER_ADMIN", "INSTITUTE_ADMIN", "ACADEMIC_COORDINATOR", "TEACHER"]);
  if (error) return error;
  const body = await req.json();
  const slot = await prisma.timetable.create({
    data: {
      batchId: body.batchId,
      subjectId: body.subjectId,
      teacherId: body.teacherId,
      dayOfWeek: Number(body.dayOfWeek),
      startTime: body.startTime,
      endTime: body.endTime,
      room: body.room || "Online Studio",
      isOnline: body.isOnline !== false,
    },
  });
  return NextResponse.json({ slot }, { status: 201 });
}
