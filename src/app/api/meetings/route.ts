import { NextRequest, NextResponse } from "next/server";
import { requireApiUser, isAdminRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { sendNotification, writeAuditLog } from "@/lib/audit";

export async function GET() {
  const { user, error } = await requireApiUser();
  if (error) return error;

  let where: Record<string, unknown> = {};
  if (isAdminRole(user.role)) {
    where = user.role === "SUPER_ADMIN" ? {} : { instituteId: user.instituteId };
  } else if (user.role === "TEACHER" && user.teacherId) {
    where = { teacherId: user.teacherId };
  } else if (user.role === "PARENT" && user.parentId) {
    const links = await prisma.parentStudentRelation.findMany({
      where: { parentId: user.parentId },
      select: { studentId: true },
    });
    const childIds = links.map((l) => l.studentId);
    where = { OR: [{ parentId: user.parentId }, { studentId: { in: childIds } }] };
  } else if (user.role === "STUDENT" && user.studentId) {
    where = { studentId: user.studentId };
  }

  const meetings = await prisma.parentTeacherMeeting.findMany({
    where,
    include: {
      teacher: { include: { user: { select: { id: true, fullName: true, email: true, avatarUrl: true } } } },
      parent: { include: { user: { select: { id: true, fullName: true, email: true } } } },
      student: { include: { user: { select: { id: true, fullName: true } }, enrollments: { include: { batch: { select: { name: true } } }, take: 1 } } },
      batch: { select: { id: true, name: true } },
    },
    orderBy: { scheduledAt: "asc" },
  });

  // Load directory options for scheduling form (teachers/admins only)
  let teachers: Array<{ id: string; fullName: string; specialization: string | null }> = [];
  let parents: Array<{ id: string; fullName: string; children: Array<{ id: string; fullName: string }> }> = [];
  let batches: Array<{ id: string; name: string }> = [];

  if (isAdminRole(user.role) || user.role === "TEACHER") {
    const tRows = await prisma.teacher.findMany({
      include: { user: { select: { fullName: true } } },
    });
    teachers = tRows.map((t) => ({ id: t.id, fullName: t.user.fullName, specialization: t.specialization }));

    const pRows = await prisma.parent.findMany({
      include: {
        user: { select: { fullName: true } },
        relations: { include: { student: { include: { user: { select: { fullName: true } } } } } },
      },
    });
    parents = pRows.map((p) => ({
      id: p.id,
      fullName: p.user.fullName,
      children: p.relations.map((r) => ({ id: r.student.id, fullName: r.student.user.fullName })),
    }));

    batches = await prisma.batch.findMany({
      where: { isActive: true },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    });
  }

  return NextResponse.json({ meetings, teachers, parents, batches });
}

export async function POST(req: NextRequest) {
  const { user, error } = await requireApiUser([
    "TEACHER",
    "SUPER_ADMIN",
    "INSTITUTE_ADMIN",
    "ACADEMIC_COORDINATOR",
  ]);
  if (error) return error;

  try {
    const body = await req.json();
    const title = String(body.title || "").trim();
    if (title.length < 3) {
      return NextResponse.json({ error: "Meeting title is required." }, { status: 400 });
    }

    const teacherId = user.role === "TEACHER" && user.teacherId ? user.teacherId : String(body.teacherId || "");
    if (!teacherId) {
      return NextResponse.json({ error: "Please select a teacher." }, { status: 400 });
    }

    const roomCode = `vc-ptm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const customUrl = String(body.meetingUrl || "").trim();
    const meetingUrl =
      customUrl && /^https?:\/\//i.test(customUrl)
        ? customUrl
        : `https://${process.env.NEXT_PUBLIC_JITSI_DOMAIN || "meet.jit.si"}/${roomCode}`;

    const scheduledAt = body.scheduledAt ? new Date(body.scheduledAt) : new Date(Date.now() + 3600000);

    const meeting = await prisma.parentTeacherMeeting.create({
      data: {
        instituteId: user.instituteId,
        teacherId,
        parentId: body.parentId || undefined,
        studentId: body.studentId || undefined,
        batchId: body.batchId || undefined,
        title,
        agenda: body.agenda ? String(body.agenda).trim() : undefined,
        meetingUrl,
        roomCode,
        scheduledAt,
        durationMin: Math.max(10, Math.min(180, Number(body.durationMin) || 30)),
        status: "SCHEDULED",
        createdById: user.id,
      },
      include: {
        teacher: { include: { user: { select: { id: true, fullName: true } } } },
        parent: { include: { user: { select: { id: true, fullName: true } } } },
      },
    });

    const whenText = scheduledAt.toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
    await sendNotification({
      userId: meeting.teacher.user.id,
      type: "ANNOUNCEMENT",
      title: `PTM Scheduled: ${meeting.title}`,
      message: `Scheduled for ${whenText}. Join link ready in Meetings.`,
      linkUrl: "/meetings",
    });

    if (meeting.parent?.user.id) {
      await sendNotification({
        userId: meeting.parent.user.id,
        type: "ANNOUNCEMENT",
        title: `Parent-Teacher Meeting: ${meeting.title}`,
        message: `With ${meeting.teacher.user.fullName} on ${whenText}. Open Meetings to join.`,
        linkUrl: "/meetings",
      });
    }

    await writeAuditLog({
      instituteId: user.instituteId,
      userId: user.id,
      action: "PTM_SCHEDULED",
      entityType: "ParentTeacherMeeting",
      entityId: meeting.id,
      details: { title, scheduledAt: scheduledAt.toISOString(), meetingUrl },
    });

    return NextResponse.json({ meeting }, { status: 201 });
  } catch (err) {
    console.error("Create PTM error:", err);
    return NextResponse.json({ error: "Failed to schedule meeting." }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const { user, error } = await requireApiUser([
    "TEACHER",
    "SUPER_ADMIN",
    "INSTITUTE_ADMIN",
    "ACADEMIC_COORDINATOR",
  ]);
  if (error) return error;

  const { id, status, notes, meetingUrl } = await req.json();
  if (!id) return NextResponse.json({ error: "Meeting ID required." }, { status: 400 });

  const data: Record<string, unknown> = {};
  if (status && ["SCHEDULED", "LIVE", "COMPLETED", "CANCELLED"].includes(status)) {
    data.status = status;
  }
  if (typeof notes === "string") data.notes = notes;
  if (typeof meetingUrl === "string" && /^https?:\/\//i.test(meetingUrl)) data.meetingUrl = meetingUrl;

  const updated = await prisma.parentTeacherMeeting.update({ where: { id }, data });
  await writeAuditLog({
    instituteId: user.instituteId,
    userId: user.id,
    action: "PTM_UPDATED",
    entityType: "ParentTeacherMeeting",
    entityId: id,
    details: { status: updated.status },
  });

  return NextResponse.json({ meeting: updated });
}
