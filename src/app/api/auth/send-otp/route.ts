import { NextRequest, NextResponse } from "next/server";
import { createHash, randomInt } from "crypto";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { verifyPassword } from "@/lib/auth";
import { normalizeIndianPhone } from "@/lib/phone";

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

    // Generate cryptographically random 6-digit OTP and store ONLY its SHA-256 hash
    const otp = String(randomInt(100000, 999999));
    const otpCodeHash = createHash("sha256").update(`${user.id}:${otp}`).digest("hex");
    const otpExpiry = new Date(Date.now() + 5 * 60 * 1000); // 5 minutes

    await prisma.user.update({
      where: { id: user.id },
      data: {
        phone: normalizedPhone,
        otpCodeHash,
        otpExpiry,
      },
    });

    // Optional live SMS gateway webhook (MSG91 / Twilio / Fast2SMS adapter)
    let smsDelivered = false;
    if (process.env.SMS_WEBHOOK_URL) {
      try {
        const smsRes = await fetch(process.env.SMS_WEBHOOK_URL, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(process.env.SMS_API_KEY ? { Authorization: `Bearer ${process.env.SMS_API_KEY}` } : {}),
          },
          body: JSON.stringify({
            to: normalizedPhone,
            message: `Your VidyaCore login OTP is ${otp}. Valid for 5 minutes. Do not share.`,
          }),
        });
        smsDelivered = smsRes.ok;
      } catch (smsErr) {
        console.error("SMS webhook failed:", smsErr);
      }
    }

    const maskedPhone = `${normalizedPhone.slice(0, 5)}•••••${normalizedPhone.slice(-2)}`;
    return NextResponse.json({
      ok: true,
      maskedPhone,
      expiresInSec: 300,
      smsMode: smsDelivered ? "LIVE" : "DEMO",
      message: smsDelivered
        ? `6-digit OTP sent to ${maskedPhone}.`
        : `OTP generated for ${maskedPhone}. (Connect SMS_WEBHOOK_URL for live SMS delivery.)`,
      ...(!smsDelivered ? { devOtp: otp } : {}),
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
    return NextResponse.json({ error: "Failed to send OTP. Please try again." }, { status: 500 });
  }
}
