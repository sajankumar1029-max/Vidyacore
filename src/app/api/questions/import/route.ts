import { NextRequest, NextResponse } from "next/server";
import { createHash } from "crypto";
import * as XLSX from "xlsx";
import { Difficulty, ExamTrack, QuestionType } from "@prisma/client";
import { requireApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function POST(req: NextRequest) {
  const { user, error } = await requireApiUser(["TEACHER", "SUPER_ADMIN", "INSTITUTE_ADMIN", "ACADEMIC_COORDINATOR"]);
  if (error) return error;

  try {
    const formData = await req.formData();
    const file = formData.get("file");
    const subjectId = String(formData.get("subjectId") || "");
    const chapterId = String(formData.get("chapterId") || "");

    if (!(file instanceof File) || !subjectId || !chapterId) {
      return NextResponse.json({ error: "File, subject, and chapter are required." }, { status: 400 });
    }

    const buf = Buffer.from(await file.arrayBuffer());
    const wb = XLSX.read(buf, { type: "buffer" });
    const sheet = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json<Record<string, string | number>>(sheet);

    let imported = 0;
    let skipped = 0;

    for (const row of rows) {
      const prompt = String(row.prompt || row.question || row.Question || "").trim();
      if (prompt.length < 5) {
        skipped++;
        continue;
      }

      const contentHash = createHash("sha256").update(prompt.toLowerCase()).digest("hex").slice(0, 24);
      const exists = await prisma.question.findFirst({ where: { contentHash } });
      if (exists) {
        skipped++;
        continue;
      }

      const rawType = String(row.type || "SINGLE_CHOICE").toUpperCase();
      const type: QuestionType = (["SINGLE_CHOICE", "MULTIPLE_CHOICE", "INTEGER", "NUMERICAL", "ASSERTION_REASON"].includes(rawType)
        ? rawType
        : "SINGLE_CHOICE") as QuestionType;
      const rawDiff = String(row.difficulty || "MEDIUM").toUpperCase();
      const difficulty: Difficulty = (["EASY", "MEDIUM", "HARD"].includes(rawDiff) ? rawDiff : "MEDIUM") as Difficulty;
      const rawTrack = String(row.examTrack || "JEE_MAIN").toUpperCase();
      const examTrack: ExamTrack = (["JEE_MAIN", "JEE_ADVANCED", "NEET", "CBSE"].includes(rawTrack) ? rawTrack : "JEE_MAIN") as ExamTrack;

      const rawCorrect = String(row.correct ?? row.answer ?? "").trim().toUpperCase();
      const correct = rawCorrect
        ? rawCorrect.split(",").map((s) => s.trim()).filter(Boolean)
        : [];
      const isNum = type === "INTEGER" || type === "NUMERICAL";
      const rawNum = row.answer ?? row.numericalAnswer;
      const parsedNum =
        rawNum !== undefined && rawNum !== null && String(rawNum).trim() !== ""
          ? Number(rawNum)
          : null;
      const options = isNum
        ? undefined
        : ["A", "B", "C", "D"]
            .filter((lbl) => row[`option${lbl}`] || row[lbl])
            .map((lbl, idx) => ({
              label: lbl,
              text: String(row[`option${lbl}`] || row[lbl]),
              isCorrect: correct.includes(lbl),
              orderIndex: idx,
            }));

      await prisma.question.create({
        data: {
          subjectId,
          chapterId,
          createdById: user.teacherId ?? undefined,
          examTrack,
          type,
          difficulty,
          prompt,
          numericalAnswer: isNum && parsedNum !== null && Number.isFinite(parsedNum) ? parsedNum : null,
          contentHash,
          approvalStatus: "APPROVED",
          tags: [examTrack, difficulty, "IMPORTED"],
          options: options && options.length > 0 ? { create: options } : undefined,
          solution: row.solution
            ? { create: { solutionText: String(row.solution), keyConcept: String(row.concept || "") } }
            : undefined,
        },
      });
      imported++;
    }

    return NextResponse.json({ imported, skipped, totalRows: rows.length });
  } catch (err) {
    console.error("Bulk import error:", err);
    return NextResponse.json({ error: "Failed to parse Excel/CSV file." }, { status: 400 });
  }
}
