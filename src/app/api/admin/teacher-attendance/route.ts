import { NextRequest, NextResponse } from "next/server";
import { requireApiUser, ADMIN_ROLES, isPlatformAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

interface JoinLogEntry {
  joinedAt: string;
  leftAt?: string;
  durationMin?: number;
}

export async function GET(req: NextRequest) {
  const { user, error } = await requireApiUser(ADMIN_ROLES);
  if (error) return error;

  const teacherIdFilter = req.nextUrl.searchParams.get("teacherId");
  const statusFilter = req.nextUrl.searchParams.get("status");
  const instituteIdFilter = req.nextUrl.searchParams.get("instituteId");

  const instWhere = isPlatformAdmin(user.role)
    ? instituteIdFilter && instituteIdFilter !== "ALL"
      ? { batch: { instituteId: instituteIdFilter } }
      : {}
    : { batch: { instituteId: user.instituteId } };

  const classes = await prisma.liveClass.findMany({
    where: {
      ...instWhere,
      ...(teacherIdFilter && teacherIdFilter !== "ALL" ? { teacherId: teacherIdFilter } : {}),
    },
    include: {
      batch: { select: { id: true, name: true, institute: { select: { id: true, name: true, code: true } } } },
      subject: { select: { id: true, name: true, color: true } },
      teacher: {
        include: {
          user: { select: { id: true, fullName: true, email: true, avatarUrl: true } },
        },
      },
    },
    orderBy: { scheduledAt: "desc" },
    take: 150,
  });

  const now = Date.now();
  const rows = classes.map((c) => {
    const joinedAt = c.teacherJoinedAt ? new Date(c.teacherJoinedAt) : null;
    const endedAt = c.teacherEndedAt ? new Date(c.teacherEndedAt) : null;
    const schedAt = new Date(c.scheduledAt);
    const lateByMin = joinedAt ? Math.round((joinedAt.getTime() - schedAt.getTime()) / 60000) : null;

    let actualDurationMin = c.actualDurationMin ?? null;
    if (c.status === "LIVE" && joinedAt && actualDurationMin === null) {
      actualDurationMin = Math.max(0, Math.round((now - joinedAt.getTime()) / 60000));
    }

    let punctuality: "ON_TIME" | "LATE" | "EARLY_EXIT" | "IN_PROGRESS" | "MISSED" | "SCHEDULED" = "SCHEDULED";
    if (!joinedAt) {
      punctuality = schedAt.getTime() + c.durationMin * 60000 < now ? "MISSED" : "SCHEDULED";
    } else if (c.status === "LIVE") {
      punctuality = lateByMin !== null && lateByMin > 5 ? "LATE" : "IN_PROGRESS";
    } else if (lateByMin !== null && lateByMin > 5) {
      punctuality = "LATE";
    } else if (actualDurationMin !== null && actualDurationMin < Math.max(10, c.durationMin - 10)) {
      punctuality = "EARLY_EXIT";
    } else {
      punctuality = "ON_TIME";
    }

    const joinLog: JoinLogEntry[] = Array.isArray(c.joinLog)
      ? (c.joinLog as unknown as JoinLogEntry[])
      : [];

    return {
      id: c.id,
      title: c.title,
      status: c.status,
      batchName: c.batch.name,
      instituteId: c.batch.institute.id,
      instituteName: c.batch.institute.name,
      instituteCode: c.batch.institute.code,
      subjectName: c.subject.name,
      subjectColor: c.subject.color,
      teacherId: c.teacherId,
      teacherName: c.teacher.user.fullName,
      teacherCode: c.teacher.employeeCode,
      teacherAvatarUrl: c.teacher.user.avatarUrl,
      scheduledAt: c.scheduledAt,
      scheduledDurationMin: c.durationMin,
      teacherJoinedAt: c.teacherJoinedAt,
      teacherEndedAt: c.teacherEndedAt,
      actualDurationMin,
      lateByMin,
      punctuality,
      sessionsCount: joinLog.length,
    };
  });

  const filtered =
    statusFilter && statusFilter !== "ALL"
      ? rows.filter((r) => r.punctuality === statusFilter)
      : rows;

  // Per-teacher rollups
  const map = new Map<
    string,
    {
      teacherId: string;
      teacherName: string;
      teacherCode: string;
      avatarUrl: string | null;
      totalClasses: number;
      conducted: number;
      lateCount: number;
      missedCount: number;
      totalMinutesTaught: number;
      totalScheduledMin: number;
    }
  >();

  for (const r of rows) {
    const cur = map.get(r.teacherId) ?? {
      teacherId: r.teacherId,
      teacherName: r.teacherName,
      teacherCode: r.teacherCode,
      avatarUrl: r.teacherAvatarUrl,
      totalClasses: 0,
      conducted: 0,
      lateCount: 0,
      missedCount: 0,
      totalMinutesTaught: 0,
      totalScheduledMin: 0,
    };
    cur.totalClasses++;
    cur.totalScheduledMin += r.scheduledDurationMin;
    if (r.teacherJoinedAt) {
      cur.conducted++;
      cur.totalMinutesTaught += r.actualDurationMin ?? 0;
    }
    if (r.punctuality === "LATE") cur.lateCount++;
    if (r.punctuality === "MISSED") cur.missedCount++;
    map.set(r.teacherId, cur);
  }

  const summaries = [...map.values()].map((s) => ({
    ...s,
    avgDurationMin: s.conducted > 0 ? Math.round(s.totalMinutesTaught / s.conducted) : 0,
    onTimePct: s.conducted > 0 ? Math.round(((s.conducted - s.lateCount) / s.conducted) * 100) : 100,
  }));

  const conductedTotal = rows.filter((r) => r.teacherJoinedAt).length;
  const totalTaughtMin = rows.reduce((acc, r) => acc + (r.actualDurationMin ?? 0), 0);

  return NextResponse.json({
    kpis: {
      totalClasses: rows.length,
      conductedClasses: conductedTotal,
      missedClasses: rows.filter((r) => r.punctuality === "MISSED").length,
      lateJoins: rows.filter((r) => r.punctuality === "LATE").length,
      avgDurationMin: conductedTotal > 0 ? Math.round(totalTaughtMin / conductedTotal) : 0,
      totalHoursTaught: Math.round((totalTaughtMin / 60) * 10) / 10,
    },
    summaries,
    classes: filtered,
  });
}
