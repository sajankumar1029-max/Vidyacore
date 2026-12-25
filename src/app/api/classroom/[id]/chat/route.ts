import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { error } = await requireApiUser();
  if (error) return error;

  const { id } = await context.params;
  const messages = await prisma.liveChatMessage.findMany({
    where: { liveClassId: id },
    include: { user: { select: { fullName: true, role: true } } },
    orderBy: { createdAt: "asc" },
    take: 100,
  });
  return NextResponse.json({ messages });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireApiUser();
  if (error) return error;

  const { id } = await context.params;
  const { content, isDoubt = false } = await req.json();
  if (!content || !String(content).trim()) {
    return NextResponse.json({ error: "Message required" }, { status: 400 });
  }
  const msg = await prisma.liveChatMessage.create({
    data: {
      liveClassId: id,
      userId: user.id,
      content: String(content).trim(),
      isDoubt: !!isDoubt,
    },
    include: { user: { select: { fullName: true, role: true } } },
  });
  return NextResponse.json({ message: msg }, { status: 201 });
}
