import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { requireApiUser, canAccessStudent } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { csvEscape } from "@/lib/utils";
import { isTestResultReleased } from "@/lib/result-publisher";

export async function GET(req: NextRequest) {
  const { user, error } = await requireApiUser();
  if (error) return error;

  const type = req.nextUrl.searchParams.get("type") || "institute";
  const format = req.nextUrl.searchParams.get("format") || "csv";
  const studentId = req.nextUrl.searchParams.get("studentId");

  let rows: Record<string, string | number | null>[] = [];
  let filename = `vidyacore-${type}-report`;

  if (type === "student" && studentId) {
    const allowed = await canAccessStudent(user, studentId);
    if (!allowed) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    const rawRes = await prisma.testResult.findMany({
      where: { studentId },
      include: {
        test: {
          select: {
            title: true,
            examTrack: true,
            resultsPublished: true,
            scheduledEndAt: true,
            publishResultsAt: true,
          },
        },
        student: { include: { user: { select: { fullName: true } } } },
      },
      orderBy: { evaluatedAt: "desc" },
    });
    const res =
      user.role === "STUDENT" || user.role === "PARENT"
        ? rawRes.filter((r) => isTestResultReleased(r.test))
        : rawRes;
    rows = res.map((r) => ({
      Student: r.student.user.fullName,
      Test: r.test.title,
      Track: r.test.examTrack,
      Marks: r.totalMarks,
      MaxMarks: r.maxMarks,
      Percentage: r.percentage,
      Accuracy: r.accuracy,
      AIR: r.airRank ?? "",
      BatchRank: r.batchRank ?? "",
      Percentile: r.percentile ?? "",
    }));
    filename = `student-report-${studentId.slice(-6)}`;
  } else if (type === "attendance") {
    const att = await prisma.attendance.findMany({
      include: { student: { include: { user: { select: { fullName: true } } } }, batch: { select: { name: true } } },
      orderBy: { date: "desc" },
      take: 200,
    });
    rows = att.map((a) => ({
      Date: a.date.toISOString().slice(0, 10),
      Batch: a.batch.name,
      Student: a.student?.user.fullName ?? "Faculty",
      Status: a.status,
      Session: a.sessionTag ?? "",
    }));
  } else if (type === "homework") {
    const subs = await prisma.homeworkSubmission.findMany({
      include: {
        homework: { include: { subject: { select: { name: true } } } },
        student: { include: { user: { select: { fullName: true } } } },
      },
      orderBy: { updatedAt: "desc" },
      take: 200,
    });
    rows = subs.map((s) => ({
      Homework: s.homework.title,
      Subject: s.homework.subject.name,
      Student: s.student.user.fullName,
      Status: s.status,
      MarksAwarded: s.marksAwarded ?? "",
      MaxMarks: s.homework.maxMarks,
      Late: s.isLate ? "Yes" : "No",
    }));
  } else if (type === "teacher-attendance") {
    const classes = await prisma.liveClass.findMany({
      include: {
        teacher: { include: { user: { select: { fullName: true } } } },
        batch: { select: { name: true } },
        subject: { select: { name: true } },
      },
      orderBy: { scheduledAt: "desc" },
      take: 200,
    });
    rows = classes.map((c) => {
      const joined = c.teacherJoinedAt ? new Date(c.teacherJoinedAt) : null;
      const ended = c.teacherEndedAt ? new Date(c.teacherEndedAt) : null;
      const lateMin = joined ? Math.round((joined.getTime() - new Date(c.scheduledAt).getTime()) / 60000) : null;
      return {
        ClassTitle: c.title,
        Teacher: c.teacher.user.fullName,
        EmployeeCode: c.teacher.employeeCode,
        Batch: c.batch.name,
        Subject: c.subject.name,
        Medium: c.medium,
        ScheduledAt: c.scheduledAt.toISOString(),
        ScheduledMinutes: c.durationMin,
        JoinedAt: joined ? joined.toISOString() : "Not Joined",
        EndedAt: ended ? ended.toISOString() : "",
        DelayMinutes: lateMin ?? "",
        TimeTaughtMinutes: c.actualDurationMin ?? 0,
        Status: c.status,
      };
    });
    filename = "vidyacore-teacher-attendance";
  } else {
    const results = await prisma.testResult.findMany({
      include: {
        test: { select: { title: true, examTrack: true } },
        student: { include: { user: { select: { fullName: true, institute: { select: { name: true } } } }, enrollments: { include: { batch: { select: { name: true } } } } } },
      },
      orderBy: { totalMarks: "desc" },
    });
    rows = results.map((r) => ({
      AIR: r.airRank ?? "",
      Student: r.student.user.fullName,
      Institute: r.student.user.institute.name,
      Batch: r.student.enrollments[0]?.batch.name ?? "",
      Test: r.test.title,
      Score: r.totalMarks,
      MaxMarks: r.maxMarks,
      Percentage: r.percentage,
      Accuracy: r.accuracy,
      Percentile: r.percentile ?? "",
    }));
  }

  if (format === "xlsx") {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ Message: "No records found" }]);
    XLSX.utils.book_append_sheet(wb, ws, "Report");
    const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
    return new NextResponse(new Uint8Array(buf), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}.xlsx"`,
      },
    });
  }

  const headers = rows.length > 0 ? Object.keys(rows[0]) : ["Message"];
  const csv = [
    headers.join(","),
    ...(rows.length ? rows.map((r) => headers.map((h) => csvEscape(r[h])).join(",")) : ["No records found"]),
  ].join("\n");

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}.csv"`,
    },
  });
}
