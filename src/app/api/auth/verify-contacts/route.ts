import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { normalizeIndianPhone } from "@/lib/phone";
import { writeAuditLog } from "@/lib/audit";
import { attachTrustedDeviceCookie, verifyDualOtpChallenge } from "@/lib/verification";

const verifySchema = z.object({
  phone: z.string().trim().min(10, "Please enter a valid 10-digit mobile number."),
  challengeToken: z.string().min(10, "Please request Email and Mobile OTPs first."),
  emailOtp: z.string().trim().regex(/^\d{6}$/, "Please enter the 6-digit Email OTP."),
  phoneOtp: z.string().trim().regex(/^\d{6}$/, "Please enter the 6-digit Mobile OTP."),
});

export async function POST(req: NextRequest) {
  const { user, error } = await requireApiUser();
  if (error) return error;

  try {
    const body = await req.json();
    const parsed = verifySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Please enter both 6-digit OTP codes." },
        { status: 400 }
      );
    }

    const normalizedPhone = normalizeIndianPhone(parsed.data.phone);
    if (!normalizedPhone) {
      return NextResponse.json(
        { error: "Please enter a valid 10-digit Indian mobile number." },
        { status: 400 }
      );
    }

    const check = await verifyDualOtpChallenge({
      token: parsed.data.challengeToken,
      purpose: "VERIFY_CONTACTS",
      email: user.email,
      phone: normalizedPhone,
      emailOtp: parsed.data.emailOtp,
      phoneOtp: parsed.data.phoneOtp,
    });

    if (!check.ok) {
      return NextResponse.json({ error: check.error }, { status: 400 });
    }

    await prisma.user.update({
      where: { id: user.id },
      data: {
        phone: normalizedPhone,
        phoneVerified: true,
      },
    });

    await writeAuditLog({
      instituteId: user.instituteId,
      userId: user.id,
      action: "EMAIL_PHONE_VERIFIED",
      entityType: "User",
      entityId: user.id,
      details: {
        email: user.email.toLowerCase(),
        phone: normalizedPhone,
        method: "IN_APP_GATE",
      },
    });

    const res = NextResponse.json({
      ok: true,
      user: {
        ...user,
        phone: normalizedPhone,
        emailVerified: true,
        phoneVerified: true,
      },
    });
    await attachTrustedDeviceCookie(res, req, user.id, normalizedPhone);
    return res;
  } catch (err) {
    console.error("Verify contacts error:", err);
    return NextResponse.json(
      { error: "Could not verify email and mobile right now. Please try again." },
      { status: 500 }
    );
  }
}
