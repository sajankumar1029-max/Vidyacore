import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { attachSessionCookie, createSession, hashPassword } from "@/lib/auth";
import { sendNotification, writeAuditLog } from "@/lib/audit";
import { normalizeIndianPhone } from "@/lib/phone";
import { attachTrustedDeviceCookie, verifyDualOtpChallenge } from "@/lib/verification";

const schoolRegisterSchema = z.object({
  // School details
  schoolName: z.string().trim().min(2, "Please enter your school / institute name.").max(120),
  schoolCode: z.string().trim().max(20).optional(),
  city: z.string().trim().max(60).optional(),
  state: z.string().trim().max(60).optional().default("Rajasthan"),
  address: z.string().trim().max(240).optional(),
  defaultAnnualFee: z.coerce.number().min(0).max(500000).optional().default(0),
  classes: z.array(z.number().int().min(1).max(12)).optional(),

  // Admin account details
  adminName: z.string().trim().min(2, "Please enter Principal / Admin name.").max(100),
  email: z.string().trim().email("Please enter a valid admin email address."),
  phone: z.string().trim().min(10, "Please enter a valid 10-digit mobile number."),
  password: z.string().min(6, "Password must be at least 6 characters.").max(100),

  // Mandatory Email + Mobile OTP verification
  verificationToken: z.string().min(10, "Please verify both Email and Mobile OTPs first."),
  emailOtp: z.string().trim().regex(/^\d{6}$/, "Please enter the 6-digit Email OTP."),
  phoneOtp: z.string().trim().regex(/^\d{6}$/, "Please enter the 6-digit Mobile OTP."),
});

function buildSchoolCode(name: string, explicitCode?: string): string {
  const base = (explicitCode || name)
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 14);
  return base || `SCH-${Date.now().toString(36).toUpperCase().slice(-5)}`;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = schoolRegisterSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid school registration details." },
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

    // Verify BOTH Email OTP and Mobile OTP before creating school profile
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

    let code = buildSchoolCode(d.schoolName, d.schoolCode);
    const existingCode = await prisma.institute.findUnique({ where: { code } });
    if (existingCode) {
      if (d.schoolCode && d.schoolCode.trim().length >= 2) {
        return NextResponse.json(
          { error: `School Code "${code}" is already taken. Please choose a different code.` },
          { status: 409 }
        );
      }
      code = `${code.slice(0, 10)}-${Math.floor(100 + Math.random() * 899)}`;
    }

    const passwordHash = await hashPassword(d.password);
    const classLevels =
      d.classes && d.classes.length > 0
        ? Array.from(new Set(d.classes)).sort((a, b) => a - b)
        : [6, 7, 8, 9, 10, 11, 12];

    const created = await prisma.$transaction(async (tx) => {
      const school = await tx.institute.create({
        data: {
          name: d.schoolName,
          code,
          city: d.city || null,
          state: d.state || "Rajasthan",
          address: d.address || null,
          phone: normalizedPhone,
          email,
          maxStudents: 1000,
          isActive: true,
          settings: {
            profileType: "SCHOOL",
            selfRegistered: true,
            feeConfig: {
              defaultAnnualFee: d.defaultAnnualFee || 0,
              classFees: {},
            },
          } as unknown as Prisma.InputJsonValue,
        },
      });

      const session = await tx.academicSession.create({
        data: {
          instituteId: school.id,
          name: "2026-27",
          startDate: new Date("2026-04-01T00:00:00Z"),
          endDate: new Date("2027-03-31T23:59:59Z"),
          isCurrent: true,
        },
      });

      const defaultCourse = await tx.course.create({
        data: {
          instituteId: school.id,
          name: "School Academic Program",
          code: "SCHOOL-ALL",
          examTrack: "CBSE",
          description: `Academic & competitive program for ${school.name}`,
        },
      });

      for (const lvl of classLevels) {
        const cls = await tx.classLevel.create({
          data: {
            instituteId: school.id,
            name: `Class ${lvl}`,
            level: lvl,
          },
        });
        await tx.batch.create({
          data: {
            instituteId: school.id,
            academicSessionId: session.id,
            courseId: defaultCourse.id,
            classLevelId: cls.id,
            name: `Class ${lvl} - Section A`,
            code: `C${lvl}-A`,
            medium: "ENGLISH",
            capacity: 60,
          },
        });
      }

      const adminUser = await tx.user.create({
        data: {
          instituteId: school.id,
          fullName: d.adminName,
          email,
          phone: normalizedPhone,
          phoneVerified: true,
          state: d.state || "Rajasthan",
          role: "INSTITUTE_ADMIN",
          passwordHash,
          isActive: true,
        },
      });

      return { school, adminUser };
    });

    const { token, expiresAt } = await createSession(created.adminUser.id, "INSTITUTE_ADMIN", {
      userAgent: req.headers.get("user-agent") ?? undefined,
      ipAddress: req.headers.get("x-forwarded-for") ?? undefined,
    });

    await Promise.all([
      writeAuditLog({
        instituteId: created.school.id,
        userId: created.adminUser.id,
        action: "SCHOOL_SELF_REGISTERED",
        entityType: "Institute",
        entityId: created.school.id,
        details: {
          name: created.school.name,
          code: created.school.code,
          city: created.school.city,
          classes: classLevels,
        },
      }),
      writeAuditLog({
        instituteId: created.school.id,
        userId: created.adminUser.id,
        action: "EMAIL_PHONE_VERIFIED",
        entityType: "User",
        entityId: created.adminUser.id,
        details: { email, phone: normalizedPhone, method: "SCHOOL_REGISTER_DUAL_OTP" },
      }),
    ]);

    // Notify Super Admins about the new partner school
    const superAdmins = await prisma.user.findMany({
      where: { role: "SUPER_ADMIN", isActive: true },
      select: { id: true },
    });
    await Promise.all(
      superAdmins.map((sa) =>
        sendNotification({
          userId: sa.id,
          type: "ANNOUNCEMENT",
          title: "New School Registered",
          message: `${created.school.name} (${created.school.code}) registered by ${created.adminUser.fullName}.`,
          linkUrl: `/admin/schools/${created.school.id}`,
        })
      )
    );

    const res = NextResponse.json(
      {
        ok: true,
        school: {
          id: created.school.id,
          name: created.school.name,
          code: created.school.code,
        },
        user: {
          id: created.adminUser.id,
          email: created.adminUser.email,
          fullName: created.adminUser.fullName,
          role: created.adminUser.role,
          phone: normalizedPhone,
          instituteName: created.school.name,
          avatarUrl: null,
          medium: "ENGLISH",
          emailVerified: true,
          phoneVerified: true,
        },
        redirectTo: `/admin/schools/${created.school.id}`,
      },
      { status: 201 }
    );

    attachSessionCookie(res, token, expiresAt, req);
    await attachTrustedDeviceCookie(res, req, created.adminUser.id, normalizedPhone);
    return res;
  } catch (err) {
    console.error("School self-register error:", err);
    return NextResponse.json(
      { error: "Unable to register school right now. Please try again." },
      { status: 500 }
    );
  }
}
