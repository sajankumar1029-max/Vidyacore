import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { ADMIN_ROLES, requireApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { sendNotification, writeAuditLog } from "@/lib/audit";
import {
  buildPartnerJoinSlug,
  buildSchoolStudentInvite,
  extractInstituteSettings,
  getInviteRequestOrigin,
  readPendingApprovals,
  readStudentInvites,
  toPublicSchoolInviteView,
} from "@/lib/school-student-invites";

function canAccessSchool(role: string, userInstituteId: string, schoolId: string) {
  return role === "SUPER_ADMIN" || userInstituteId === schoolId;
}

const actionSchema = z.object({
  action: z.enum(["CREATE_INVITE", "APPROVE_STUDENT", "REJECT_STUDENT"]),
  // Create invite fields
  label: z.string().trim().max(80).optional(),
  classLevelId: z.string().optional().nullable(),
  expiresInDays: z.coerce.number().int().min(1).max(180).optional().default(14),
  maxUses: z.coerce.number().int().min(1).max(1000).optional().default(100),
  // Approve/Reject fields
  approvalId: z.string().optional(),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireApiUser(ADMIN_ROLES);
  if (error) return error;

  const { id } = await context.params;
  if (!canAccessSchool(user.role, user.instituteId, id)) {
    return NextResponse.json({ error: "Forbidden for another school." }, { status: 403 });
  }

  const school = await prisma.institute.findUnique({
    where: { id },
    select: { id: true, name: true, code: true, settings: true },
  });
  if (!school) {
    return NextResponse.json({ error: "School not found." }, { status: 404 });
  }

  const invites = readStudentInvites(school.settings)
    .map(toPublicSchoolInviteView)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const approvals = readPendingApprovals(school.settings).sort(
    (a, b) => new Date(b.requestedAt).getTime() - new Date(a.requestedAt).getTime()
  );

  return NextResponse.json({
    invites,
    approvals,
    pendingCount: approvals.filter((a) => a.status === "PENDING").length,
  });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireApiUser(ADMIN_ROLES);
  if (error) return error;

  const { id } = await context.params;
  if (!canAccessSchool(user.role, user.instituteId, id)) {
    return NextResponse.json({ error: "Forbidden for another school." }, { status: 403 });
  }

  try {
    const body = await req.json();
    const parsed = actionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid request." },
        { status: 400 }
      );
    }

    const school = await prisma.institute.findUnique({
      where: { id },
      include: { classes: { select: { id: true, name: true } } },
    });
    if (!school) {
      return NextResponse.json({ error: "School not found." }, { status: 404 });
    }

    const settingsObj = extractInstituteSettings(school.settings);

    if (parsed.data.action === "CREATE_INVITE") {
      const cls = parsed.data.classLevelId
        ? school.classes.find((c) => c.id === parsed.data.classLevelId)
        : null;

      const { rawToken, record } = buildSchoolStudentInvite({
        label:
          parsed.data.label ||
          (cls ? `${cls.name} Admission Link` : `${school.name} Student Link`),
        classLevelId: cls?.id || null,
        className: cls?.name || null,
        expiresInDays: parsed.data.expiresInDays,
        maxUses: parsed.data.maxUses,
        createdByUserId: user.id,
        createdByName: user.fullName,
      });

      const updatedInvites = [record, ...readStudentInvites(school.settings)].slice(0, 100);
      await prisma.institute.update({
        where: { id: school.id },
        data: {
          settings: {
            ...settingsObj,
            studentInvites: updatedInvites,
          } as unknown as Prisma.InputJsonValue,
        },
      });

      await writeAuditLog({
        instituteId: school.id,
        userId: user.id,
        action: "SCHOOL_STUDENT_INVITE_CREATED",
        entityType: "Institute",
        entityId: school.id,
        details: {
          inviteId: record.id,
          label: record.label,
          className: record.className,
          maxUses: record.maxUses,
        },
      });

      const origin = getInviteRequestOrigin(req);
      const schoolSlug = buildPartnerJoinSlug(school.name);
      const inviteUrl = `${origin}/school-join/${schoolSlug}/${rawToken}`;

      return NextResponse.json(
        {
          ok: true,
          invite: toPublicSchoolInviteView(record),
          inviteUrl,
          schoolName: school.name,
          schoolCode: school.code,
        },
        { status: 201 }
      );
    }

    // APPROVE_STUDENT or REJECT_STUDENT
    const approvalId = parsed.data.approvalId;
    if (!approvalId) {
      return NextResponse.json({ error: "approvalId is required." }, { status: 400 });
    }

    const approvals = readPendingApprovals(school.settings);
    const target = approvals.find((a) => a.id === approvalId);
    if (!target) {
      return NextResponse.json({ error: "Approval request not found." }, { status: 404 });
    }

    const isApprove = parsed.data.action === "APPROVE_STUDENT";

    await prisma.user.update({
      where: { id: target.userId },
      data: { isActive: isApprove },
    });

    if (!isApprove) {
      await prisma.session.deleteMany({ where: { userId: target.userId } });
    }

    const updatedApprovals = approvals.map((a) =>
      a.id === approvalId
        ? {
            ...a,
            status: (isApprove ? "APPROVED" : "REJECTED") as "APPROVED" | "REJECTED",
            reviewedAt: new Date().toISOString(),
            reviewedByName: user.fullName,
          }
        : a
    );

    await prisma.institute.update({
      where: { id: school.id },
      data: {
        settings: {
          ...settingsObj,
          pendingStudentApprovals: updatedApprovals,
        } as unknown as Prisma.InputJsonValue,
      },
    });

    if (isApprove) {
      await sendNotification({
        userId: target.userId,
        type: "ANNOUNCEMENT",
        title: `Welcome to ${school.name}!`,
        message: `Your student account (${target.rollNumber}) has been approved by ${user.fullName}. You can now access all classes, tests, and study materials.`,
        linkUrl: "/student",
      });
    }

    await writeAuditLog({
      instituteId: school.id,
      userId: user.id,
      action: isApprove ? "STUDENT_JOIN_APPROVED" : "STUDENT_JOIN_REJECTED",
      entityType: "Student",
      entityId: target.studentId,
      details: {
        studentName: target.fullName,
        rollNumber: target.rollNumber,
        className: target.className,
      },
    });

    return NextResponse.json({
      ok: true,
      status: isApprove ? "APPROVED" : "REJECTED",
      studentName: target.fullName,
    });
  } catch (err) {
    console.error("School student invite action error:", err);
    return NextResponse.json(
      { error: "Failed to process school invite action." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireApiUser(ADMIN_ROLES);
  if (error) return error;

  const { id } = await context.params;
  if (!canAccessSchool(user.role, user.instituteId, id)) {
    return NextResponse.json({ error: "Forbidden for another school." }, { status: 403 });
  }

  const inviteId = req.nextUrl.searchParams.get("inviteId")?.trim();
  if (!inviteId) {
    return NextResponse.json({ error: "inviteId is required." }, { status: 400 });
  }

  const school = await prisma.institute.findUnique({
    where: { id },
    select: { id: true, settings: true },
  });
  if (!school) {
    return NextResponse.json({ error: "School not found." }, { status: 404 });
  }

  const settingsObj = extractInstituteSettings(school.settings);
  const updatedInvites = readStudentInvites(school.settings).map((inv) =>
    inv.id === inviteId
      ? { ...inv, revoked: true, revokedAt: new Date().toISOString() }
      : inv
  );

  await prisma.institute.update({
    where: { id: school.id },
    data: {
      settings: {
        ...settingsObj,
        studentInvites: updatedInvites,
      } as unknown as Prisma.InputJsonValue,
    },
  });

  return NextResponse.json({ ok: true });
}
