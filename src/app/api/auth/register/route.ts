import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { ExamTrack, UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { attachSessionCookie, createSession, hashPassword } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { getDashboardPathForRole } from "@/lib/utils";
import { formatTeachingSpecialization } from "@/lib/exam-tracks";
import { findVerifiedStudent, VerifiedStudentInfo } from "@/lib/student-lookup";

const registerSchema = z.object({
  fullName: z.string().min(2).max(100),
  email: z.string().email(),
  password: z.string().min(6).max(100),
  phone: z.string().optional(),
  state: z.string().optional(),
  role: z.enum(["STUDENT", "TEACHER", "PARENT"]).default("STUDENT"),
  targetExam: z.nativeEnum(ExamTrack).optional(),
  medium: z.enum(["ENGLISH", "HINDI"]).default("ENGLISH"),
  batchId: z.string().optional(),
  teachingSections: z.record(z.string(), z.array(z.string())).optional(),
  teachingMedium: z.enum(["ENGLISH", "HINDI", "BOTH"]).default("ENGLISH"),
  children: z
    .array(
      z.object({
        studentName: z.string().trim(),
        studentId: z.string().trim(),
        relationship: z.string().trim().max(40).optional(),
      })
    )
    .optional(),
});

function matchesSubjectName(dbName: string, pickedName: string): boolean {
  const a = dbName.toLowerCase();
  const b = pickedName.toLowerCase();
  if (a === b || a.includes(b) || b.includes(a)) return true;
  if (b === "maths" && a.includes("math")) return true;
  if (b === "mathematics" && a.includes("math")) return true;
  return false;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid input" }, { status: 400 });
    }

    const email = parsed.data.email.trim().toLowerCase();
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return NextResponse.json({ error: "An account with this email already exists." }, { status: 409 });
    }

    let formattedSpecialization = "";
    const selectedSubjectNames = new Set<string>();
    if (parsed.data.role === "TEACHER") {
      const sectionsMap = parsed.data.teachingSections || {};
      formattedSpecialization = formatTeachingSpecialization(
        sectionsMap,
        parsed.data.teachingMedium
      );
      if (!formattedSpecialization) {
        return NextResponse.json(
          { error: "Please select at least one class/exam section and one subject." },
          { status: 400 }
        );
      }
      for (const subs of Object.values(sectionsMap)) {
        for (const s of subs || []) selectedSubjectNames.add(s);
      }
    }

    // Verify all supplied children (Student Name + Student ID) BEFORE creating Parent account
    const verifiedChildren: Array<VerifiedStudentInfo & { relationship: string }> = [];
    if (parsed.data.role === "PARENT") {
      const nonEmptyRows = (parsed.data.children || []).filter(
        (c) => c.studentName.length > 0 || c.studentId.length > 0
      );
      if (nonEmptyRows.length === 0) {
        return NextResponse.json(
          { error: "Please enter your child's Name and Student ID / Roll Number to verify." },
          { status: 400 }
        );
      }
      const seenStudentIds = new Set<string>();
      for (let i = 0; i < nonEmptyRows.length; i++) {
        const row = nonEmptyRows[i];
        if (!row.studentName || !row.studentId) {
          return NextResponse.json(
            { error: `Child #${i + 1}: Both Student Name and Student ID / Roll Number are required.` },
            { status: 400 }
          );
        }
        const verified = await findVerifiedStudent(row.studentId, row.studentName);
        if (!verified) {
          return NextResponse.json(
            {
              error: `Child #${i + 1} (${row.studentName} · ${row.studentId}) could not be verified. Check the exact Student Name and Roll Number / ID.`,
            },
            { status: 400 }
          );
        }
        if (!seenStudentIds.has(verified.studentDbId)) {
          seenStudentIds.add(verified.studentDbId);
          verifiedChildren.push({
            ...verified,
            relationship: row.relationship || "Parent",
          });
        }
      }
    }

    const defaultInstitute = await prisma.institute.findFirst({ where: { isActive: true } });
    if (!defaultInstitute) {
      return NextResponse.json({ error: "No active institute configured." }, { status: 500 });
    }

    const passwordHash = await hashPassword(parsed.data.password);
    const user = await prisma.user.create({
      data: {
        instituteId: defaultInstitute.id,
        email,
        passwordHash,
        fullName: parsed.data.fullName.trim(),
        phone: parsed.data.phone,
        state: parsed.data.state || "Rajasthan",
        role: parsed.data.role as UserRole,
      },
    });

    if (parsed.data.role === "STUDENT") {
      const roll = `VC27-${Math.floor(2000 + Math.random() * 7999)}`;
      const medium = parsed.data.medium === "HINDI" ? "HINDI" : "ENGLISH";
      const student = await prisma.student.create({
        data: {
          userId: user.id,
          rollNumber: roll,
          targetExam: parsed.data.targetExam ?? ExamTrack.JEE_MAIN,
          medium,
          state: parsed.data.state || "Rajasthan",
        },
      });
      const batch = parsed.data.batchId
        ? await prisma.batch.findUnique({ where: { id: parsed.data.batchId } })
        : (await prisma.batch.findFirst({ where: { instituteId: defaultInstitute.id, isActive: true, medium } })) ??
          (await prisma.batch.findFirst({ where: { instituteId: defaultInstitute.id, isActive: true } }));
      if (batch) {
        await prisma.batchEnrollment.create({
          data: { batchId: batch.id, studentId: student.id },
        });
      }
    } else if (parsed.data.role === "TEACHER") {
      const teacher = await prisma.teacher.create({
        data: {
          userId: user.id,
          employeeCode: `FAC-${Math.floor(100 + Math.random() * 899)}-${Date.now().toString(36).slice(-3).toUpperCase()}`,
          specialization: formattedSpecialization,
        },
      });
      const [subjects, defaultBatch] = await Promise.all([
        prisma.subject.findMany({ where: { instituteId: defaultInstitute.id } }),
        prisma.batch.findFirst({ where: { instituteId: defaultInstitute.id, isActive: true } }),
      ]);
      if (defaultBatch && subjects.length > 0) {
        const matchedSubjectIds = new Set<string>();
        for (const picked of selectedSubjectNames) {
          const match = subjects.find((s) => matchesSubjectName(s.name, picked));
          if (match) matchedSubjectIds.add(match.id);
        }
        for (const subjectId of matchedSubjectIds) {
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
    } else {
      const parent = await prisma.parent.create({ data: { userId: user.id } });
      for (let i = 0; i < verifiedChildren.length; i++) {
        const child = verifiedChildren[i];
        await prisma.parentStudentRelation.upsert({
          where: {
            parentId_studentId: {
              parentId: parent.id,
              studentId: child.studentDbId,
            },
          },
          update: { relationship: child.relationship },
          create: {
            parentId: parent.id,
            studentId: child.studentDbId,
            relationship: child.relationship,
            isPrimary: i === 0,
          },
        });
      }
    }

    const { token, expiresAt } = await createSession(user.id, user.role);
    await writeAuditLog({
      instituteId: defaultInstitute.id,
      userId: user.id,
      action: "USER_REGISTERED",
      entityType: "User",
      entityId: user.id,
      details: {
        role: user.role,
        ...(formattedSpecialization ? { specialization: formattedSpecialization } : {}),
        ...(verifiedChildren.length > 0
          ? { linkedChildren: verifiedChildren.map((c) => c.rollNumber) }
          : {}),
      },
    });

    const registeredMedium =
      parsed.data.role === "STUDENT"
        ? parsed.data.medium === "HINDI"
          ? "HINDI"
          : "ENGLISH"
        : parsed.data.role === "TEACHER"
        ? parsed.data.teachingMedium
        : "ENGLISH";

    const res = NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        medium: registeredMedium,
      },
      redirectTo: getDashboardPathForRole(user.role),
    });
    attachSessionCookie(res, token, expiresAt, req);
    return res;
  } catch (err: unknown) {
    console.error("Register error:", err);
    const e = err as { code?: string; name?: string };
    if (
      e?.name === "PrismaClientInitializationError" ||
      e?.code === "P1000" ||
      e?.code === "P1001"
    ) {
      return NextResponse.json(
        { error: "Database connection failed. Ensure PostgreSQL is running and DATABASE_URL is configured." },
        { status: 503 }
      );
    }
    if (e?.code === "P2021" || e?.code === "P2022") {
      return NextResponse.json(
        { error: "Database schema is not initialized. Run `npm run db:setup` first." },
        { status: 503 }
      );
    }
    return NextResponse.json({ error: "Registration failed. Please try again." }, { status: 500 });
  }
}
