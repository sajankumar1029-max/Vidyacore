import { NextRequest, NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { requireApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const { user, error } = await requireApiUser();
  if (error) return error;
  const announcements = await prisma.announcement.findMany({
    where: { instituteId: user.instituteId },
    include: { author: { select: { fullName: true } }, batch: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
    take: 25,
  });
  return NextResponse.json({ announcements });
}

export async function POST(req: NextRequest) {
  const { user, error } = await requireApiUser(["SUPER_ADMIN", "INSTITUTE_ADMIN", "ACADEMIC_COORDINATOR", "TEACHER"]);
  if (error) return error;
  const body = await req.json();
  const ann = await prisma.announcement.create({
    data: {
      instituteId: user.instituteId,
      batchId: body.batchId || undefined,
      authorId: user.id,
      title: body.title,
      content: body.content,
      priority: body.priority || "NORMAL",
      targetRoles: (body.targetRoles || ["STUDENT", "PARENT", "TEACHER"]) as UserRole[],
    },
  });
  return NextResponse.json({ announcement: ann }, { status: 201 });
}
