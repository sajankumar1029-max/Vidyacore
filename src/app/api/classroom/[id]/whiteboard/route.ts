import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { requireApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { error } = await requireApiUser(["TEACHER", "SUPER_ADMIN", "INSTITUTE_ADMIN", "ACADEMIC_COORDINATOR"]);
  if (error) return error;

  const { id } = await context.params;
  const { strokes } = await req.json();
  await prisma.liveClass.update({
    where: { id },
    data: { whiteboardState: (strokes ?? []) as Prisma.InputJsonValue },
  });
  return NextResponse.json({ ok: true });
}
