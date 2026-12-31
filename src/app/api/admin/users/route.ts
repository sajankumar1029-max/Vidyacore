import { NextRequest, NextResponse } from "next/server";
import { UserRole, ExamTrack } from "@prisma/client";
import { requireApiUser, ADMIN_ROLES, hashPassword, isPlatformAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";

export async function GET(req: NextRequest) {
  const { user, error } = await requireApiUser(ADMIN_ROLES);
  if (error) return error;

  const role = req.nextUrl.searchParams.get("role");
  const instituteIdParam = req.nextUrl.searchParams.get("instituteId");
  const q = req.nextUrl.searchParams.get("q")?.trim();
  const where: Record<string, unknown> = isPlatformAdmin(user.role)
    ? instituteIdParam && instituteIdParam !== "ALL"
      ? { instituteId: instituteIdParam }
      : {}
    : { instituteId: user.instituteId };
  if (role && role !== "ALL") where.role = role;
  if (q) where.OR = [{ fullName: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }];

  const users = await prisma.user.findMany({
    where,
    select: {
      id: true,
      fullName: true,
      email: true,
      phone: true,
      avatarUrl: true,
      role: true,
      state: true,
      isActive: true,
      lastLoginAt: true,
      createdAt: true,
      institute: { select: { name: true, code: true } },
      studentProfile: {
        select: {
          id: true,
          rollNumber: true,
          targetExam: true,
          medium: true,
          enrollments: { include: { batch: { select: { id: true, name: true, medium: true } } } },
          parentRelations: { include: { parent: { include: { user: { select: { fullName: true } } } } } },
        },
      },
      teacherProfile: {
        select: {
          id: true,
          employeeCode: true,
          specialization: true,
          assignments: { include: { batch: { select: { name: true } }, subject: { select: { name: true } } } },
        },
      },
      parentProfile: {
        select: {
          id: true,
          occupation: true,
          relations: { include: { student: { include: { user: { select: { fullName: true } } } } } },
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({
    users,
    isSuperAdmin: user.role === "SUPER_ADMIN",
    isPlatformAdmin: isPlatformAdmin(user.role),
  });
}

export async function POST(req: NextRequest) {
  const { user, error } = await requireApiUser(ADMIN_ROLES);
  if (error) return error;

  try {
    const body = await req.json();
    if (body.action === "LINK_PARENT_CHILD") {
      const { parentId, studentId, relationship = "Guardian" } = body;
      await prisma.parentStudentRelation.upsert({
        where: { parentId_studentId: { parentId, studentId } },
        update: { relationship },
        create: { parentId, studentId, relationship },
      });
      await writeAuditLog({ instituteId: user.instituteId, userId: user.id, action: "PARENT_CHILD_LINKED", entityType: "ParentStudentRelation", details: { parentId, studentId } });
      return NextResponse.json({ ok: true });
    }

    const email = String(body.email || "").trim().toLowerCase();
    const exists = await prisma.user.findUnique({ where: { email } });
    if (exists) return NextResponse.json({ error: "Email already exists" }, { status: 409 });

    const rawPass = typeof body.password === "string" && body.password.trim().length >= 6
      ? body.password.trim()
      : null;
    if (!rawPass) {
      return NextResponse.json(
        { error: "Please set a password of at least 6 characters for this new account." },
        { status: 400 }
      );
    }
    const passwordHash = await hashPassword(rawPass);
    const role = (body.role || "STUDENT") as UserRole;
    if ((role === "SUPER_ADMIN" || role === "ACADEMIC_COORDINATOR" || role === "INSTITUTE_ADMIN") && user.role !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Only Super Admin can create Admin accounts." },
        { status: 403 }
      );
    }
    const newUser = await prisma.user.create({
      data: {
        instituteId: body.instituteId || user.instituteId,
        fullName: body.fullName,
        email,
        phone: body.phone,
        state: body.state || "Rajasthan",
        role,
        passwordHash,
      },
    });

    if (role === "STUDENT") {
      const st = await prisma.student.create({
        data: {
          userId: newUser.id,
          rollNumber: `VC27-${Math.floor(3000 + Math.random() * 6999)}`,
          targetExam: (body.targetExam || "JEE_MAIN") as ExamTrack,
          medium: String(body.medium || "ENGLISH").toUpperCase() === "HINDI" ? "HINDI" : "ENGLISH",
          state: body.state || "Rajasthan",
        },
      });
      if (body.batchId) {
        await prisma.batchEnrollment.create({ data: { batchId: body.batchId, studentId: st.id } });
      }
    } else if (role === "TEACHER") {
      const { formatTeachingSpecialization } = await import("@/lib/exam-tracks");
      const sectionsMap: Record<string, string[]> =
        body.teachingSections && typeof body.teachingSections === "object"
          ? body.teachingSections
          : {};
      const rawMed = String(body.teachingMedium || "ENGLISH").toUpperCase();
      const tMedium = rawMed === "HINDI" || rawMed === "BOTH" ? rawMed : "ENGLISH";
      const formattedSpec = formatTeachingSpecialization(sectionsMap, tMedium);
      const teacher = await prisma.teacher.create({
        data: {
          userId: newUser.id,
          employeeCode: `FAC-${Math.floor(100 + Math.random() * 899)}-${Date.now().toString(36).slice(-3).toUpperCase()}`,
          specialization: formattedSpec || body.specialization || "Faculty",
        },
      });
      if (formattedSpec) {
        const pickedSubs = new Set<string>();
        for (const subs of Object.values(sectionsMap)) {
          if (Array.isArray(subs)) {
            for (const s of subs) pickedSubs.add(String(s));
          }
        }
        const [subjects, defaultBatch] = await Promise.all([
          prisma.subject.findMany({ where: { instituteId: newUser.instituteId } }),
          prisma.batch.findFirst({ where: { instituteId: newUser.instituteId, isActive: true } }),
        ]);
        if (defaultBatch && subjects.length > 0) {
          const matchedIds = new Set<string>();
          for (const p of pickedSubs) {
            const pl = p.toLowerCase();
            const found = subjects.find((s) => {
              const sl = s.name.toLowerCase();
              return (
                sl === pl ||
                sl.includes(pl) ||
                pl.includes(sl) ||
                (pl === "maths" && sl.includes("math")) ||
                (pl === "mathematics" && sl.includes("math"))
              );
            });
            if (found) matchedIds.add(found.id);
          }
          for (const subjectId of matchedIds) {
            await prisma.teacherAssignment.upsert({
              where: {
                teacherId_batchId_subjectId: {
                  teacherId: teacher.id,
                  batchId: defaultBatch.id,
                  subjectId,
                },
              },
              update: {},
              create: { teacherId: teacher.id, batchId: defaultBatch.id, subjectId },
            });
          }
        }
      }
    } else if (role === "PARENT") {
      await prisma.parent.create({ data: { userId: newUser.id, occupation: body.occupation } });
    }

    await writeAuditLog({ instituteId: user.instituteId, userId: user.id, action: "USER_CREATED", entityType: "User", entityId: newUser.id, details: { role, email } });
    return NextResponse.json({ user: newUser }, { status: 201 });
  } catch (err) {
    console.error("Admin user create error:", err);
    return NextResponse.json({ error: "Failed to create user" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const { user, error } = await requireApiUser(ADMIN_ROLES);
  if (error) return error;

  const { userId, isActive, resetPassword, action } = await req.json();
  if (!userId) return NextResponse.json({ error: "userId is required." }, { status: 400 });

  const target = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, fullName: true, role: true, isActive: true, instituteId: true },
  });
  if (!target || (user.role !== "SUPER_ADMIN" && target.instituteId !== user.instituteId)) {
    return NextResponse.json({ error: "User not found." }, { status: 404 });
  }

  if (
    (target.role === "SUPER_ADMIN" || target.role === "ACADEMIC_COORDINATOR") &&
    user.role !== "SUPER_ADMIN"
  ) {
    return NextResponse.json(
      { error: "Only Super Admin can manage Admin accounts." },
      { status: 403 }
    );
  }

  // Reject & remove a pending unapproved Teacher request (Super Admin only)
  if (action === "REJECT_TEACHER") {
    if (user.role !== "SUPER_ADMIN") {
      return NextResponse.json(
        { error: "Only Super Admin can reject pending Teacher registrations." },
        { status: 403 }
      );
    }
    if (target.role !== "TEACHER" || target.isActive) {
      return NextResponse.json(
        { error: "Only pending unapproved Teacher accounts can be rejected here." },
        { status: 400 }
      );
    }
    await prisma.user.delete({ where: { id: userId } });
    await writeAuditLog({
      instituteId: target.instituteId,
      userId: user.id,
      action: "TEACHER_REGISTRATION_REJECTED",
      entityType: "User",
      entityId: userId,
      details: { email: target.email, fullName: target.fullName },
    });
    return NextResponse.json({ ok: true, rejected: true });
  }

  // Pending Teacher approval MUST come from SUPER_ADMIN
  if (target.role === "TEACHER" && !target.isActive && isActive === true && user.role !== "SUPER_ADMIN") {
    return NextResponse.json(
      { error: "Only Super Admin can approve pending Teacher registrations." },
      { status: 403 }
    );
  }

  const data: Record<string, unknown> = {};
  if (typeof isActive === "boolean") data.isActive = isActive;
  if (resetPassword && String(resetPassword).length >= 6) {
    data.passwordHash = await hashPassword(String(resetPassword));
  }
  const updated = await prisma.user.update({ where: { id: userId }, data, select: { id: true, email: true, isActive: true } });
  if (isActive === false) {
    await prisma.session.deleteMany({ where: { userId } });
  }

  if (target.role === "TEACHER" && !target.isActive && isActive === true) {
    const { sendNotification } = await import("@/lib/audit");
    await sendNotification({
      userId: target.id,
      type: "ANNOUNCEMENT",
      title: "Teacher Account Approved!",
      message: "Your Teacher registration has been approved by Super Admin. Welcome aboard!",
      linkUrl: "/teacher",
    });
  }

  await writeAuditLog({
    instituteId: target.instituteId,
    userId: user.id,
    action: target.role === "TEACHER" && !target.isActive && isActive === true ? "TEACHER_APPROVED" : "USER_UPDATED",
    entityType: "User",
    entityId: userId,
    details: { isActive, resetPassword: !!resetPassword },
  });
  return NextResponse.json({ user: updated });
}
