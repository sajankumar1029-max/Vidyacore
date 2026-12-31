import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { attachSessionCookie, createSession, isAdminRole, verifyPassword } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { getDashboardPathForRole } from "@/lib/utils";
import { normalizeIndianPhone } from "@/lib/phone";
import {
  attachTrustedDeviceCookie,
  generateDualOtp,
  hashOtp,
  isTrustedDeviceForUser,
  maskEmail,
  maskPhone,
  packLoginOtpHashes,
  safeEqualHex,
  sendVerificationEmail,
  sendVerificationSms,
  unpackLoginOtpHashes,
} from "@/lib/verification";

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(4),
  phone: z.string().min(10, "Mobile number is mandatory for login."),
  emailOtp: z.string().optional(),
  phoneOtp: z.string().optional(),
  portal: z.enum(["DEFAULT", "SCHOOL"]).optional().default("DEFAULT"),
  schoolCode: z.string().trim().max(30).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Email, password, and 10-digit mobile number are required.",
        },
        { status: 400 }
      );
    }

    const normalizedPhone = normalizeIndianPhone(parsed.data.phone);
    if (!normalizedPhone) {
      return NextResponse.json(
        { error: "Please enter a valid 10-digit mobile number." },
        { status: 400 }
      );
    }

    const email = parsed.data.email.trim().toLowerCase();
    const user = await prisma.user.findUnique({
      where: { email },
      include: {
        institute: { select: { id: true, name: true, code: true, isActive: true } },
        studentProfile: { select: { id: true, rollNumber: true, medium: true } },
        teacherProfile: { select: { id: true, employeeCode: true } },
        parentProfile: { select: { id: true } },
      },
    });

    if (!user || !(await verifyPassword(parsed.data.password, user.passwordHash))) {
      return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
    }

    if (user.role !== "SUPER_ADMIN" && !user.institute.isActive) {
      return NextResponse.json(
        {
          error:
            "Your School / Institute registration is awaiting Super Admin approval. Once approved, you can sign in.",
        },
        { status: 403 }
      );
    }

    if (!user.isActive) {
      return NextResponse.json(
        {
          error:
            user.role === "TEACHER"
              ? "Your Teacher account is awaiting Super Admin approval. Once approved, you can sign in."
              : user.role === "STUDENT"
              ? "Your account is awaiting School Admin approval (or is deactivated). Once approved, you can sign in."
              : "This account is awaiting Super Admin approval (or is deactivated). Contact your administrator.",
        },
        { status: 403 }
      );
    }

    // Strict School / Institute portal enforcement
    const isSchoolPortal = parsed.data.portal === "SCHOOL";
    if (isSchoolPortal) {
      if (!isAdminRole(user.role)) {
        return NextResponse.json(
          {
            error:
              "This login is only for School / Institute administrators. Please use the Student, Teacher & Parent login instead.",
          },
          { status: 403 }
        );
      }
      const typedCode = parsed.data.schoolCode?.trim().toUpperCase();
      if (
        typedCode &&
        user.role !== "SUPER_ADMIN" &&
        user.institute.code.toUpperCase() !== typedCode
      ) {
        return NextResponse.json(
          {
            error:
              "School Code does not match this administrator account. Please check your School Code.",
          },
          { status: 403 }
        );
      }
    }

    // Check if this browser/device is ALREADY verified & trusted for this user + phone
    const deviceTrusted = await isTrustedDeviceForUser(req, user.id, normalizedPhone);
    let alreadyVerifiedContact = false;
    if (deviceTrusted && user.phoneVerified) {
      const ev = await prisma.auditLog.findFirst({
        where: { userId: user.id, action: "EMAIL_PHONE_VERIFIED" },
        select: { id: true },
      });
      alreadyVerifiedContact = Boolean(ev);
    }

    const canSkipOtp = deviceTrusted && alreadyVerifiedContact;
    const emailOtpInput = parsed.data.emailOtp?.trim() || "";
    const phoneOtpInput = parsed.data.phoneOtp?.trim() || "";

    if (!canSkipOtp) {
      // New device (1st login on this device) or unverified contact -> BOTH Email + Mobile OTP required!
      if (!emailOtpInput && !phoneOtpInput) {
        const { emailOtp, phoneOtp } = generateDualOtp();
        const emailHash = hashOtp(`login-email:${user.id}`, emailOtp);
        const phoneHash = hashOtp(`login-phone:${user.id}`, phoneOtp);
        const otpCodeHash = packLoginOtpHashes(emailHash, phoneHash);
        const otpExpiry = new Date(Date.now() + 5 * 60 * 1000);

        await prisma.user.update({
          where: { id: user.id },
          data: {
            phone: normalizedPhone,
            otpCodeHash,
            otpExpiry,
          },
        });

        const [emailDelivered, smsDelivered] = await Promise.all([
          sendVerificationEmail({ to: user.email, otp: emailOtp, label: "new device login" }),
          sendVerificationSms({ to: normalizedPhone, otp: phoneOtp, label: "new device login" }),
        ]);

        const maskedE = maskEmail(user.email);
        const maskedP = maskPhone(normalizedPhone);

        return NextResponse.json({
          requiresOtp: true,
          maskedEmail: maskedE,
          maskedPhone: maskedP,
          emailMode: emailDelivered ? "LIVE" : "DEMO",
          phoneMode: smsDelivered ? "LIVE" : "DEMO",
          expiresInSec: 300,
          message: `New device detected — please verify the 6-digit OTPs sent to ${maskedE} and ${maskedP}. You won't be asked again on this device.`,
          ...(!emailDelivered ? { devEmailOtp: emailOtp } : {}),
          ...(!smsDelivered ? { devPhoneOtp: phoneOtp } : {}),
        });
      }

      if (!/^\d{6}$/.test(emailOtpInput)) {
        return NextResponse.json(
          { error: "Please enter the valid 6-digit Email OTP." },
          { status: 400 }
        );
      }
      if (!/^\d{6}$/.test(phoneOtpInput)) {
        return NextResponse.json(
          { error: "Please enter the valid 6-digit Mobile OTP." },
          { status: 400 }
        );
      }

      if (!user.otpCodeHash || !user.otpExpiry || user.otpExpiry < new Date()) {
        return NextResponse.json(
          { error: "OTPs have expired or were not requested. Please click Resend OTPs." },
          { status: 401 }
        );
      }

      const packed = unpackLoginOtpHashes(user.otpCodeHash);
      if (!packed) {
        return NextResponse.json(
          { error: "Please request fresh Email and Mobile OTPs to continue." },
          { status: 401 }
        );
      }

      const expectedEmailHash = hashOtp(`login-email:${user.id}`, emailOtpInput);
      const expectedPhoneHash = hashOtp(`login-phone:${user.id}`, phoneOtpInput);

      if (!safeEqualHex(packed.emailHash, expectedEmailHash)) {
        return NextResponse.json(
          { error: "Invalid 6-digit Email OTP. Please check your email and try again." },
          { status: 401 }
        );
      }
      if (!safeEqualHex(packed.phoneHash, expectedPhoneHash)) {
        return NextResponse.json(
          { error: "Invalid 6-digit Mobile OTP. Please check your SMS and try again." },
          { status: 401 }
        );
      }
    }

    const [{ token, expiresAt }] = await Promise.all([
      createSession(user.id, user.role, {
        userAgent: req.headers.get("user-agent") ?? undefined,
        ipAddress: req.headers.get("x-forwarded-for") ?? undefined,
      }),
      prisma.user.update({
        where: { id: user.id },
        data: {
          phone: normalizedPhone,
          phoneVerified: true,
          lastLoginAt: new Date(),
          ...(!canSkipOtp ? { otpCodeHash: null, otpExpiry: null } : {}),
        },
      }),
      ...(!canSkipOtp
        ? [
            writeAuditLog({
              instituteId: user.instituteId,
              userId: user.id,
              action: "EMAIL_PHONE_VERIFIED",
              entityType: "User",
              entityId: user.id,
              details: { email: user.email, phone: normalizedPhone, method: "NEW_DEVICE_DUAL_OTP" },
            }),
          ]
        : [
            writeAuditLog({
              instituteId: user.instituteId,
              userId: user.id,
              action: "USER_LOGIN_TRUSTED_DEVICE",
              entityType: "User",
              entityId: user.id,
              details: { email: user.email, phone: normalizedPhone },
            }),
          ]),
    ]);

    const res = NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        phone: normalizedPhone,
        instituteName: user.institute.name,
        avatarUrl: user.avatarUrl,
        medium: user.studentProfile?.medium || "ENGLISH",
        emailVerified: true,
        phoneVerified: true,
        studentId: user.studentProfile?.id ?? null,
        teacherId: user.teacherProfile?.id ?? null,
        parentId: user.parentProfile?.id ?? null,
      },
      trustedDevice: true,
      skippedOtp: canSkipOtp,
      redirectTo: isSchoolPortal
        ? user.role === "SUPER_ADMIN"
          ? "/admin/schools"
          : `/admin/schools/${user.institute.id}`
        : getDashboardPathForRole(user.role),
    });

    attachSessionCookie(res, token, expiresAt, req);
    await attachTrustedDeviceCookie(res, req, user.id, normalizedPhone);
    return res;
  } catch (err: unknown) {
    console.error("Login error:", err);
    const e = err as { code?: string; name?: string };
    if (
      e?.name === "PrismaClientInitializationError" ||
      e?.code === "P1000" ||
      e?.code === "P1001" ||
      e?.code === "P1002"
    ) {
      return NextResponse.json(
        {
          error:
            "Database connection failed. On Vercel + Supabase, use the Transaction Pooler DATABASE_URL (port 6543 with ?pgbouncer=true) and check /api/health for exact diagnostics.",
        },
        { status: 503 }
      );
    }
    if (e?.code === "P2021" || e?.code === "P2022") {
      return NextResponse.json(
        {
          error:
            "Database migration needed. Run supabase/migration_features.sql in Supabase SQL Editor.",
        },
        { status: 503 }
      );
    }
    return NextResponse.json({ error: "Unable to sign in right now. Please try again." }, { status: 500 });
  }
}
