import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { verifyPassword } from "@/lib/auth";
import { normalizeIndianPhone } from "@/lib/phone";
import {
  generateDualOtp,
  hashOtp,
  maskEmail,
  maskPhone,
  packLoginOtpHashes,
  sendVerificationEmail,
  sendVerificationSms,
} from "@/lib/verification";

const sendOtpSchema = z.object({
  email: z.string().email(),
  password: z.string().min(4),
  phone: z.string().min(10, "Enter a valid 10-digit mobile number."),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = sendOtpSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Please enter valid email, password, and 10-digit mobile number." },
        { status: 400 }
      );
    }

    const normalizedPhone = normalizeIndianPhone(parsed.data.phone);
    if (!normalizedPhone) {
      return NextResponse.json(
        { error: "Please enter a valid 10-digit Indian mobile number (e.g. 9876543210)." },
        { status: 400 }
      );
    }

    const email = parsed.data.email.trim().toLowerCase();
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user || !(await verifyPassword(parsed.data.password, user.passwordHash))) {
      return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
    }
    if (!user.isActive) {
      return NextResponse.json(
        { error: "This account is deactivated. Contact your institute administrator." },
        { status: 403 }
      );
    }

    // Generate two distinct 6-digit OTPs (Email + Mobile) and store ONLY their SHA-256 hashes
    const { emailOtp, phoneOtp } = generateDualOtp();
    const emailHash = hashOtp(`login-email:${user.id}`, emailOtp);
    const phoneHash = hashOtp(`login-phone:${user.id}`, phoneOtp);
    const otpCodeHash = packLoginOtpHashes(emailHash, phoneHash);
    const otpExpiry = new Date(Date.now() + 5 * 60 * 1000); // 5 minutes

    await prisma.user.update({
      where: { id: user.id },
      data: {
        phone: normalizedPhone,
        otpCodeHash,
        otpExpiry,
      },
    });

    const [emailDelivered, smsDelivered] = await Promise.all([
      sendVerificationEmail({ to: user.email, otp: emailOtp, label: "login" }),
      sendVerificationSms({ to: normalizedPhone, otp: phoneOtp, label: "login" }),
    ]);

    const maskedE = maskEmail(user.email);
    const maskedP = maskPhone(normalizedPhone);

    return NextResponse.json({
      ok: true,
      maskedEmail: maskedE,
      maskedPhone: maskedP,
      expiresInSec: 300,
      emailMode: emailDelivered ? "LIVE" : "DEMO",
      phoneMode: smsDelivered ? "LIVE" : "DEMO",
      smsMode: smsDelivered ? "LIVE" : "DEMO",
      message: `6-digit OTPs sent to both ${maskedE} and ${maskedP}. Both codes are required to sign in.`,
      ...(!emailDelivered ? { devEmailOtp: emailOtp } : {}),
      ...(!smsDelivered ? { devPhoneOtp: phoneOtp, devOtp: phoneOtp } : {}),
    });
  } catch (err: unknown) {
    console.error("Send OTP error:", err);
    const e = err as { code?: string; name?: string };
    if (e?.name === "PrismaClientInitializationError" || e?.code === "P1000" || e?.code === "P1001" || e?.code === "P1002") {
      return NextResponse.json(
        { error: "Database connection failed. Check /api/health for exact diagnostics." },
        { status: 503 }
      );
    }
    if (e?.code === "P2021" || e?.code === "P2022") {
      return NextResponse.json(
        { error: "Database needs the latest migration (supabase/migration_features.sql)." },
        { status: 503 }
      );
    }
    return NextResponse.json({ error: "Failed to send OTPs. Please try again." }, { status: 500 });
  }
}
