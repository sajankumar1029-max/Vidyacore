import { NextRequest, NextResponse } from "next/server";
import { requireApiUser, canAccessStudent } from "@/lib/auth";
import { generateStudentAIRecommendations } from "@/lib/ai-engine";

export async function POST(req: NextRequest) {
  const { user, error } = await requireApiUser();
  if (error) return error;

  let studentId = user.studentId;
  try {
    const body = await req.json();
    if (body.studentId) studentId = body.studentId;
  } catch {
    // default to own studentId
  }
  if (!studentId) return NextResponse.json({ error: "studentId required" }, { status: 400 });

  const ok = await canAccessStudent(user, studentId);
  if (!ok) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const recommendations = await generateStudentAIRecommendations(studentId);
  return NextResponse.json({ recommendations });
}
