import { NextRequest, NextResponse } from "next/server";
import { requireApiUser, isAdminRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function PATCH(req: NextRequest) {
  const { user, error } = await requireApiUser();
  if (error) return error;

  const body = await req.json();
  const medium = String(body.medium || "").toUpperCase() === "HINDI" ? "HINDI" : "ENGLISH";

  // Admin can update any student's medium; student can update own medium only if allowed
  const targetStudentId =
    isAdminRole(user.role) && body.studentId ? String(body.studentId) : user.studentId;

  if (targetStudentId) {
    await prisma.student.update({
      where: { id: targetStudentId },
      data: { medium },
    });
  }

  return NextResponse.json({ ok: true, medium });
}
