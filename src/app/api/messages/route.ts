import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { sendNotification } from "@/lib/audit";

export async function GET() {
  const { user, error } = await requireApiUser();
  if (error) return error;

  const messages = await prisma.message.findMany({
    where: { OR: [{ senderId: user.id }, { receiverId: user.id }] },
    include: {
      sender: { select: { id: true, fullName: true, role: true } },
      receiver: { select: { id: true, fullName: true, role: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  return NextResponse.json({ messages });
}

export async function POST(req: NextRequest) {
  const { user, error } = await requireApiUser();
  if (error) return error;

  const { receiverId, subject, body } = await req.json();
  if (!receiverId || !body) {
    return NextResponse.json({ error: "Receiver and message body are required." }, { status: 400 });
  }
  const msg = await prisma.message.create({
    data: { senderId: user.id, receiverId, subject: subject || "Academic Note", body: String(body).trim() },
    include: { sender: { select: { fullName: true, role: true } }, receiver: { select: { fullName: true, role: true } } },
  });
  await sendNotification({
    userId: receiverId,
    type: "TEACHER_FEEDBACK",
    title: `New message from ${user.fullName}`,
    message: String(body).slice(0, 90),
    linkUrl: user.role === "PARENT" ? "/teacher" : "/parent",
  });
  return NextResponse.json({ message: msg }, { status: 201 });
}
