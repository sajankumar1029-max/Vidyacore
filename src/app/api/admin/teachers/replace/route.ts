import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { ADMIN_ROLES, hashPassword, requireApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { sendNotification, writeAuditLog } from "@/lib/audit";
import { formatTeachingSpecialization } from "@/lib/exam-tracks";
import { normalizeIndianPhone } from "@/lib/phone";
import { assignMatchingSubjectsToTeacher } from "@/lib/teacher-invites";

const replaceSchema = z.object({
  departingTeacherId: z.string().min(1, "Please select the departing teacher."),
  mode: z.enum(["EXISTING", "NEW"]),
  targetTeacherId: z.string().optional(),
  deactivateOld: z.boolean().optional().default(true),
  newTeacher: z
    .object({
      fullName: z.string().trim().min(2, "Replacement teacher name is required.").max(100),
      email: z.string().trim().email("Please enter a valid email address."),
      phone: z.string().trim().optional(),
      password: z.string().min(6, "Password must be at least 6 characters.").max(100).optional(),
      teachingMedium: z.enum(["ENGLISH", "HINDI", "BOTH"]).optional().default("ENGLISH"),
      teachingSections: z.record(z.string(), z.array(z.string())).optional(),
    })
    .optional(),
});

export async function POST(req: NextRequest) {
  const { user, error } = await requireApiUser(ADMIN_ROLES);
  if (error) return error;

  try {
    const body = await req.json();
    const parsed = replaceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid replacement request." },
        { status: 400 }
      );
    }

    const { departingTeacherId, mode, targetTeacherId, deactivateOld, newTeacher } = parsed.data;

    const departing = await prisma.teacher.findUnique({
      where: { id: departingTeacherId },
      include: {
        user: { select: { id: true, fullName: true, email: true, instituteId: true } },
      },
    });
    if (!departing) {
      return NextResponse.json({ error: "Departing teacher profile not found." }, { status: 404 });
    }
    if (user.role !== "SUPER_ADMIN" && departing.user.instituteId !== user.instituteId) {
      return NextResponse.json({ error: "Forbidden for another institute." }, { status: 403 });
    }

    if (mode === "EXISTING") {
      if (!targetTeacherId) {
        return NextResponse.json(
          { error: "Please select an active teacher to transfer all data to." },
          { status: 400 }
        );
      }
      if (targetTeacherId === departingTeacherId) {
        return NextResponse.json(
          { error: "Replacement teacher must be different from the departing teacher." },
          { status: 400 }
        );
      }
      const existingTarget = await prisma.teacher.findUnique({
        where: { id: targetTeacherId },
        include: { user: { select: { id: true, instituteId: true, isActive: true } } },
      });
      if (!existingTarget) {
        return NextResponse.json({ error: "Selected replacement teacher not found." }, { status: 404 });
      }
      if (existingTarget.user.instituteId !== departing.user.instituteId) {
        return NextResponse.json(
          { error: "Replacement teacher must belong to the same institute." },
          { status: 400 }
        );
      }
      if (!existingTarget.user.isActive) {
        return NextResponse.json(
          { error: "Selected replacement teacher account is disabled." },
          { status: 400 }
        );
      }
    } else {
      if (!newTeacher) {
        return NextResponse.json(
          { error: "Please fill in the replacement teacher's details." },
          { status: 400 }
        );
      }
      const normalizedEmail = newTeacher.email.toLowerCase();
      const emailTaken = await prisma.user.findUnique({ where: { email: normalizedEmail } });
      if (emailTaken) {
        return NextResponse.json(
          { error: "An account with the replacement email already exists. Use 'Existing Teacher' mode instead." },
          { status: 409 }
        );
      }
      if (newTeacher.phone && newTeacher.phone.trim().length > 0) {
        const normalizedPhone = normalizeIndianPhone(newTeacher.phone);
        if (!normalizedPhone) {
          return NextResponse.json(
            { error: "Replacement teacher phone must be a valid 10-digit Indian mobile number." },
            { status: 400 }
          );
        }
      }
    }

    if (mode === "NEW" && (!newTeacher?.password || newTeacher.password.trim().length < 6)) {
      return NextResponse.json(
        { error: "Please enter a password of at least 6 characters for the new replacement teacher." },
        { status: 400 }
      );
    }
    const passwordHash =
      mode === "NEW"
        ? await hashPassword(newTeacher!.password!.trim())
        : null;

    const normalizedNewPhone =
      mode === "NEW" && newTeacher?.phone?.trim()
        ? normalizeIndianPhone(newTeacher.phone)
        : null;

    const result = await prisma.$transaction(async (tx) => {
      let replacementTeacherId: string;
      let replacementUserId: string;
      let replacementFullName: string;
      let replacementEmail: string;
      let replacementEmployeeCode: string;

      if (mode === "EXISTING") {
        const target = await tx.teacher.findUniqueOrThrow({
          where: { id: targetTeacherId! },
          include: { user: { select: { id: true, fullName: true, email: true } } },
        });
        replacementTeacherId = target.id;
        replacementUserId = target.user.id;
        replacementFullName = target.user.fullName;
        replacementEmail = target.user.email;
        replacementEmployeeCode = target.employeeCode;
      } else {
        const sections = newTeacher!.teachingSections || {};
        const customSpec = formatTeachingSpecialization(
          sections,
          newTeacher!.teachingMedium || "ENGLISH"
        );
        const inheritedSpec = customSpec || departing.specialization || "Faculty";

        const createdUser = await tx.user.create({
          data: {
            instituteId: departing.user.instituteId,
            fullName: newTeacher!.fullName,
            email: newTeacher!.email.toLowerCase(),
            phone: normalizedNewPhone,
            state: "Rajasthan",
            role: "TEACHER",
            passwordHash: passwordHash!,
            isActive: true,
          },
        });

        const empCode = `FAC-${Math.floor(100 + Math.random() * 899)}-${Date.now()
          .toString(36)
          .slice(-3)
          .toUpperCase()}`;

        const createdTeacher = await tx.teacher.create({
          data: {
            userId: createdUser.id,
            employeeCode: empCode,
            specialization: inheritedSpec,
          },
        });

        if (customSpec) {
          await assignMatchingSubjectsToTeacher(tx, {
            instituteId: departing.user.instituteId,
            teacherId: createdTeacher.id,
            sectionsMap: sections,
          });
        }

        replacementTeacherId = createdTeacher.id;
        replacementUserId = createdUser.id;
        replacementFullName = createdUser.fullName;
        replacementEmail = createdUser.email;
        replacementEmployeeCode = empCode;
      }

      // 1. Transfer TeacherAssignment safely (dedup via upsert to avoid @@unique P2002)
      const oldAssignments = await tx.teacherAssignment.findMany({
        where: { teacherId: departingTeacherId },
      });
      for (const a of oldAssignments) {
        await tx.teacherAssignment.upsert({
          where: {
            teacherId_batchId_subjectId: {
              teacherId: replacementTeacherId,
              batchId: a.batchId,
              subjectId: a.subjectId,
            },
          },
          update: {},
          create: {
            teacherId: replacementTeacherId,
            batchId: a.batchId,
            subjectId: a.subjectId,
          },
        });
      }
      if (oldAssignments.length > 0) {
        await tx.teacherAssignment.deleteMany({ where: { teacherId: departingTeacherId } });
      }

      // 2. Transfer ALL remaining teacher-owned academic records atomically
      const [
        questionsRes,
        testsRes,
        sectionsRes,
        testQuestionsRes,
        homeworksRes,
        correctionsRes,
        timetablesRes,
        liveClassesRes,
        recordedClassesRes,
        studyMaterialsRes,
        attendanceTeacherRes,
        attendanceMarkedByTeacherRes,
        attendanceMarkedByUserRes,
        ptmsRes,
        ptmsCreatedByRes,
      ] = await Promise.all([
        tx.question.updateMany({
          where: { createdById: departingTeacherId },
          data: { createdById: replacementTeacherId },
        }),
        tx.test.updateMany({
          where: { createdById: departingTeacherId },
          data: { createdById: replacementTeacherId },
        }),
        tx.testSection.updateMany({
          where: { assignedTeacherId: departingTeacherId },
          data: { assignedTeacherId: replacementTeacherId },
        }),
        tx.testQuestion.updateMany({
          where: { addedByTeacherId: departingTeacherId },
          data: { addedByTeacherId: replacementTeacherId },
        }),
        tx.homework.updateMany({
          where: { teacherId: departingTeacherId },
          data: { teacherId: replacementTeacherId },
        }),
        tx.homeworkCorrection.updateMany({
          where: { teacherId: departingTeacherId },
          data: { teacherId: replacementTeacherId },
        }),
        tx.timetable.updateMany({
          where: { teacherId: departingTeacherId },
          data: { teacherId: replacementTeacherId },
        }),
        tx.liveClass.updateMany({
          where: { teacherId: departingTeacherId },
          data: { teacherId: replacementTeacherId },
        }),
        tx.recordedClass.updateMany({
          where: { teacherId: departingTeacherId },
          data: { teacherId: replacementTeacherId },
        }),
        tx.studyMaterial.updateMany({
          where: { uploadedById: departingTeacherId },
          data: { uploadedById: replacementTeacherId },
        }),
        tx.attendance.updateMany({
          where: { teacherId: departingTeacherId },
          data: { teacherId: replacementTeacherId },
        }),
        tx.attendance.updateMany({
          where: { markedById: departingTeacherId },
          data: { markedById: replacementTeacherId },
        }),
        tx.attendance.updateMany({
          where: { markedById: departing.user.id },
          data: { markedById: replacementUserId },
        }),
        tx.parentTeacherMeeting.updateMany({
          where: { teacherId: departingTeacherId },
          data: { teacherId: replacementTeacherId },
        }),
        tx.parentTeacherMeeting.updateMany({
          where: { createdById: departing.user.id },
          data: { createdById: replacementUserId },
        }),
      ]);

      // 3. Record clear handover note in departing teacher's bio
      const handoverDate = new Date().toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
      });
      const handoverNote = `Replaced by ${replacementFullName} (${replacementEmployeeCode}) on ${handoverDate}. All historical data transferred safely.`;
      await tx.teacher.update({
        where: { id: departingTeacherId },
        data: {
          bio: departing.bio ? `${departing.bio}\n\n${handoverNote}` : handoverNote,
        },
      });

      // 4. Deactivate departing teacher login and revoke active sessions
      if (deactivateOld) {
        await tx.user.update({
          where: { id: departing.user.id },
          data: { isActive: false },
        });
        await tx.session.deleteMany({
          where: { userId: departing.user.id },
        });
      }

      const transferredCounts = {
        assignments: oldAssignments.length,
        questions: questionsRes.count,
        tests: testsRes.count,
        testSections: sectionsRes.count,
        testQuestions: testQuestionsRes.count,
        homeworks: homeworksRes.count,
        corrections: correctionsRes.count,
        timetables: timetablesRes.count,
        liveClasses: liveClassesRes.count,
        recordedClasses: recordedClassesRes.count,
        studyMaterials: studyMaterialsRes.count,
        attendance:
          attendanceTeacherRes.count +
          attendanceMarkedByTeacherRes.count +
          attendanceMarkedByUserRes.count,
        ptms: Math.max(ptmsRes.count, ptmsCreatedByRes.count),
      };

      const totalTransferred = Object.values(transferredCounts).reduce((a, b) => a + b, 0);

      return {
        replacement: {
          id: replacementTeacherId,
          userId: replacementUserId,
          fullName: replacementFullName,
          email: replacementEmail,
          employeeCode: replacementEmployeeCode,
        },
        transferredCounts,
        totalTransferred,
      };
    });

    await writeAuditLog({
      instituteId: departing.user.instituteId,
      userId: user.id,
      action: "TEACHER_REPLACED",
      entityType: "Teacher",
      entityId: departingTeacherId,
      details: {
        departingTeacherName: departing.user.fullName,
        departingTeacherEmail: departing.user.email,
        replacementTeacherId: result.replacement.id,
        replacementTeacherName: result.replacement.fullName,
        replacementTeacherEmail: result.replacement.email,
        mode,
        deactivateOld,
        transferredCounts: result.transferredCounts,
        totalTransferred: result.totalTransferred,
      },
    });

    await sendNotification({
      userId: result.replacement.userId,
      type: "ANNOUNCEMENT",
      title: "Teaching Profile & Data Assigned to You",
      message: `All classes, assignments, tests, questions, homework, and academic records previously managed by ${departing.user.fullName} have been safely transferred to your account (${result.totalTransferred} records).`,
      linkUrl: "/teacher",
    });

    return NextResponse.json({
      ok: true,
      departing: {
        id: departingTeacherId,
        fullName: departing.user.fullName,
        deactivated: deactivateOld,
      },
      replacement: result.replacement,
      transferredCounts: result.transferredCounts,
      totalTransferred: result.totalTransferred,
    });
  } catch (err) {
    console.error("Teacher replace error:", err);
    return NextResponse.json(
      { error: "Failed to replace teacher. No data was modified." },
      { status: 500 }
    );
  }
}
