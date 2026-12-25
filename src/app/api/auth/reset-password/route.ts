import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/auth";

export async function POST(req: NextRequest) {
  try {
    const { email, resetToken, newPassword } = await req.json();
    if (!email || !resetToken || !newPassword || newPassword.length < 6) {
      return NextResponse.json({ error: "Valid email, token, and password (min 6 chars) required." }, { status: 400 });
    }
    const user = await prisma.user.findUnique({ where: { email: email.trim().toLowerCase() } });
    if (!user || user.resetToken !== resetToken.trim().toUpperCase() || !user.resetExpiry || user.resetExpiry < new Date()) {
      return NextResponse.json({ error: "Invalid or expired reset code." }, { status: 400 });
    }
    const passwordHash = await hashPassword(newPassword);
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash, resetToken: null, resetExpiry: null },
    });
    await prisma.session.deleteMany({ where: { userId: user.id } });
    return NextResponse.json({ message: "Password updated successfully. Please sign in." });
  } catch {
    return NextResponse.json({ error: "Failed to reset password" }, { status: 500 });
  }
}
