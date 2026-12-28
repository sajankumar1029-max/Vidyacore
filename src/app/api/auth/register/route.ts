import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { ExamTrack, UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { attachSessionCookie, createSession, hashPassword } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { getDashboardPathForRole } from "@/lib/utils";
import { findVerifiedStudent, VerifiedStudentInfo } from "@/lib/student-lookup";
import { normalizeIndianPhone } from "@/lib/phone";
import { verifyDualOtpChallenge } from "@/lib/verification";

const registerSchema = z.object({
  fullName: z.string().min(2).max(100),
  email: z.string().email(),
  password: z.string().min(6).max(100),
  phone: z.string().min(10, "A valid 10-digit mobile number is required."),
  verificationToken: z.string().min(10, "Please verify both Email and Mobile OTPs first."),
  emailOtp: z.string().regex(/^\d{6}$/, "Please enter the 6-digit Email OTP."),
  phoneOtp: z.string().regex(/^\d{6}$/, "Please enter the 6-digit Mobile OTP."),
  state: z.string().optional(),
  role: z.enum(["STUDENT", "PARENT"]).default("STUDENT"),
  targetExam: z.nativeEnum(ExamTrack).optional(),
  medium: z.enum(["ENGLISH", "HINDI"]).default("ENGLISH"),
  batchId: z.string().optional(),
  children: z
    .array(
      z.object({
        studentName: z.string().trim(),
        studentId: z.string().trim(),
        relationship: z.string().trim().max(40).optional(),
      })
    )
    .optional(),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid input" }, { status: 400 });
    }

    const email = parsed.data.email.trim().toLowerCase();
    const normalizedPhone = normalizeIndianPhone(parsed.data.phone);
    if (!normalizedPhone) {
      return NextResponse.json(
        { error: "Please enter a valid 10-digit Indian mobile number." },
        { status: 400 }
      );
    }

    const otpCheck = await verifyDualOtpChallenge({
      token: parsed.data.verificationToken,
      purpose: "REGISTER",
      email,
      phone: normalizedPhone,
      emailOtp: parsed.data.emailOtp,
      phoneOtp: parsed.data.phoneOtp,
    });
    if (!otpCheck.ok) {
      return NextResponse.json({ error: otpCheck.error }, { status: 400 });
    }

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return NextResponse.json({ error: "An account with this email already exists." }, { status: 409 });
    }

    // Verify all supplied children (Student Name + Student ID) BEFORE creating Parent account
    const verifiedChildren: Array<VerifiedStudentInfo & { relationship: string }> = [];
    if (parsed.data.role === "PARENT") {
      const nonEmptyRows = (parsed.data.children || []).filter(
        (c) => c.studentName.length > 0 || c.studentId.length > 0
      );
      if (nonEmptyRows.length === 0) {
        return NextResponse.json(
          { error: "Please enter your child's Name and Student ID / Roll Number to verify." },
          { status: 400 }
        );
      }
      const seenStudentIds = new Set<string>();
      for (let i = 0; i < nonEmptyRows.length; i++) {
        const row = nonEmptyRows[i];
        if (!row.studentName || !row.studentId) {
          return NextResponse.json(
            { error: `Child #${i + 1}: Both Student Name and Student ID / Roll Number are required.` },
            { status: 400 }
          );
        }
        const verified = await findVerifiedStudent(row.studentId, row.studentName);
        if (!verified) {
          return NextResponse.json(
            {
              error: `Child #${i + 1} (${row.studentName} · ${row.studentId}) could not be verified. Check the exact Student Name and Roll Number / ID.`,
            },
            { status: 400 }
          );
        }
        if (!seenStudentIds.has(verified.studentDbId)) {
          seenStudentIds.add(verified.studentDbId);
          verifiedChildren.push({
            ...verified,
            relationship: row.relationship || "Parent",
          });
        }
      }
    }

    const defaultInstitute = await prisma.institute.findFirst({ where: { isActive: true } });
    if (!defaultInstitute) {
      return NextResponse.json({ error: "No active institute configured." }, { status: 500 });
    }

    const passwordHash = await hashPassword(parsed.data.password);
    const user = await prisma.user.create({
      data: {
        instituteId: defaultInstitute.id,
        email,
        passwordHash,
        fullName: parsed.data.fullName.trim(),
        phone: normalizedPhone,
        phoneVerified: true,
        state: parsed.data.state || "Rajasthan",
        role: parsed.data.role as UserRole,
      },
    });

    if (parsed.data.role === "STUDENT") {
      const roll = `VC27-${Math.floor(2000 + Math.random() * 7999)}`;
      const medium = parsed.data.medium === "HINDI" ? "HINDI" : "ENGLISH";
      const student = await prisma.student.create({
        data: {
          userId: user.id,
          rollNumber: roll,
          targetExam: parsed.data.targetExam ?? ExamTrack.JEE_MAIN,
          medium,
          state: parsed.data.state || "Rajasthan",
        },
      });
      const batch = parsed.data.batchId
        ? await prisma.batch.findUnique({ where: { id: parsed.data.batchId } })
        : (await prisma.batch.findFirst({ where: { instituteId: defaultInstitute.id, isActive: true, medium } })) ??
          (await prisma.batch.findFirst({ where: { instituteId: defaultInstitute.id, isActive: true } }));
      if (batch) {
        await prisma.batchEnrollment.create({
          data: { batchId: batch.id, studentId: student.id },
        });
      }
    } else {
      const parent = await prisma.parent.create({ data: { userId: user.id } });
      for (let i = 0; i < verifiedChildren.length; i++) {
        const child = verifiedChildren[i];
        await prisma.parentStudentRelation.upsert({
          where: {
            parentId_studentId: {
              parentId: parent.id,
              studentId: child.studentDbId,
            },
          },
          update: { relationship: child.relationship },
          create: {
            parentId: parent.id,
            studentId: child.studentDbId,
            relationship: child.relationship,
            isPrimary: i === 0,
          },
        });
      }
    }

    const { token, expiresAt } = await createSession(user.id, user.role);
    await Promise.all([
      writeAuditLog({
        instituteId: defaultInstitute.id,
        userId: user.id,
        action: "USER_REGISTERED",
        entityType: "User",
        entityId: user.id,
        details: {
          role: user.role,
          phone: normalizedPhone,
          ...(verifiedChildren.length > 0
            ? { linkedChildren: verifiedChildren.map((c) => c.rollNumber) }
            : {}),
        },
      }),
      writeAuditLog({
        instituteId: defaultInstitute.id,
        userId: user.id,
        action: "EMAIL_PHONE_VERIFIED",
        entityType: "User",
        entityId: user.id,
        details: { email, phone: normalizedPhone, method: "REGISTER_DUAL_OTP" },
      }),
    ]);

    const registeredMedium =
      parsed.data.role === "STUDENT"
        ? parsed.data.medium === "HINDI"
          ? "HINDI"
          : "ENGLISH"
        : "ENGLISH";

    const res = NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        phone: normalizedPhone,
        medium: registeredMedium,
        emailVerified: true,
        phoneVerified: true,
      },
      redirectTo: getDashboardPathForRole(user.role),
    });
    attachSessionCookie(res, token, expiresAt, req);
    const { attachTrustedDeviceCookie } = await import("@/lib/verification");
    await attachTrustedDeviceCookie(res, req, user.id, normalizedPhone);
    return res;
  } catch (err: unknown) {
    console.error("Register error:", err);
    const e = err as { code?: string; name?: string };
    if (
      e?.name === "PrismaClientInitializationError" ||
      e?.code === "P1000" ||
      e?.code === "P1001"
    ) {
      return NextResponse.json(
        { error: "Database connection failed. Ensure PostgreSQL is running and DATABASE_URL is configured." },
        { status: 503 }
      );
    }
    if (e?.code === "P2021" || e?.code === "P2022") {
      return NextResponse.json(
        { error: "Database schema is not initialized. Run `npm run db:setup` first." },
        { status: 503 }
      );
    }
    return NextResponse.json({ error: "Registration failed. Please try again." }, { status: 500 });
  }
}
