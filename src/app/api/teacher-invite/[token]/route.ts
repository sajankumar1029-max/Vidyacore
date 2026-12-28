import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { attachSessionCookie, createSession, hashPassword } from "@/lib/auth";
import { sendNotification, writeAuditLog } from "@/lib/audit";
import { formatTeachingSpecialization } from "@/lib/exam-tracks";
import { normalizeIndianPhone } from "@/lib/phone";
import { verifyDualOtpChallenge } from "@/lib/verification";
import {
  assignMatchingSubjectsToTeacher,
  extractSettingsObj,
  findInviteByRawToken,
  getInviteStatus,
  readInvitesFromSettings,
} from "@/lib/teacher-invites";

const onboardTeacherSchema = z.object({
  fullName: z.string().trim().min(2, "Please enter your full name.").max(100),
  email: z.string().trim().email("Please enter a valid email address."),
  phone: z.string().trim().min(10, "Please enter a valid 10-digit mobile number."),
  verificationToken: z.string().min(10, "Please verify both Email and Mobile OTPs first."),
  emailOtp: z.string().trim().regex(/^\d{6}$/, "Please enter the 6-digit Email OTP."),
  phoneOtp: z.string().trim().regex(/^\d{6}$/, "Please enter the 6-digit Mobile OTP."),
  password: z.string().min(6, "Password must be at least 6 characters.").max(100),
  teachingMedium: z.enum(["ENGLISH", "HINDI", "BOTH"]).default("ENGLISH"),
  teachingSections: z.record(z.string(), z.array(z.string())),
  qualification: z.string().trim().max(120).optional(),
  experienceYrs: z.coerce.number().int().min(0).max(60).optional().default(0),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    const found = await findInviteByRawToken(token);
    if (!found) {
      return NextResponse.json(
        { valid: false, status: "INVALID", error: "This invite link is invalid or no longer exists." },
        { status: 404 }
      );
    }

    const status = getInviteStatus(found.invite);
    if (status !== "ACTIVE") {
      const msg =
        status === "USED"
          ? "This invite link has already been used."
          : status === "REVOKED"
          ? "This invite link has been cancelled by the administrator."
          : "This invite link has expired. Please request a new link from the admin.";
      return NextResponse.json({ valid: false, status, error: msg }, { status: 410 });
    }

    return NextResponse.json({
      valid: true,
      status: "ACTIVE",
      instituteName: found.instituteName,
      label: found.invite.label,
      prefillEmail: found.invite.prefillEmail,
      expiresAt: found.invite.expiresAt,
      singleUse: found.invite.maxUses === 1,
    });
  } catch (err) {
    console.error("Teacher invite validate error:", err);
    return NextResponse.json(
      { valid: false, status: "ERROR", error: "Unable to verify invite link right now." },
      { status: 500 }
    );
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    const found = await findInviteByRawToken(token);
    if (!found) {
      return NextResponse.json(
        { error: "This invite link is invalid or no longer exists." },
        { status: 404 }
      );
    }

    const status = getInviteStatus(found.invite);
    if (status !== "ACTIVE") {
      const msg =
        status === "USED"
          ? "This invite link has already been used."
          : status === "REVOKED"
          ? "This invite link has been cancelled by the administrator."
          : "This invite link has expired. Please ask the admin for a fresh link.";
      return NextResponse.json({ error: msg }, { status: 410 });
    }

    const body = await req.json();
    const parsed = onboardTeacherSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid input." },
        { status: 400 }
      );
    }

    const email = parsed.data.email.toLowerCase();
    if (found.invite.prefillEmail && found.invite.prefillEmail.toLowerCase() !== email) {
      return NextResponse.json(
        {
          error: `This invite link was issued for ${found.invite.prefillEmail}. Please use that email address.`,
        },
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

    const otpCheck = await verifyDualOtpChallenge({
      token: parsed.data.verificationToken,
      purpose: "TEACHER_INVITE",
      email,
      phone: normalizedPhone,
      emailOtp: parsed.data.emailOtp,
      phoneOtp: parsed.data.phoneOtp,
    });
    if (!otpCheck.ok) {
      return NextResponse.json({ error: otpCheck.error }, { status: 400 });
    }

    const formattedSpecialization = formatTeachingSpecialization(
      parsed.data.teachingSections,
      parsed.data.teachingMedium
    );
    if (!formattedSpecialization) {
      return NextResponse.json(
        { error: "Please select at least one class/exam section and one subject." },
        { status: 400 }
      );
    }

    const existingUser = await prisma.user.findUnique({ where: { email } });
    if (existingUser) {
      return NextResponse.json(
        { error: "An account with this email already exists. Please sign in instead." },
        { status: 409 }
      );
    }

    const passwordHash = await hashPassword(parsed.data.password);
    const employeeCode = `FAC-${Math.floor(100 + Math.random() * 899)}-${Date.now()
      .toString(36)
      .slice(-3)
      .toUpperCase()}`;

    const txResult = await prisma.$transaction(async (tx) => {
      // Re-read invite inside transaction to guard against concurrent reuse
      const freshInst = await tx.institute.findUnique({
        where: { id: found.instituteId },
        select: { id: true, settings: true },
      });
      if (!freshInst) {
        throw new Error("INVITE_INSTITUTE_MISSING");
      }
      const freshSettings = extractSettingsObj(freshInst.settings);
      const freshInvites = readInvitesFromSettings(freshInst.settings);
      const targetIdx = freshInvites.findIndex((i) => i.id === found.invite.id);
      if (targetIdx < 0) throw new Error("INVITE_NOT_FOUND");
      const currentInvite = freshInvites[targetIdx];
      if (getInviteStatus(currentInvite) !== "ACTIVE") {
        throw new Error("INVITE_NO_LONGER_ACTIVE");
      }

      const newUser = await tx.user.create({
        data: {
          instituteId: found.instituteId,
          email,
          passwordHash,
          fullName: parsed.data.fullName,
          phone: normalizedPhone,
          phoneVerified: true,
          state: "Rajasthan",
          role: "TEACHER",
          isActive: true,
        },
      });

      const teacher = await tx.teacher.create({
        data: {
          userId: newUser.id,
          employeeCode,
          specialization: formattedSpecialization,
          qualification: parsed.data.qualification || null,
          experienceYrs: parsed.data.experienceYrs ?? 0,
        },
      });

      const assignedCount = await assignMatchingSubjectsToTeacher(tx, {
        instituteId: found.instituteId,
        teacherId: teacher.id,
        sectionsMap: parsed.data.teachingSections,
      });

      const nextInvites = freshInvites.map((inv) =>
        inv.id === currentInvite.id
          ? {
              ...inv,
              usedCount: inv.usedCount + 1,
              usedByEmails: [...(inv.usedByEmails || []), email],
            }
          : inv
      );

      await tx.institute.update({
        where: { id: found.instituteId },
        data: {
          settings: {
            ...freshSettings,
            teacherInvites: nextInvites,
          } as unknown as Prisma.InputJsonValue,
        },
      });

      return { newUser, teacher, assignedCount };
    });

    const { newUser, teacher, assignedCount } = txResult;

    const { token: sessionToken, expiresAt } = await createSession(newUser.id, "TEACHER", {
      userAgent: req.headers.get("user-agent") ?? undefined,
    });

    await Promise.all([
      writeAuditLog({
        instituteId: found.instituteId,
        userId: newUser.id,
        action: "TEACHER_JOINED_VIA_INVITE",
        entityType: "Teacher",
        entityId: teacher.id,
        details: {
          inviteId: found.invite.id,
          inviteLabel: found.invite.label,
          employeeCode,
          specialization: formattedSpecialization,
          assignedSubjectsCount: assignedCount,
        },
      }),
      writeAuditLog({
        instituteId: found.instituteId,
        userId: newUser.id,
        action: "EMAIL_PHONE_VERIFIED",
        entityType: "User",
        entityId: newUser.id,
        details: { email, phone: normalizedPhone, method: "TEACHER_INVITE_DUAL_OTP" },
      }),
    ]);

    // Notify institute admins about the newly joined teacher
    const admins = await prisma.user.findMany({
      where: {
        instituteId: found.instituteId,
        role: { in: ["SUPER_ADMIN", "INSTITUTE_ADMIN", "ACADEMIC_COORDINATOR"] },
        isActive: true,
      },
      select: { id: true },
    });
    await Promise.all(
      admins.map((admin) =>
        sendNotification({
          userId: admin.id,
          type: "ANNOUNCEMENT",
          title: "New Teacher Joined via Invite Link",
          message: `${newUser.fullName} (${employeeCode}) joined using "${found.invite.label}". ${formattedSpecialization}`,
          linkUrl: "/admin/users",
        })
      )
    );

    const res = NextResponse.json({
      ok: true,
      user: {
        id: newUser.id,
        email: newUser.email,
        fullName: newUser.fullName,
        role: newUser.role,
        phone: normalizedPhone,
        medium: parsed.data.teachingMedium,
        emailVerified: true,
        phoneVerified: true,
        teacherId: teacher.id,
      },
      redirectTo: "/teacher",
    });
    attachSessionCookie(res, sessionToken, expiresAt, req);
    const { attachTrustedDeviceCookie } = await import("@/lib/verification");
    await attachTrustedDeviceCookie(res, req, newUser.id, normalizedPhone);
    return res;
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "";
    if (message === "INVITE_NO_LONGER_ACTIVE") {
      return NextResponse.json(
        { error: "This invite link was just used or expired. Please request a new link." },
        { status: 410 }
      );
    }
    if (message === "INVITE_NOT_FOUND" || message === "INVITE_INSTITUTE_MISSING") {
      return NextResponse.json({ error: "Invite link is no longer valid." }, { status: 404 });
    }
    console.error("Teacher invite onboard error:", err);
    return NextResponse.json(
      { error: "Could not complete teacher registration. Please try again." },
      { status: 500 }
    );
  }
}
