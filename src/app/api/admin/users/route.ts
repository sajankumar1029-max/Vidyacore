import { NextRequest, NextResponse } from "next/server";
import { UserRole, ExamTrack } from "@prisma/client";
import { requireApiUser, ADMIN_ROLES, hashPassword } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";

export async function GET(req: NextRequest) {
  const { user, error } = await requireApiUser(ADMIN_ROLES);
  if (error) return error;

  const role = req.nextUrl.searchParams.get("role");
  const q = req.nextUrl.searchParams.get("q")?.trim();
  const where: Record<string, unknown> = user.role === "SUPER_ADMIN" ? {} : { instituteId: user.instituteId };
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

  return NextResponse.json({ users });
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

    const passwordHash = await hashPassword(body.password || "Password@123");
    const role = (body.role || "STUDENT") as UserRole;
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
      await prisma.teacher.create({
        data: {
          userId: newUser.id,
          employeeCode: `FAC-${Math.floor(100 + Math.random() * 899)}`,
          specialization: body.specialization || "Faculty",
        },
      });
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

  const { userId, isActive, resetPassword } = await req.json();
  const data: Record<string, unknown> = {};
  if (typeof isActive === "boolean") data.isActive = isActive;
  if (resetPassword && String(resetPassword).length >= 6) {
    data.passwordHash = await hashPassword(String(resetPassword));
  }
  const updated = await prisma.user.update({ where: { id: userId }, data, select: { id: true, email: true, isActive: true } });
  if (isActive === false) {
    await prisma.session.deleteMany({ where: { userId } });
  }
  await writeAuditLog({ instituteId: user.instituteId, userId: user.id, action: "USER_UPDATED", entityType: "User", entityId: userId, details: { isActive, resetPassword: !!resetPassword } });
  return NextResponse.json({ user: updated });
}
