import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { AttendanceStatus, PaymentStatus, Prisma } from "@prisma/client";
import { ADMIN_ROLES, isPlatformAdmin, requireApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";

function canAccessInstitute(role: string, userInstituteId: string, targetId: string) {
  return isPlatformAdmin(role) || userInstituteId === targetId;
}

function makeInvoiceNumber(schoolCode: string): string {
  const cleanCode = schoolCode.replace(/[^A-Z0-9]/g, "").slice(0, 6) || "SCH";
  const yr = new Date().getFullYear().toString().slice(-2);
  const rand = Math.floor(10000 + Math.random() * 89999);
  const suffix = Date.now().toString(36).slice(-3).toUpperCase();
  return `INV-${cleanCode}-${yr}-${rand}${suffix}`;
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireApiUser(ADMIN_ROLES);
  if (error) return error;

  const { id } = await context.params;
  if (!canAccessInstitute(user.role, user.instituteId, id)) {
    return NextResponse.json({ error: "Forbidden for another school." }, { status: 403 });
  }

  try {
    const school = await prisma.institute.findUnique({
      where: { id },
      include: {
        classes: { orderBy: { level: "asc" } },
        batches: {
          orderBy: { name: "asc" },
          select: { id: true, name: true, code: true, classLevelId: true, medium: true, capacity: true },
        },
        sessions: {
          where: { isCurrent: true },
          take: 1,
          select: { id: true, name: true },
        },
      },
    });
    if (!school) {
      return NextResponse.json({ error: "School profile not found." }, { status: 404 });
    }

    const filterClassId = req.nextUrl.searchParams.get("classLevelId") || "ALL";
    const filterFeeStatus = req.nextUrl.searchParams.get("feeStatus") || "ALL";
    const search = (req.nextUrl.searchParams.get("q") || "").trim().toLowerCase();
    const dateParam = req.nextUrl.searchParams.get("date");
    const targetDateStr =
      dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam)
        ? dateParam
        : new Date().toISOString().slice(0, 10);
    const dayStart = new Date(`${targetDateStr}T00:00:00.000Z`);
    const dayEnd = new Date(`${targetDateStr}T23:59:59.999Z`);

    const [students, payments, attendanceRows] = await Promise.all([
      prisma.student.findMany({
        where: { user: { instituteId: school.id } },
        include: {
          user: {
            select: {
              id: true,
              fullName: true,
              email: true,
              phone: true,
              avatarUrl: true,
              isActive: true,
            },
          },
          classLevel: { select: { id: true, name: true, level: true } },
          enrollments: {
            where: { isActive: true },
            take: 1,
            include: { batch: { select: { id: true, name: true, classLevelId: true } } },
          },
          parentRelations: {
            take: 1,
            include: {
              parent: { include: { user: { select: { fullName: true, phone: true } } } },
            },
          },
          testResults: {
            select: { percentage: true },
            take: 20,
          },
        },
        orderBy: { rollNumber: "asc" },
      }),
      prisma.payment.findMany({
        where: { student: { user: { instituteId: school.id } } },
        include: {
          student: {
            select: {
              id: true,
              rollNumber: true,
              classLevelId: true,
              user: { select: { fullName: true } },
              classLevel: { select: { name: true } },
            },
          },
        },
        orderBy: { createdAt: "desc" },
        take: 250,
      }),
      prisma.attendance.findMany({
        where: {
          studentId: { not: null },
          batch: { instituteId: school.id },
        },
        select: {
          id: true,
          studentId: true,
          batchId: true,
          date: true,
          status: true,
          remarks: true,
        },
        orderBy: { date: "desc" },
      }),
    ]);

    // Group attendance & payments per student
    const attByStudent = new Map<
      string,
      { total: number; present: number; absent: number; late: number; todayStatus: AttendanceStatus | null }
    >();
    for (const a of attendanceRows) {
      if (!a.studentId) continue;
      const cur = attByStudent.get(a.studentId) || {
        total: 0,
        present: 0,
        absent: 0,
        late: 0,
        todayStatus: null,
      };
      cur.total++;
      if (a.status === "PRESENT") cur.present++;
      else if (a.status === "ABSENT") cur.absent++;
      else if (a.status === "LATE") cur.late++;
      if (a.date >= dayStart && a.date <= dayEnd && !cur.todayStatus) {
        cur.todayStatus = a.status;
      }
      attByStudent.set(a.studentId, cur);
    }

    const payByStudent = new Map<
      string,
      { paid: number; pending: number; count: number }
    >();
    for (const p of payments) {
      if (!p.studentId) continue;
      const cur = payByStudent.get(p.studentId) || { paid: 0, pending: 0, count: 0 };
      cur.count++;
      if (p.status === "COMPLETED") cur.paid += p.amount;
      else if (p.status === "PENDING") cur.pending += p.amount;
      payByStudent.set(p.studentId, cur);
    }

    // Build enriched student list
    const enrichedStudents = students.map((s) => {
      const effectiveClassId =
        s.classLevelId || s.enrollments[0]?.batch.classLevelId || null;
      const matchedClass = school.classes.find((c) => c.id === effectiveClassId);
      const att = attByStudent.get(s.id) || {
        total: 0,
        present: 0,
        absent: 0,
        late: 0,
        todayStatus: null,
      };
      const pay = payByStudent.get(s.id) || { paid: 0, pending: 0, count: 0 };
      const attPct =
        att.total > 0 ? Math.round(((att.present + att.late) / att.total) * 100) : 0;
      const feeStatus: "PAID" | "PARTIAL" | "PENDING" | "NO_FEE" =
        pay.pending > 0 && pay.paid > 0
          ? "PARTIAL"
          : pay.pending > 0
          ? "PENDING"
          : pay.paid > 0
          ? "PAID"
          : "NO_FEE";
      const avgScore =
        s.testResults.length > 0
          ? Math.round(
              s.testResults.reduce((acc, r) => acc + r.percentage, 0) /
                s.testResults.length
            )
          : null;

      return {
        id: s.id,
        userId: s.user.id,
        fullName: s.user.fullName,
        email: s.user.email,
        phone: s.user.phone,
        isActive: s.user.isActive,
        rollNumber: s.rollNumber,
        medium: s.medium,
        classLevelId: matchedClass?.id || null,
        className: matchedClass?.name || "Unassigned",
        classLevel: matchedClass?.level ?? 99,
        batchId: s.enrollments[0]?.batch.id || null,
        batchName: s.enrollments[0]?.batch.name || "Unassigned",
        parentName: s.parentRelations[0]?.parent.user.fullName || null,
        parentPhone: s.parentRelations[0]?.parent.user.phone || s.guardianContact || null,
        attendanceTotal: att.total,
        attendancePresent: att.present,
        attendanceAbsent: att.absent,
        attendanceLate: att.late,
        attendancePct: attPct,
        todayStatus: att.todayStatus,
        feesPaid: Math.round(pay.paid),
        feesPending: Math.round(pay.pending),
        feeStatus,
        avgScore,
      };
    });

    // Build Class-wise rollup
    const settingsObj =
      school.settings && typeof school.settings === "object" && !Array.isArray(school.settings)
        ? (school.settings as Record<string, unknown>)
        : {};
    const feeConfig =
      settingsObj.feeConfig &&
      typeof settingsObj.feeConfig === "object" &&
      !Array.isArray(settingsObj.feeConfig)
        ? (settingsObj.feeConfig as Record<string, unknown>)
        : {};
    const classFeesMap =
      feeConfig.classFees &&
      typeof feeConfig.classFees === "object" &&
      !Array.isArray(feeConfig.classFees)
        ? (feeConfig.classFees as Record<string, number>)
        : {};

    const classMap = new Map<
      string,
      {
        id: string;
        name: string;
        level: number;
        studentCount: number;
        batchCount: number;
        feesCollected: number;
        feesPending: number;
        paidCount: number;
        pendingCount: number;
        attSum: number;
        attWithData: number;
        presentToday: number;
        absentToday: number;
        lateToday: number;
        configuredFee: number;
      }
    >();

    for (const c of school.classes) {
      classMap.set(c.id, {
        id: c.id,
        name: c.name,
        level: c.level,
        studentCount: 0,
        batchCount: school.batches.filter((b) => b.classLevelId === c.id).length,
        feesCollected: 0,
        feesPending: 0,
        paidCount: 0,
        pendingCount: 0,
        attSum: 0,
        attWithData: 0,
        presentToday: 0,
        absentToday: 0,
        lateToday: 0,
        configuredFee: Number(classFeesMap[c.id] ?? feeConfig.defaultAnnualFee ?? 0),
      });
    }

    const unassignedKey = "UNASSIGNED";
    for (const st of enrichedStudents) {
      const key = st.classLevelId || unassignedKey;
      let entry = classMap.get(key);
      if (!entry) {
        entry = {
          id: unassignedKey,
          name: "Unassigned",
          level: 99,
          studentCount: 0,
          batchCount: 0,
          feesCollected: 0,
          feesPending: 0,
          paidCount: 0,
          pendingCount: 0,
          attSum: 0,
          attWithData: 0,
          presentToday: 0,
          absentToday: 0,
          lateToday: 0,
          configuredFee: Number(feeConfig.defaultAnnualFee ?? 0),
        };
        classMap.set(key, entry);
      }
      entry.studentCount++;
      entry.feesCollected += st.feesPaid;
      entry.feesPending += st.feesPending;
      if (st.feeStatus === "PAID") entry.paidCount++;
      if (st.feeStatus === "PENDING" || st.feeStatus === "PARTIAL") entry.pendingCount++;
      if (st.attendanceTotal > 0) {
        entry.attSum += st.attendancePct;
        entry.attWithData++;
      }
      if (st.todayStatus === "PRESENT") entry.presentToday++;
      else if (st.todayStatus === "ABSENT") entry.absentToday++;
      else if (st.todayStatus === "LATE") entry.lateToday++;
    }

    const classWise = Array.from(classMap.values())
      .sort((a, b) => a.level - b.level)
      .map((c) => {
        const totalBilled = c.feesCollected + c.feesPending;
        return {
          ...c,
          attendancePct:
            c.attWithData > 0 ? Math.round(c.attSum / c.attWithData) : 0,
          collectionPct:
            totalBilled > 0 ? Math.round((c.feesCollected / totalBilled) * 100) : 0,
        };
      });

    // Apply filters to student roster
    const filteredStudents = enrichedStudents.filter((s) => {
      if (filterClassId !== "ALL") {
        if (filterClassId === "UNASSIGNED" && s.classLevelId !== null) return false;
        if (filterClassId !== "UNASSIGNED" && s.classLevelId !== filterClassId) return false;
      }
      if (filterFeeStatus !== "ALL" && s.feeStatus !== filterFeeStatus) return false;
      if (search) {
        const hay = `${s.fullName} ${s.rollNumber} ${s.email} ${s.parentName || ""} ${s.className}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

    const totalFeesCollected = enrichedStudents.reduce((a, b) => a + b.feesPaid, 0);
    const totalFeesPending = enrichedStudents.reduce((a, b) => a + b.feesPending, 0);
    const studentsWithAtt = enrichedStudents.filter((s) => s.attendanceTotal > 0);
    const overallAttendancePct =
      studentsWithAtt.length > 0
        ? Math.round(
            studentsWithAtt.reduce((a, b) => a + b.attendancePct, 0) /
              studentsWithAtt.length
          )
        : 0;

    return NextResponse.json({
      school: {
        id: school.id,
        name: school.name,
        code: school.code,
        city: school.city,
        state: school.state,
        address: school.address,
        phone: school.phone,
        email: school.email,
        maxStudents: school.maxStudents,
        isActive: school.isActive,
        sessionName: school.sessions[0]?.name || "2026-27",
        defaultAnnualFee: Number(feeConfig.defaultAnnualFee || 0),
        classFees: classFeesMap,
      },
      summary: {
        totalStudents: enrichedStudents.length,
        activeClasses: school.classes.length,
        totalFeesCollected,
        totalFeesPending,
        collectionRatePct:
          totalFeesCollected + totalFeesPending > 0
            ? Math.round((totalFeesCollected / (totalFeesCollected + totalFeesPending)) * 100)
            : 0,
        overallAttendancePct,
        presentToday: enrichedStudents.filter((s) => s.todayStatus === "PRESENT").length,
        absentToday: enrichedStudents.filter((s) => s.todayStatus === "ABSENT").length,
        lateToday: enrichedStudents.filter((s) => s.todayStatus === "LATE").length,
        selectedDate: targetDateStr,
      },
      classes: school.classes,
      batches: school.batches,
      classWise,
      students: filteredStudents,
      allStudentsCount: enrichedStudents.length,
      payments: payments.map((p) => ({
        id: p.id,
        invoiceNumber: p.invoiceNumber,
        studentId: p.studentId,
        studentName: p.student?.user.fullName || "Student",
        rollNumber: p.student?.rollNumber || "",
        className: p.student?.classLevel?.name || "Unassigned",
        amount: p.amount,
        currency: p.currency,
        method: p.method,
        status: p.status,
        paidAt: p.paidAt,
        notes: p.notes,
        createdAt: p.createdAt,
      })),
    });
  } catch (err) {
    console.error("School profile GET error:", err);
    return NextResponse.json(
      { error: "Failed to load individual school profile." },
      { status: 500 }
    );
  }
}

const patchSchoolSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  city: z.string().trim().max(60).optional(),
  state: z.string().trim().max(60).optional(),
  address: z.string().trim().max(240).optional(),
  phone: z.string().trim().max(20).optional(),
  email: z.string().trim().email().optional().or(z.literal("")),
  maxStudents: z.coerce.number().int().min(10).max(50000).optional(),
  isActive: z.boolean().optional(),
  defaultAnnualFee: z.coerce.number().min(0).max(500000).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireApiUser(ADMIN_ROLES);
  if (error) return error;

  const { id } = await context.params;
  if (user.role !== "SUPER_ADMIN" && (user.role !== "INSTITUTE_ADMIN" || user.instituteId !== id)) {
    return NextResponse.json({ error: "Only Super Admin or this school's Admin can update school details." }, { status: 403 });
  }

  try {
    const body = await req.json();
    const parsed = patchSchoolSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid school update." },
        { status: 400 }
      );
    }

    const existing = await prisma.institute.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "School not found." }, { status: 404 });
    }

    const d = parsed.data;
    const settingsObj =
      existing.settings && typeof existing.settings === "object" && !Array.isArray(existing.settings)
        ? { ...(existing.settings as Record<string, unknown>) }
        : {};
    if (d.defaultAnnualFee !== undefined) {
      const feeConfig =
        settingsObj.feeConfig &&
        typeof settingsObj.feeConfig === "object" &&
        !Array.isArray(settingsObj.feeConfig)
          ? { ...(settingsObj.feeConfig as Record<string, unknown>) }
          : {};
      feeConfig.defaultAnnualFee = d.defaultAnnualFee;
      settingsObj.feeConfig = feeConfig;
    }

    const updated = await prisma.institute.update({
      where: { id },
      data: {
        ...(d.name !== undefined ? { name: d.name } : {}),
        ...(d.city !== undefined ? { city: d.city || null } : {}),
        ...(d.state !== undefined ? { state: d.state || null } : {}),
        ...(d.address !== undefined ? { address: d.address || null } : {}),
        ...(d.phone !== undefined ? { phone: d.phone || null } : {}),
        ...(d.email !== undefined ? { email: d.email || null } : {}),
        ...(d.maxStudents !== undefined ? { maxStudents: d.maxStudents } : {}),
        ...(d.isActive !== undefined && user.role === "SUPER_ADMIN"
          ? { isActive: d.isActive }
          : {}),
        settings: settingsObj as unknown as Prisma.InputJsonValue,
      },
    });

    await writeAuditLog({
      instituteId: id,
      userId: user.id,
      action: "SCHOOL_PROFILE_UPDATED",
      entityType: "Institute",
      entityId: id,
    });

    return NextResponse.json({ ok: true, school: updated });
  } catch (err) {
    console.error("School PATCH error:", err);
    return NextResponse.json({ error: "Failed to update school." }, { status: 500 });
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireApiUser(ADMIN_ROLES);
  if (error) return error;

  const { id } = await context.params;
  if (user.role !== "SUPER_ADMIN" && (user.role !== "INSTITUTE_ADMIN" || user.instituteId !== id)) {
    return NextResponse.json({ error: "Only Super Admin or this school's Admin can modify school records." }, { status: 403 });
  }

  try {
    const body = await req.json();
    const action = String(body?.action || "");

    const school = await prisma.institute.findUnique({
      where: { id },
      select: { id: true, code: true, name: true },
    });
    if (!school) {
      return NextResponse.json({ error: "School not found." }, { status: 404 });
    }

    if (action === "RECORD_FEE") {
      const studentId = String(body.studentId || "");
      const amount = Number(body.amount);
      const status: PaymentStatus =
        body.status === "PENDING" ? "PENDING" : "COMPLETED";
      const method = String(body.method || "UPI").toUpperCase();
      const notes = body.notes ? String(body.notes).trim().slice(0, 200) : null;

      if (!studentId || !Number.isFinite(amount) || amount <= 0) {
        return NextResponse.json(
          { error: "Select a student and enter a valid fee amount (> 0)." },
          { status: 400 }
        );
      }

      const student = await prisma.student.findFirst({
        where: { id: studentId, user: { instituteId: school.id } },
        select: { id: true, user: { select: { fullName: true } } },
      });
      if (!student) {
        return NextResponse.json({ error: "Student not found in this school." }, { status: 404 });
      }

      const payment = await prisma.payment.create({
        data: {
          studentId: student.id,
          invoiceNumber: makeInvoiceNumber(school.code),
          amount,
          currency: "INR",
          method,
          status,
          paidAt: status === "COMPLETED" ? new Date() : null,
          notes,
        },
      });

      await writeAuditLog({
        instituteId: school.id,
        userId: user.id,
        action: status === "COMPLETED" ? "FEE_COLLECTED" : "FEE_INVOICE_CREATED",
        entityType: "Payment",
        entityId: payment.id,
        details: { studentId: student.id, amount, method, status, notes },
      });

      return NextResponse.json({ ok: true, payment }, { status: 201 });
    }

    if (action === "MARK_PAYMENT_PAID") {
      const paymentId = String(body.paymentId || "");
      const method = String(body.method || "UPI").toUpperCase();
      const existing = await prisma.payment.findFirst({
        where: { id: paymentId, student: { user: { instituteId: school.id } } },
      });
      if (!existing) {
        return NextResponse.json({ error: "Fee invoice not found." }, { status: 404 });
      }
      const updated = await prisma.payment.update({
        where: { id: existing.id },
        data: {
          status: "COMPLETED",
          method,
          paidAt: new Date(),
        },
      });
      await writeAuditLog({
        instituteId: school.id,
        userId: user.id,
        action: "FEE_MARKED_PAID",
        entityType: "Payment",
        entityId: updated.id,
        details: { amount: updated.amount, method },
      });
      return NextResponse.json({ ok: true, payment: updated });
    }

    if (action === "DELETE_PAYMENT") {
      const paymentId = String(body.paymentId || "");
      const existing = await prisma.payment.findFirst({
        where: { id: paymentId, student: { user: { instituteId: school.id } } },
      });
      if (!existing) {
        return NextResponse.json({ error: "Fee invoice not found." }, { status: 404 });
      }
      await prisma.payment.delete({ where: { id: existing.id } });
      await writeAuditLog({
        instituteId: school.id,
        userId: user.id,
        action: "FEE_DELETED",
        entityType: "Payment",
        entityId: paymentId,
      });
      return NextResponse.json({ ok: true });
    }

    if (action === "GENERATE_CLASS_FEES") {
      const classLevelId = String(body.classLevelId || "");
      const amount = Number(body.amount);
      const notes = String(body.notes || "Tuition Fee").trim().slice(0, 180);

      if (!classLevelId || !Number.isFinite(amount) || amount <= 0) {
        return NextResponse.json(
          { error: "Select a class and enter a valid fee amount (> 0)." },
          { status: 400 }
        );
      }

      const targetStudents = await prisma.student.findMany({
        where: {
          user: { instituteId: school.id, isActive: true },
          OR: [
            { classLevelId },
            { enrollments: { some: { isActive: true, batch: { classLevelId } } } },
          ],
        },
        select: { id: true },
      });

      if (targetStudents.length === 0) {
        return NextResponse.json(
          { error: "No active students found in the selected class." },
          { status: 400 }
        );
      }

      const invoicesData = targetStudents.map((s) => ({
        studentId: s.id,
        invoiceNumber: makeInvoiceNumber(school.code),
        amount,
        currency: "INR",
        method: "PENDING",
        status: "PENDING" as PaymentStatus,
        notes,
      }));

      await prisma.payment.createMany({ data: invoicesData });

      await writeAuditLog({
        instituteId: school.id,
        userId: user.id,
        action: "CLASS_FEES_ASSIGNED",
        entityType: "ClassLevel",
        entityId: classLevelId,
        details: { studentCount: targetStudents.length, amount, notes },
      });

      return NextResponse.json({ ok: true, createdCount: targetStudents.length });
    }

    if (action === "MARK_CLASS_ATTENDANCE") {
      const dateStr =
        body.date && /^\d{4}-\d{2}-\d{2}$/.test(String(body.date))
          ? String(body.date)
          : new Date().toISOString().slice(0, 10);
      const entries: Array<{ studentId: string; status: string; remarks?: string }> =
        Array.isArray(body.entries) ? body.entries : [];

      if (entries.length === 0) {
        return NextResponse.json(
          { error: "No attendance rows provided." },
          { status: 400 }
        );
      }

      const dayDate = new Date(`${dateStr}T09:00:00.000Z`);
      const dayStart = new Date(`${dateStr}T00:00:00.000Z`);
      const dayEnd = new Date(`${dateStr}T23:59:59.999Z`);

      // Fallback batch for students not enrolled in a batch yet
      const defaultBatch = await prisma.batch.findFirst({
        where: { instituteId: school.id, isActive: true },
        select: { id: true },
      });

      const validStatuses = new Set<string>(["PRESENT", "ABSENT", "LATE", "EXCUSED"]);
      let saved = 0;

      for (const entry of entries) {
        const status = String(entry.status || "PRESENT").toUpperCase();
        if (!validStatuses.has(status)) continue;
        const st = await prisma.student.findFirst({
          where: { id: entry.studentId, user: { instituteId: school.id } },
          select: {
            id: true,
            enrollments: { where: { isActive: true }, take: 1, select: { batchId: true } },
          },
        });
        if (!st) continue;
        const batchId = st.enrollments[0]?.batchId || defaultBatch?.id;
        if (!batchId) continue;

        const existing = await prisma.attendance.findFirst({
          where: {
            studentId: st.id,
            date: { gte: dayStart, lte: dayEnd },
          },
          select: { id: true },
        });
        if (existing) {
          await prisma.attendance.update({
            where: { id: existing.id },
            data: {
              status: status as AttendanceStatus,
              remarks: entry.remarks || null,
              markedById: user.id,
            },
          });
        } else {
          await prisma.attendance.create({
            data: {
              batchId,
              studentId: st.id,
              markedById: user.id,
              date: dayDate,
              status: status as AttendanceStatus,
              remarks: entry.remarks || null,
              sessionTag: "SCHOOL_DAILY",
            },
          });
        }
        saved++;
      }

      await writeAuditLog({
        instituteId: school.id,
        userId: user.id,
        action: "SCHOOL_ATTENDANCE_MARKED",
        entityType: "Institute",
        entityId: school.id,
        details: { date: dateStr, saved },
      });

      return NextResponse.json({ ok: true, saved });
    }

    if (action === "ASSIGN_STUDENT_CLASS") {
      const studentId = String(body.studentId || "");
      const classLevelId = body.classLevelId ? String(body.classLevelId) : null;
      const st = await prisma.student.findFirst({
        where: { id: studentId, user: { instituteId: school.id } },
        select: { id: true },
      });
      if (!st) {
        return NextResponse.json({ error: "Student not found." }, { status: 404 });
      }
      await prisma.student.update({
        where: { id: st.id },
        data: { classLevelId },
      });
      return NextResponse.json({ ok: true });
    }

    if (action === "ADD_CLASS_LEVEL") {
      const name = String(body.name || "").trim();
      const level = Number(body.level);
      if (!name || !Number.isFinite(level)) {
        return NextResponse.json(
          { error: "Enter a class name and numeric level." },
          { status: 400 }
        );
      }
      const cls = await prisma.classLevel.create({
        data: { instituteId: school.id, name, level },
      });
      return NextResponse.json({ ok: true, classLevel: cls }, { status: 201 });
    }

    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  } catch (err) {
    console.error("School profile POST error:", err);
    return NextResponse.json(
      { error: "Failed to save school action." },
      { status: 500 }
    );
  }
}
