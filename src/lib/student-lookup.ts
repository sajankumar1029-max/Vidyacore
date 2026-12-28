import { prisma } from "./prisma";

export interface VerifiedStudentInfo {
  studentDbId: string;
  rollNumber: string;
  fullName: string;
  targetExam: string;
  batchName: string;
  medium: string;
}

function normalizeName(input: string): string {
  return input.trim().replace(/\s+/g, " ").toLowerCase();
}

function normalizeStudentId(input: string): string {
  return input.trim().replace(/\s+/g, "");
}

/**
 * Verifies a student ONLY when BOTH Student ID (rollNumber or id) AND full name match.
 * Used during parent registration and when adding additional children inside the parent portal.
 */
export async function findVerifiedStudent(
  studentIdInput: string,
  studentNameInput: string
): Promise<VerifiedStudentInfo | null> {
  const cleanId = normalizeStudentId(studentIdInput);
  const cleanName = normalizeName(studentNameInput);
  if (!cleanId || cleanId.length < 3 || !cleanName || cleanName.length < 2) {
    return null;
  }

  const student = await prisma.student.findFirst({
    where: {
      OR: [
        { rollNumber: { equals: cleanId, mode: "insensitive" } },
        { id: cleanId },
      ],
    },
    include: {
      user: { select: { fullName: true, isActive: true } },
      enrollments: {
        where: { isActive: true },
        include: { batch: { select: { name: true, medium: true } } },
        take: 1,
      },
    },
  });

  if (!student || !student.user.isActive) return null;

  const actualName = normalizeName(student.user.fullName);
  if (actualName !== cleanName) {
    return null;
  }

  return {
    studentDbId: student.id,
    rollNumber: student.rollNumber,
    fullName: student.user.fullName,
    targetExam: student.targetExam,
    batchName: student.enrollments[0]?.batch.name ?? "Unassigned",
    medium: student.medium || student.enrollments[0]?.batch.medium || "ENGLISH",
  };
}
