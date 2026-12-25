import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { prisma } from "@/lib/prisma";

export async function POST(req: NextRequest) {
  try {
    const { email } = await req.json();
    if (!email || typeof email !== "string") {
      return NextResponse.json({ error: "Email is required" }, { status: 400 });
    }
    const user = await prisma.user.findUnique({ where: { email: email.trim().toLowerCase() } });
    if (user) {
      const resetToken = randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase();
      await prisma.user.update({
        where: { id: user.id },
        data: {
          resetToken,
          resetExpiry: new Date(Date.now() + 30 * 60 * 1000),
        },
      });
      return NextResponse.json({
        message: "Password reset code generated (in production this is emailed via SMTP).",
        devResetToken: resetToken,
      });
    }
    return NextResponse.json({
      message: "If an account exists for that email, a reset link has been queued.",
    });
  } catch {
    return NextResponse.json({ error: "Request failed" }, { status: 500 });
  }
}
