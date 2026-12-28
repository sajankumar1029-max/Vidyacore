import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { normalizeIndianPhone } from "@/lib/phone";
import {
  createDualOtpChallenge,
  generateDualOtp,
  generateOtpCode,
  maskEmail,
  maskPhone,
  OtpPurpose,
  sendVerificationEmail,
  sendVerificationSms,
} from "@/lib/verification";

const sendVerificationSchema = z.object({
  purpose: z.enum(["REGISTER", "TEACHER_INVITE", "VERIFY_CONTACTS", "CHANGE_PHONE"]),
  email: z.string().trim().email("Please enter a valid email address.").optional(),
  phone: z.string().trim().min(10, "Please enter a valid 10-digit mobile number."),
});

const PURPOSE_LABELS: Record<OtpPurpose, string> = {
  REGISTER: "registration",
  TEACHER_INVITE: "teacher onboarding",
  VERIFY_CONTACTS: "account verification",
  CHANGE_PHONE: "mobile number update",
};

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = sendVerificationSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Please enter valid email and mobile details." },
        { status: 400 }
      );
    }

    const { purpose } = parsed.data;
    const normalizedPhone = normalizeIndianPhone(parsed.data.phone);
    if (!normalizedPhone) {
      return NextResponse.json(
        { error: "Please enter a valid 10-digit Indian mobile number (e.g. 9876543210)." },
        { status: 400 }
      );
    }

    let targetEmail = parsed.data.email?.toLowerCase() || "";

    if (purpose === "VERIFY_CONTACTS" || purpose === "CHANGE_PHONE") {
      const sessionUser = await getCurrentUser();
      if (!sessionUser) {
        return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
      }
      targetEmail = sessionUser.email.toLowerCase();
    } else {
      if (!targetEmail) {
        return NextResponse.json(
          { error: "Please enter a valid email address." },
          { status: 400 }
        );
      }
      if (purpose === "REGISTER" || purpose === "TEACHER_INVITE") {
        const exists = await prisma.user.findUnique({
          where: { email: targetEmail },
          select: { id: true },
        });
        if (exists) {
          return NextResponse.json(
            { error: "An account with this email already exists. Please sign in instead." },
            { status: 409 }
          );
        }
      }
    }

    const label = PURPOSE_LABELS[purpose];

    if (purpose === "CHANGE_PHONE") {
      const phoneOtp = generateOtpCode();
      const [challenge, smsDelivered] = await Promise.all([
        createDualOtpChallenge({
          purpose,
          email: targetEmail,
          phone: normalizedPhone,
          phoneOtp,
        }),
        sendVerificationSms({ to: normalizedPhone, otp: phoneOtp, label }),
      ]);

      return NextResponse.json({
        ok: true,
        challengeToken: challenge.token,
        maskedPhone: maskPhone(normalizedPhone),
        phoneMode: smsDelivered ? "LIVE" : "DEMO",
        expiresInSec: 300,
        message: smsDelivered
          ? `6-digit Mobile OTP sent to ${maskPhone(normalizedPhone)}.`
          : `Mobile OTP generated for ${maskPhone(normalizedPhone)}. (Configure SMS_WEBHOOK_URL for live SMS.)`,
        ...(!smsDelivered ? { devPhoneOtp: phoneOtp } : {}),
      });
    }

    const { emailOtp, phoneOtp } = generateDualOtp();
    const [challenge, emailDelivered, smsDelivered] = await Promise.all([
      createDualOtpChallenge({
        purpose,
        email: targetEmail,
        phone: normalizedPhone,
        emailOtp,
        phoneOtp,
      }),
      sendVerificationEmail({ to: targetEmail, otp: emailOtp, label }),
      sendVerificationSms({ to: normalizedPhone, otp: phoneOtp, label }),
    ]);

    const maskedE = maskEmail(targetEmail);
    const maskedP = maskPhone(normalizedPhone);

    return NextResponse.json({
      ok: true,
      challengeToken: challenge.token,
      maskedEmail: maskedE,
      maskedPhone: maskedP,
      emailMode: emailDelivered ? "LIVE" : "DEMO",
      phoneMode: smsDelivered ? "LIVE" : "DEMO",
      expiresInSec: 300,
      message: `Verification OTPs sent to ${maskedE} and ${maskedP}. Both codes are required.`,
      ...(!emailDelivered ? { devEmailOtp: emailOtp } : {}),
      ...(!smsDelivered ? { devPhoneOtp: phoneOtp } : {}),
    });
  } catch (err) {
    console.error("Send verification OTP error:", err);
    return NextResponse.json(
      { error: "Unable to send verification OTPs right now. Please try again." },
      { status: 500 }
    );
  }
}
