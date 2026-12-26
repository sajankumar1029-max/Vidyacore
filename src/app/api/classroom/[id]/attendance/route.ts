import { NextRequest, NextResponse } from "next/server";
import { AttendanceStatus, Prisma } from "@prisma/client";
import { requireApiUser, isAdminRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";

interface JoinLogEntry {
  joinedAt: string;
  leftAt?: string;
  durationMin?: number;
}

function calcTotalMinutes(entries: JoinLogEntry[]): number {
  let totalSec = 0;
  for (const entry of entries) {
    const start = new Date(entry.joinedAt).getTime();
    const end = entry.leftAt ? new Date(entry.leftAt).getTime() : Date.now();
    if (Number.isFinite(start) && Number.isFinite(end) && end > start) {
      totalSec += (end - start) / 1000;
    }
  }
  return Math.max(0, Math.round(totalSec / 60));
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireApiUser([
    "TEACHER",
    "SUPER_ADMIN",
    "INSTITUTE_ADMIN",
    "ACADEMIC_COORDINATOR",
  ]);
  if (error) return error;

  const { id } = await context.params;
  const body = await req.json();
  const action = String(body.action || "").toUpperCase();
  if (!["JOIN", "LEAVE", "END"].includes(action)) {
    return NextResponse.json({ error: "Invalid action. Use JOIN, LEAVE, or END." }, { status: 400 });
  }

  const liveClass = await prisma.liveClass.findUnique({
    where: { id },
    include: {
      teacher: { include: { user: { select: { id: true, fullName: true } } } },
      batch: { select: { name: true } },
    },
  });
  if (!liveClass) {
    return NextResponse.json({ error: "Live class not found." }, { status: 404 });
  }

  if (user.role === "TEACHER" && user.teacherId && liveClass.teacherId !== user.teacherId) {
    return NextResponse.json({ error: "Only the assigned teacher or an admin can log attendance for this class." }, { status: 403 });
  }

  const now = new Date();
  const log: JoinLogEntry[] = Array.isArray(liveClass.joinLog)
    ? (liveClass.joinLog as unknown as JoinLogEntry[])
    : [];

  if (action === "JOIN") {
    const hasOpen = log.some((e) => !e.leftAt);
    if (!hasOpen) {
      log.push({ joinedAt: now.toISOString() });
    }
    const firstJoin = liveClass.teacherJoinedAt ?? now;
    const lateByMin = Math.round((firstJoin.getTime() - liveClass.scheduledAt.getTime()) / 60000);
    const status: AttendanceStatus = lateByMin > 5 ? "LATE" : "PRESENT";

    const updated = await prisma.liveClass.update({
      where: { id },
      data: {
        status: "LIVE",
        teacherJoinedAt: firstJoin,
        joinLog: log as unknown as Prisma.InputJsonValue,
      },
      include: {
        batch: { select: { id: true, name: true } },
        subject: { select: { id: true, name: true, color: true } },
        chapter: { select: { id: true, name: true } },
        teacher: { include: { user: { select: { fullName: true, avatarUrl: true } } } },
      },
    });

    // Record teacher attendance row if not already logged for this class
    const tag = `LIVE:${id}`;
    const existingAtt = await prisma.attendance.findFirst({
      where: { teacherId: liveClass.teacherId, sessionTag: tag },
    });
    if (!existingAtt) {
      await prisma.attendance.create({
        data: {
          batchId: liveClass.batchId,
          teacherId: liveClass.teacherId,
          markedById: user.id,
          date: now,
          status,
          sessionTag: tag,
          remarks: lateByMin > 5 ? `Joined ${lateByMin} min late` : "Joined on time",
        },
      });
    }

    await writeAuditLog({
      instituteId: user.instituteId,
      userId: user.id,
      action: "TEACHER_CLASS_JOINED",
      entityType: "LiveClass",
      entityId: id,
      details: { teacher: liveClass.teacher.user.fullName, batch: liveClass.batch.name, lateByMin, isAdminOverride: isAdminRole(user.role) },
    });

    return NextResponse.json({ liveClass: updated, lateByMin });
  }

  // LEAVE or END
  for (let i = log.length - 1; i >= 0; i--) {
    if (!log[i].leftAt) {
      const startMs = new Date(log[i].joinedAt).getTime();
      log[i].leftAt = now.toISOString();
      log[i].durationMin = Math.max(0, Math.round((now.getTime() - startMs) / 60000));
      break;
    }
  }
  // Fallback if class was started before joinLog tracking
  if (log.length === 0 && liveClass.teacherJoinedAt) {
    log.push({
      joinedAt: liveClass.teacherJoinedAt.toISOString(),
      leftAt: now.toISOString(),
      durationMin: Math.max(0, Math.round((now.getTime() - liveClass.teacherJoinedAt.getTime()) / 60000)),
    });
  }

  const actualDurationMin = calcTotalMinutes(log);
  const updated = await prisma.liveClass.update({
    where: { id },
    data: {
      status: action === "END" ? "ENDED" : liveClass.status,
      teacherEndedAt: now,
      actualDurationMin,
      joinLog: log as unknown as Prisma.InputJsonValue,
    },
    include: {
      batch: { select: { id: true, name: true } },
      subject: { select: { id: true, name: true, color: true } },
      chapter: { select: { id: true, name: true } },
      teacher: { include: { user: { select: { fullName: true, avatarUrl: true } } } },
    },
  });

  const tag = `LIVE:${id}`;
  const existingAtt = await prisma.attendance.findFirst({
    where: { teacherId: liveClass.teacherId, sessionTag: tag },
  });
  if (existingAtt) {
    const suffix = `Duration: ${actualDurationMin}/${liveClass.durationMin} min`;
    const baseRemark = (existingAtt.remarks || "").split(" · Duration:")[0];
    await prisma.attendance.update({
      where: { id: existingAtt.id },
      data: { remarks: `${baseRemark} · ${suffix}`.trim() },
    });
  }

  await writeAuditLog({
    instituteId: user.instituteId,
    userId: user.id,
    action: action === "END" ? "TEACHER_CLASS_ENDED" : "TEACHER_CLASS_LEFT",
    entityType: "LiveClass",
    entityId: id,
    details: { teacher: liveClass.teacher.user.fullName, actualDurationMin, scheduledMin: liveClass.durationMin },
  });

  return NextResponse.json({ liveClass: updated, actualDurationMin });
}
