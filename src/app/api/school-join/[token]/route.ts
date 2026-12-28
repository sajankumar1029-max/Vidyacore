import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { ExamTrack, Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/auth";
import { sendNotification, writeAuditLog } from "@/lib/audit";
import { normalizeIndianPhone } from "@/lib/phone";
import { verifyDualOtpChallenge } from "@/lib/verification";
import {
  extractInstituteSettings,
  findSchoolInviteByToken,
  getSchoolInviteStatus,
  PendingStudentApprovalRecord,
  readPendingApprovals,
  readStudentInvites,
} from "@/lib/school-student-invites";

const joinSchema = z.object({
  fullName: z.string().trim().min(2, "Please enter your full name.").max(100),
  email: z.string().trim().email("Please enter a valid email address."),
  phone: z.string().trim().min(10, "Please enter a valid 10-digit mobile number."),
  password: z.string().min(6, "Password must be at least 6 characters.").max(100),
  classLevelId: z.string().optional().nullable(),
  medium: z.enum(["ENGLISH", "HINDI"]).default("ENGLISH"),
  targetExam: z.nativeEnum(ExamTrack).optional().default("CBSE"),
  guardianContact: z.string().trim().max(20).optional(),
  verificationToken: z.string().min(10, "Please verify both Email and Mobile OTPs first."),
  emailOtp: z.string().trim().regex(/^\d{6}$/, "Please enter the 6-digit Email OTP."),
  phoneOtp: z.string().trim().regex(/^\d{6}$/, "Please enter the 6-digit Mobile OTP."),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    const found = await findSchoolInviteByToken(token);
    if (!found) {
      return NextResponse.json(
        { valid: false, status: "INVALID", error: "This school joining link is invalid or no longer exists." },
        { status: 404 }
      );
    }

    const status = getSchoolInviteStatus(found.invite);
    if (status !== "ACTIVE") {
      const msg =
        status === "USED"
          ? "This school joining link has reached its maximum student limit."
          : status === "REVOKED"
          ? "This school joining link was cancelled by the school administrator."
          : "This school joining link has expired. Please request a fresh link from your school.";
      return NextResponse.json({ valid: false, status, error: msg }, { status: 410 });
    }

    return NextResponse.json({
      valid: true,
      status: "ACTIVE",
      schoolName: found.institute.name,
      schoolCode: found.institute.code,
      city: found.institute.city,
      state: found.institute.state,
      label: found.invite.label,
      lockedClassLevelId: found.invite.classLevelId,
      lockedClassName: found.invite.className,
      classes: found.institute.classes,
      expiresAt: found.invite.expiresAt,
    });
  } catch (err) {
    console.error("School invite validate error:", err);
    return NextResponse.json(
      { valid: false, status: "ERROR", error: "Unable to verify school joining link." },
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
    const found = await findSchoolInviteByToken(token);
    if (!found) {
      return NextResponse.json(
        { error: "This school joining link is invalid or no longer exists." },
        { status: 404 }
      );
    }

    const status = getSchoolInviteStatus(found.invite);
    if (status !== "ACTIVE") {
      return NextResponse.json(
        { error: "This school joining link is no longer active." },
        { status: 410 }
      );
    }

    const body = await req.json();
    const parsed = joinSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid student details." },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const email = d.email.toLowerCase();
    const normalizedPhone = normalizeIndianPhone(d.phone);
    if (!normalizedPhone) {
      return NextResponse.json(
        { error: "Please enter a valid 10-digit Indian mobile number." },
        { status: 400 }
      );
    }

    const otpCheck = await verifyDualOtpChallenge({
      token: d.verificationToken,
      purpose: "REGISTER",
      email,
      phone: normalizedPhone,
      emailOtp: d.emailOtp,
      phoneOtp: d.phoneOtp,
    });
    if (!otpCheck.ok) {
      return NextResponse.json({ error: otpCheck.error }, { status: 400 });
    }

    const existingUser = await prisma.user.findUnique({ where: { email } });
    if (existingUser) {
      return NextResponse.json(
        { error: "An account with this email already exists. Please sign in instead." },
        { status: 409 }
      );
    }

    const chosenClassId = found.invite.classLevelId || d.classLevelId || null;
    const chosenClass = chosenClassId
      ? found.institute.classes.find((c) => c.id === chosenClassId) || null
      : null;

    const codePrefix = found.institute.code.replace(/[^A-Z0-9]/g, "").slice(0, 5) || "SCH";
    const rollNumber = `${codePrefix}-${Math.floor(1000 + Math.random() * 8999)}`;
    const passwordHash = await hashPassword(d.password);

    const created = await prisma.$transaction(async (tx) => {
      const freshSchool = await tx.institute.findUnique({
        where: { id: found.institute.id },
        select: { id: true, name: true, settings: true },
      });
      if (!freshSchool) throw new Error("SCHOOL_MISSING");

      const freshInvites = readStudentInvites(freshSchool.settings);
      const currentInvite = freshInvites.find((i) => i.id === found.invite.id);
      if (!currentInvite || getSchoolInviteStatus(currentInvite) !== "ACTIVE") {
        throw new Error("INVITE_INACTIVE");
      }

      // Create Student User with isActive: false -> PENDING SCHOOL ADMIN APPROVAL!
      const newUser = await tx.user.create({
        data: {
          instituteId: freshSchool.id,
          fullName: d.fullName,
          email,
          phone: normalizedPhone,
          phoneVerified: true,
          state: found.institute.state || "Rajasthan",
          role: "STUDENT",
          passwordHash,
          isActive: false,
        },
      });

      const student = await tx.student.create({
        data: {
          userId: newUser.id,
          rollNumber,
          classLevelId: chosenClass?.id || null,
          targetExam: d.targetExam,
          medium: d.medium,
          state: found.institute.state || "Rajasthan",
          city: found.institute.city || null,
          guardianContact: d.guardianContact || null,
        },
      });

      // Enroll into matching class batch if available
      const matchingBatch = chosenClass
        ? await tx.batch.findFirst({
            where: {
              instituteId: freshSchool.id,
              classLevelId: chosenClass.id,
              isActive: true,
            },
            select: { id: true },
          })
        : await tx.batch.findFirst({
            where: { instituteId: freshSchool.id, isActive: true },
            select: { id: true },
          });

      if (matchingBatch) {
        await tx.batchEnrollment.create({
          data: { batchId: matchingBatch.id, studentId: student.id },
        });
      }

      const approvalRecord: PendingStudentApprovalRecord = {
        id: randomUUID(),
        userId: newUser.id,
        studentId: student.id,
        fullName: newUser.fullName,
        email,
        phone: normalizedPhone,
        rollNumber,
        classLevelId: chosenClass?.id || null,
        className: chosenClass?.name || "Unassigned",
        medium: d.medium,
        targetExam: d.targetExam,
        inviteId: currentInvite.id,
        inviteLabel: currentInvite.label,
        status: "PENDING",
        requestedAt: new Date().toISOString(),
      };

      const settingsObj = extractInstituteSettings(freshSchool.settings);
      const nextInvites = freshInvites.map((inv) =>
        inv.id === currentInvite.id ? { ...inv, usedCount: inv.usedCount + 1 } : inv
      );
      const nextApprovals = [approvalRecord, ...readPendingApprovals(freshSchool.settings)].slice(0, 200);

      await tx.institute.update({
        where: { id: freshSchool.id },
        data: {
          settings: {
            ...settingsObj,
            studentInvites: nextInvites,
            pendingStudentApprovals: nextApprovals,
          } as unknown as Prisma.InputJsonValue,
        },
      });

      return { newUser, student, approvalRecord };
    });

    await Promise.all([
      writeAuditLog({
        instituteId: found.institute.id,
        userId: created.newUser.id,
        action: "STUDENT_JOIN_REQUESTED",
        entityType: "Student",
        entityId: created.student.id,
        details: {
          schoolName: found.institute.name,
          className: created.approvalRecord.className,
          rollNumber,
          inviteLabel: found.invite.label,
        },
      }),
      writeAuditLog({
        instituteId: found.institute.id,
        userId: created.newUser.id,
        action: "EMAIL_PHONE_VERIFIED",
        entityType: "User",
        entityId: created.newUser.id,
        details: { email, phone: normalizedPhone, method: "SCHOOL_JOIN_LINK_DUAL_OTP" },
      }),
    ]);

    // Notify EVERY Admin / Coordinator of this school (plus SUPER_ADMIN) for approval!
    const schoolAdmins = await prisma.user.findMany({
      where: {
        isActive: true,
        OR: [
          {
            instituteId: found.institute.id,
            role: { in: ["INSTITUTE_ADMIN", "ACADEMIC_COORDINATOR"] },
          },
          { role: "SUPER_ADMIN" },
        ],
      },
      select: { id: true },
    });

    await Promise.all(
      schoolAdmins.map((admin) =>
        sendNotification({
          userId: admin.id,
          type: "ANNOUNCEMENT",
          title: `Student Approval Needed — ${found.institute.name}`,
          message: `${created.newUser.fullName} (${created.approvalRecord.className} · ${d.medium}) joined via "${found.invite.label}" and is waiting for your approval.`,
          linkUrl: `/admin/schools/${found.institute.id}?tab=approvals`,
        })
      )
    );

    return NextResponse.json(
      {
        ok: true,
        pendingApproval: true,
        schoolName: found.institute.name,
        rollNumber,
        className: created.approvalRecord.className,
        message: `Registration submitted to ${found.institute.name}! Once the School Admin approves your account, you can sign in from the login page.`,
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "";
    if (msg === "INVITE_INACTIVE") {
      return NextResponse.json({ error: "This school joining link is no longer active." }, { status: 410 });
    }
    console.error("School join submit error:", err);
    return NextResponse.json(
      { error: "Unable to submit student registration right now." },
      { status: 500 }
    );
  }
}
