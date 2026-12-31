import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { ADMIN_ROLES, hashPassword, isPlatformAdmin, requireApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import { normalizeIndianPhone } from "@/lib/phone";
import { Prisma } from "@prisma/client";

const createSchoolSchema = z.object({
  name: z.string().trim().min(2, "School name is required.").max(120),
  code: z
    .string()
    .trim()
    .min(2, "Short school code is required (e.g. DPS-KOTA).")
    .max(20)
    .optional(),
  city: z.string().trim().max(60).optional(),
  state: z.string().trim().max(60).optional(),
  address: z.string().trim().max(240).optional(),
  phone: z.string().trim().max(20).optional(),
  email: z.string().trim().email().optional().or(z.literal("")),
  maxStudents: z.coerce.number().int().min(10).max(50000).optional().default(1000),
  classes: z.array(z.number().int().min(1).max(12)).optional(),
  defaultAnnualFee: z.coerce.number().min(0).max(500000).optional().default(0),
  adminName: z.string().trim().max(100).optional(),
  adminEmail: z.string().trim().email().optional().or(z.literal("")),
  adminPhone: z.string().trim().max(20).optional(),
  adminPassword: z.string().min(6).max(100).optional().or(z.literal("")),
});

export async function GET() {
  const { user, error } = await requireApiUser(ADMIN_ROLES);
  if (error) return error;

  try {
    const whereClause = isPlatformAdmin(user.role) ? {} : { id: user.instituteId };

    const institutes = await prisma.institute.findMany({
      where: whereClause,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        code: true,
        city: true,
        state: true,
        address: true,
        phone: true,
        email: true,
        maxStudents: true,
        isActive: true,
        settings: true,
        createdAt: true,
        classes: { select: { id: true, name: true, level: true } },
        batches: { select: { id: true } },
      },
    });

    const instituteIds = institutes.map((i) => i.id);

    const [students, payments, attendanceRows] =
      instituteIds.length === 0
        ? [[], [], []]
        : await Promise.all([
            prisma.student.findMany({
              where: { user: { instituteId: { in: instituteIds } } },
              select: {
                id: true,
                classLevelId: true,
                user: { select: { instituteId: true, isActive: true } },
              },
            }),
            prisma.payment.findMany({
              where: {
                student: { user: { instituteId: { in: instituteIds } } },
              },
              select: {
                amount: true,
                status: true,
                student: { select: { user: { select: { instituteId: true } } } },
              },
            }),
            prisma.attendance.findMany({
              where: {
                studentId: { not: null },
                batch: { instituteId: { in: instituteIds } },
              },
              select: {
                status: true,
                batch: { select: { instituteId: true } },
              },
            }),
          ]);

    const schools = institutes.map((inst) => {
      const instStudents = students.filter((s) => s.user.instituteId === inst.id);
      const instPayments = payments.filter((p) => p.student?.user.instituteId === inst.id);
      const instAttendance = attendanceRows.filter((a) => a.batch.instituteId === inst.id);

      let feesCollected = 0;
      let feesPending = 0;
      for (const p of instPayments) {
        if (p.status === "COMPLETED") feesCollected += p.amount;
        else if (p.status === "PENDING") feesPending += p.amount;
      }

      const presentCount = instAttendance.filter(
        (a) => a.status === "PRESENT" || a.status === "LATE"
      ).length;
      const attendancePct =
        instAttendance.length > 0
          ? Math.round((presentCount / instAttendance.length) * 100)
          : 0;

      const settingsObj =
        inst.settings && typeof inst.settings === "object" && !Array.isArray(inst.settings)
          ? (inst.settings as Record<string, unknown>)
          : {};
      const feeConfig =
        settingsObj.feeConfig &&
        typeof settingsObj.feeConfig === "object" &&
        !Array.isArray(settingsObj.feeConfig)
          ? (settingsObj.feeConfig as Record<string, unknown>)
          : {};

      return {
        id: inst.id,
        name: inst.name,
        code: inst.code,
        city: inst.city,
        state: inst.state,
        phone: inst.phone,
        email: inst.email,
        maxStudents: inst.maxStudents,
        isActive: inst.isActive,
        classCount: inst.classes.length,
        batchCount: inst.batches.length,
        studentCount: instStudents.length,
        activeStudentCount: instStudents.filter((s) => s.user.isActive).length,
        feesCollected: Math.round(feesCollected),
        feesPending: Math.round(feesPending),
        attendancePct,
        attendanceRecords: instAttendance.length,
        defaultAnnualFee: Number(feeConfig.defaultAnnualFee || 0),
        approvalStatus: String(settingsObj.approvalStatus || (inst.isActive ? "APPROVED" : "PENDING_APPROVAL")),
        createdAt: inst.createdAt,
      };
    });

    const summary = {
      totalSchools: schools.length,
      totalStudents: schools.reduce((a, b) => a + b.studentCount, 0),
      totalFeesCollected: schools.reduce((a, b) => a + b.feesCollected, 0),
      totalFeesPending: schools.reduce((a, b) => a + b.feesPending, 0),
      avgAttendancePct:
        schools.length > 0
          ? Math.round(
              schools.reduce((a, b) => a + b.attendancePct, 0) / schools.length
            )
          : 0,
    };

    return NextResponse.json({
      schools,
      summary,
      canCreateSchool: user.role === "SUPER_ADMIN",
      isSuperAdmin: user.role === "SUPER_ADMIN",
      isPlatformAdmin: isPlatformAdmin(user.role),
      ownInstituteId: user.instituteId,
      role: user.role,
    });
  } catch (err) {
    console.error("Schools list error:", err);
    return NextResponse.json(
      { error: "Failed to load school profiles." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const { user, error } = await requireApiUser(["SUPER_ADMIN"]);
  if (error) return error;

  try {
    const body = await req.json();
    const parsed = createSchoolSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid school details." },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const rawCode =
      d.code ||
      d.name
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 14) ||
      `SCH-${Date.now().toString(36).toUpperCase().slice(-5)}`;
    const code = rawCode.toUpperCase().replace(/[^A-Z0-9-]/g, "");

    const existingCode = await prisma.institute.findUnique({ where: { code } });
    if (existingCode) {
      return NextResponse.json(
        { error: `School code "${code}" is already in use. Please choose another code.` },
        { status: 409 }
      );
    }

    let adminEmail = d.adminEmail?.trim().toLowerCase() || "";
    if (adminEmail) {
      const existingAdmin = await prisma.user.findUnique({ where: { email: adminEmail } });
      if (existingAdmin) {
        return NextResponse.json(
          { error: `Admin email "${adminEmail}" already exists.` },
          { status: 409 }
        );
      }
    }

    const normalizedAdminPhone = d.adminPhone?.trim()
      ? normalizeIndianPhone(d.adminPhone)
      : null;
    if (d.adminPhone?.trim() && !normalizedAdminPhone) {
      return NextResponse.json(
        { error: "School Admin phone must be a valid 10-digit Indian mobile number." },
        { status: 400 }
      );
    }

    if (adminEmail && (!d.adminPassword || d.adminPassword.trim().length < 6)) {
      return NextResponse.json(
        { error: "Please enter a School Admin password (minimum 6 characters)." },
        { status: 400 }
      );
    }
    const adminPasswordHash = adminEmail
      ? await hashPassword(d.adminPassword!.trim())
      : null;

    const classLevels =
      d.classes && d.classes.length > 0
        ? Array.from(new Set(d.classes)).sort((a, b) => a - b)
        : [6, 7, 8, 9, 10, 11, 12];

    const created = await prisma.$transaction(async (tx) => {
      const school = await tx.institute.create({
        data: {
          name: d.name,
          code,
          city: d.city || null,
          state: d.state || "Rajasthan",
          address: d.address || null,
          phone: d.phone || null,
          email: d.email || null,
          maxStudents: d.maxStudents,
          isActive: true,
          settings: {
            profileType: "SCHOOL",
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
          description: `Core academic & competitive program for ${school.name}`,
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

      let schoolAdmin: { id: string; email: string; fullName: string } | null = null;
      if (adminEmail && adminPasswordHash) {
        schoolAdmin = await tx.user.create({
          data: {
            instituteId: school.id,
            fullName: d.adminName?.trim() || `${d.name} Principal`,
            email: adminEmail,
            phone: normalizedAdminPhone,
            state: d.state || "Rajasthan",
            role: "INSTITUTE_ADMIN",
            passwordHash: adminPasswordHash,
            isActive: true,
          },
          select: { id: true, email: true, fullName: true },
        });
      }

      return { school, schoolAdmin, classCount: classLevels.length };
    });

    await writeAuditLog({
      instituteId: created.school.id,
      userId: user.id,
      action: "SCHOOL_CREATED",
      entityType: "Institute",
      entityId: created.school.id,
      details: {
        name: created.school.name,
        code: created.school.code,
        classCount: created.classCount,
        adminEmail: created.schoolAdmin?.email || null,
      },
    });

    return NextResponse.json(
      {
        ok: true,
        school: created.school,
        schoolAdmin: created.schoolAdmin,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("Create school error:", err);
    return NextResponse.json(
      { error: "Failed to create school profile." },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  const { user, error } = await requireApiUser(["SUPER_ADMIN"]);
  if (error) return error;

  try {
    const body = (await req.json()) as { schoolId?: string; action?: "APPROVE" | "REJECT" };
    const schoolId = String(body.schoolId || "").trim();
    const action = body.action;
    if (!schoolId || (action !== "APPROVE" && action !== "REJECT")) {
      return NextResponse.json({ error: "schoolId and action (APPROVE | REJECT) are required." }, { status: 400 });
    }

    const school = await prisma.institute.findUnique({
      where: { id: schoolId },
      select: { id: true, name: true, code: true, isActive: true, settings: true },
    });
    if (!school) {
      return NextResponse.json({ error: "School / Institute not found." }, { status: 404 });
    }

    const prevSettings =
      school.settings && typeof school.settings === "object" && !Array.isArray(school.settings)
        ? (school.settings as Record<string, unknown>)
        : {};

    if (action === "APPROVE") {
      await prisma.$transaction([
        prisma.institute.update({
          where: { id: schoolId },
          data: {
            isActive: true,
            settings: {
              ...prevSettings,
              approvalStatus: "APPROVED",
              approvedAt: new Date().toISOString(),
              approvedById: user.id,
            } as unknown as Prisma.InputJsonValue,
          },
        }),
        prisma.user.updateMany({
          where: { instituteId: schoolId, role: "INSTITUTE_ADMIN", isActive: false },
          data: { isActive: true },
        }),
      ]);

      const { sendNotification } = await import("@/lib/audit");
      const admins = await prisma.user.findMany({
        where: { instituteId: schoolId, role: "INSTITUTE_ADMIN" },
        select: { id: true },
      });
      await Promise.all(
        admins.map((a) =>
          sendNotification({
            userId: a.id,
            type: "ANNOUNCEMENT",
            title: "School Approved!",
            message: `${school.name} (${school.code}) has been approved by Super Admin. Your School Portal is now active.`,
            linkUrl: `/admin/schools/${schoolId}`,
          })
        )
      );

      await writeAuditLog({
        instituteId: schoolId,
        userId: user.id,
        action: "SCHOOL_APPROVED",
        entityType: "Institute",
        entityId: schoolId,
        details: { name: school.name, code: school.code },
      });

      return NextResponse.json({ ok: true, status: "APPROVED" });
    }

    // REJECT — remove cleanly if zero students/tests attached, else deactivate as REJECTED
    const [studentCount, testCount] = await Promise.all([
      prisma.student.count({ where: { user: { instituteId: schoolId } } }),
      prisma.test.count({ where: { instituteId: schoolId } }),
    ]);

    if (studentCount === 0 && testCount === 0 && schoolId !== user.instituteId) {
      await prisma.institute.delete({ where: { id: schoolId } });
    } else {
      await prisma.$transaction([
        prisma.institute.update({
          where: { id: schoolId },
          data: {
            isActive: false,
            settings: {
              ...prevSettings,
              approvalStatus: "REJECTED",
            } as unknown as Prisma.InputJsonValue,
          },
        }),
        prisma.user.updateMany({
          where: { instituteId: schoolId, role: "INSTITUTE_ADMIN" },
          data: { isActive: false },
        }),
      ]);
    }

    await writeAuditLog({
      instituteId: user.instituteId,
      userId: user.id,
      action: "SCHOOL_REJECTED",
      entityType: "Institute",
      entityId: schoolId,
      details: { name: school.name, code: school.code },
    });

    return NextResponse.json({ ok: true, status: "REJECTED" });
  } catch (err) {
    console.error("School approval PATCH error:", err);
    return NextResponse.json({ error: "Failed to update school approval." }, { status: 500 });
  }
}
