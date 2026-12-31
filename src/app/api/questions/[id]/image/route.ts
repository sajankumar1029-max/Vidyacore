import { NextRequest, NextResponse } from "next/server";
import { requireApiUser, ADMIN_ROLES } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/**
 * Allows teachers & admins to trim/replace or remove a question's attached image
 * (e.g. removing duplicated question text leaked into a cropped diagram) directly
 * from Teacher Preview without re-uploading the entire paper.
 */
export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireApiUser([...ADMIN_ROLES, "TEACHER"]);
  if (error) return error;

  const { id } = await context.params;
  if (!id) {
    return NextResponse.json({ error: "Missing question ID." }, { status: 400 });
  }

  const existing = await prisma.question.findFirst({
    where: {
      id,
      ...(user.role === "SUPER_ADMIN" ? {} : { subject: { instituteId: user.instituteId } }),
    },
    select: { id: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "Question not found." }, { status: 404 });
  }

  const body = (await req.json()) as { imageUrl?: string | null };
  const nextUrl =
    body.imageUrl === null || body.imageUrl === "" || body.imageUrl === undefined
      ? null
      : String(body.imageUrl).trim();

  if (nextUrl && !nextUrl.startsWith("/api/files/") && !nextUrl.startsWith("https://")) {
    return NextResponse.json({ error: "Invalid image URL." }, { status: 400 });
  }

  const updated = await prisma.question.update({
    where: { id },
    data: { imageUrl: nextUrl },
    select: { id: true, imageUrl: true },
  });

  return NextResponse.json({ question: updated });
}
