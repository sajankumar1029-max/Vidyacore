import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { findVerifiedStudent } from "@/lib/student-lookup";

const verifySchema = z.object({
  studentId: z.string().min(3, "Enter a valid Student ID / Roll Number."),
  studentName: z.string().min(2, "Enter the student's full name."),
});

// Simple lightweight in-memory throttle per IP to discourage ID guessing
const attemptsByIp = new Map<string, { count: number; resetAt: number }>();

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const entry = attemptsByIp.get(ip);
  if (!entry || now > entry.resetAt) {
    attemptsByIp.set(ip, { count: 1, resetAt: now + 60_000 });
    return false;
  }
  entry.count++;
  return entry.count > 20;
}

export async function POST(req: NextRequest) {
  try {
    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      "local";
    if (isRateLimited(ip)) {
      return NextResponse.json(
        { verified: false, error: "Too many verification attempts. Please wait a minute and try again." },
        { status: 429 }
      );
    }

    const body = await req.json();
    const parsed = verifySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { verified: false, error: parsed.error.issues[0]?.message || "Enter both student name and Student ID." },
        { status: 400 }
      );
    }

    const student = await findVerifiedStudent(
      parsed.data.studentId,
      parsed.data.studentName
    );
    if (!student) {
      return NextResponse.json(
        {
          verified: false,
          error: "No active student matched both that exact Name and Student ID / Roll Number.",
        },
        { status: 404 }
      );
    }

    // Return only minimal confirmation fields — never leak email, phone, marks, or internal DB IDs
    return NextResponse.json({
      verified: true,
      student: {
        rollNumber: student.rollNumber,
        fullName: student.fullName,
        batchName: student.batchName,
        targetExam: student.targetExam,
        medium: student.medium,
      },
    });
  } catch (err) {
    console.error("Verify student error:", err);
    return NextResponse.json(
      { verified: false, error: "Unable to verify student right now. Please try again." },
      { status: 500 }
    );
  }
}
