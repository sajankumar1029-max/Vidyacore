import { NextRequest, NextResponse } from "next/server";
import { Difficulty, ExamTrack, QuestionType } from "@prisma/client";
import { requireApiUser } from "@/lib/auth";
import { generateTeacherQuestionDrafts } from "@/lib/ai-engine";

export async function POST(req: NextRequest) {
  const { error } = await requireApiUser(["TEACHER", "SUPER_ADMIN", "INSTITUTE_ADMIN", "ACADEMIC_COORDINATOR"]);
  if (error) return error;

  const body = await req.json();
  const result = await generateTeacherQuestionDrafts({
    subjectName: String(body.subjectName || "Physics"),
    chapterName: String(body.chapterName || "Rotational Motion"),
    examTrack: (body.examTrack || "JEE_MAIN") as ExamTrack,
    difficulty: (body.difficulty || "MEDIUM") as Difficulty,
    questionType: (body.questionType || "SINGLE_CHOICE") as QuestionType,
    count: Number(body.count) || 3,
  });

  return NextResponse.json(result);
}
