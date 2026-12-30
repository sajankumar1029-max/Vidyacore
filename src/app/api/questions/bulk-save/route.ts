import { NextRequest, NextResponse } from "next/server";
import { createHash } from "crypto";
import { Difficulty, ExamTrack, QuestionType } from "@prisma/client";
import { requireApiUser, ADMIN_ROLES } from "@/lib/auth";
import { normalizeMedium } from "@/lib/medium";
import { normalizeMathText } from "@/lib/question-parser";
import { prisma } from "@/lib/prisma";

export const maxDuration = 60;

const VALID_TYPES = new Set<string>([
  "SINGLE_CHOICE",
  "MULTIPLE_CHOICE",
  "INTEGER",
  "NUMERICAL",
  "ASSERTION_REASON",
  "MATCH_FOLLOWING",
  "PARAGRAPH",
]);

const VALID_DIFFS = new Set<string>(["EASY", "MEDIUM", "HARD"]);

const VALID_TRACKS = new Set<string>([
  "JEE_MAIN",
  "JEE_ADVANCED",
  "NEET",
  "CBSE_6",
  "CBSE_7",
  "CBSE_8",
  "CBSE_9",
  "CBSE_10",
  "CBSE_11",
  "CBSE_12",
  "FOUNDATION",
  "OTHER",
]);

function toFiniteOr(val: unknown, fallback: number): number {
  if (val === undefined || val === null || val === "") return fallback;
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

function toNullableFinite(val: unknown): number | null {
  if (val === undefined || val === null || val === "") return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

export async function POST(req: NextRequest) {
  const { user, error } = await requireApiUser([...ADMIN_ROLES, "TEACHER"]);
  if (error) return error;

  try {
    const body = await req.json();
    const rawItems: Array<Record<string, unknown>> = Array.isArray(body?.questions)
      ? body.questions
      : [];

    if (rawItems.length === 0) {
      return NextResponse.json({ error: "No questions provided." }, { status: 400 });
    }
    if (rawItems.length > 50) {
      return NextResponse.json(
        { error: "Please save up to 50 questions per batch." },
        { status: 400 }
      );
    }

    const defaultExamTrack = (
      VALID_TRACKS.has(String(body?.examTrack || ""))
        ? String(body.examTrack)
        : "JEE_MAIN"
    ) as ExamTrack;
    const defaultMedium = normalizeMedium(String(body?.defaultMedium || "ENGLISH"));
    const defaultPos = toFiniteOr(body?.positiveMarks, 4);
    const defaultNeg = toFiniteOr(body?.negativeMarks, 1);

    // Pre-fetch subjects & first chapter once to avoid N+1 Supabase round-trips
    const subjects = await prisma.subject.findMany({
      where: { instituteId: user.instituteId },
      include: { chapters: { orderBy: { orderIndex: "asc" }, take: 1, select: { id: true } } },
    });
    const fallbackSubject = subjects.find((s) => s.chapters.length > 0) || subjects[0];
    const subjectById = new Map(subjects.map((s) => [s.id, s]));

    if (!fallbackSubject) {
      return NextResponse.json(
        { error: "No subjects found in your institute. Create a subject & chapter first." },
        { status: 400 }
      );
    }

    // Prepare normalized items & content hashes first
    const prepared = rawItems.map((item, idx) => {
      const promptRaw = normalizeMathText(String(item.prompt || ""));
      const imageUrl = item.imageUrl ? String(item.imageUrl) : undefined;
      const prompt =
        promptRaw.length >= 1
          ? promptRaw
          : imageUrl
          ? "Question — Refer to attached image"
          : `Question ${idx + 1}`;
      const medium = normalizeMedium(String(item.medium || defaultMedium));
      const hashSeed = imageUrl
        ? `${prompt.toLowerCase()}:${imageUrl}`
        : `${prompt.toLowerCase()}:${medium}`;
      const contentHash = createHash("sha256").update(hashSeed).digest("hex").slice(0, 24);
      const qType = (
        VALID_TYPES.has(String(item.type || "")) ? String(item.type) : "SINGLE_CHOICE"
      ) as QuestionType;
      const difficulty = (
        VALID_DIFFS.has(String(item.difficulty || "")) ? String(item.difficulty) : "MEDIUM"
      ) as Difficulty;
      const examTrack = (
        VALID_TRACKS.has(String(item.examTrack || ""))
          ? String(item.examTrack)
          : defaultExamTrack
      ) as ExamTrack;

      const requestedSubj = item.subjectId ? subjectById.get(String(item.subjectId)) : undefined;
      const subj = requestedSubj || fallbackSubject;
      const chapterId =
        (item.chapterId ? String(item.chapterId) : "") || subj.chapters[0]?.id || fallbackSubject.chapters[0]?.id;

      const isNumeric = qType === "INTEGER" || qType === "NUMERICAL";
      const rawOpts = Array.isArray(item.options) ? item.options : [];
      const options = isNumeric
        ? []
        : rawOpts.map((o: { label?: string; text?: string; isCorrect?: boolean }, oi: number) => ({
            label: String(o?.label || ["A", "B", "C", "D"][oi] || oi + 1),
            text: normalizeMathText(String(o?.text || "")) || `Option ${["A", "B", "C", "D"][oi] || oi + 1}`,
            isCorrect: Boolean(o?.isCorrect),
            orderIndex: oi,
          }));

      const classLabel =
        item.classLabel !== undefined
          ? String(item.classLabel || "").trim() || undefined
          : body.classLabel
          ? String(body.classLabel).trim() || undefined
          : undefined;
      const topicId =
        item.topicId !== undefined
          ? String(item.topicId || "").trim() || undefined
          : body.topicId
          ? String(body.topicId).trim() || undefined
          : undefined;
      const subtopic =
        item.subtopic !== undefined
          ? String(item.subtopic || "").trim()
          : body.subtopic
          ? String(body.subtopic).trim()
          : "";

      return {
        idx,
        prompt,
        imageUrl,
        medium,
        contentHash,
        qType,
        difficulty,
        examTrack,
        subjectId: subj.id,
        chapterId,
        classLabel,
        topicId,
        subtopic,
        positiveMarks: toFiniteOr(item.positiveMarks, defaultPos),
        negativeMarks: toFiniteOr(item.negativeMarks, defaultNeg),
        numericalAnswer: isNumeric ? toNullableFinite(item.numericalAnswer) : null,
        options,
        solutionText: item.solutionText ? normalizeMathText(String(item.solutionText)) : "",
      };
    });

    // Answer key is optional for now — validate whole-number rule only when an answer IS entered
    for (const p of prepared) {
      if (
        p.qType === "INTEGER" &&
        p.numericalAnswer !== null &&
        Number.isFinite(p.numericalAnswer) &&
        !Number.isInteger(p.numericalAnswer)
      ) {
        return NextResponse.json(
          { error: `Q${p.idx + 1}: Integer-type questions require a whole number.` },
          { status: 400 }
        );
      }
    }

    // ONE batch lookup for all existing duplicates
    const hashes = Array.from(new Set(prepared.map((p) => p.contentHash)));
    const existingRows = await prisma.question.findMany({
      where: { contentHash: { in: hashes } },
      select: { id: true, contentHash: true },
    });
    const existingByHash = new Map<string, string>();
    for (const r of existingRows) {
      if (r.contentHash) existingByHash.set(r.contentHash, r.id);
    }

    const ids: string[] = [];
    let saved = 0;
    let reused = 0;
    const errors: string[] = [];

    for (const p of prepared) {
      if (!p.chapterId) {
        errors.push(`Q${p.idx + 1}: No chapter available for selected subject.`);
        continue;
      }
      const existingId = existingByHash.get(p.contentHash);
      if (existingId) {
        ids.push(existingId);
        reused++;
        continue;
      }
      try {
        const tags = [p.examTrack, p.medium, "BULK_UPLOAD"];
        if (p.classLabel) tags.push(p.classLabel);
        if (p.subtopic) tags.push(p.subtopic);
        const created = await prisma.question.create({
          data: {
            subjectId: p.subjectId,
            chapterId: p.chapterId,
            topicId: p.topicId,
            classLabel: p.classLabel,
            createdById: user.teacherId ?? undefined,
            examTrack: p.examTrack,
            medium: p.medium,
            type: p.qType,
            difficulty: p.difficulty,
            prompt: p.prompt,
            imageUrl: p.imageUrl,
            numericalAnswer: p.numericalAnswer,
            positiveMarks: p.positiveMarks,
            negativeMarks: p.negativeMarks,
            approvalStatus: "APPROVED",
            visibility: "INSTITUTE",
            contentHash: p.contentHash,
            tags,
            options: p.options.length > 0 ? { create: p.options } : undefined,
            solution: p.solutionText ? { create: { solutionText: p.solutionText } } : undefined,
          },
          select: { id: true },
        });
        existingByHash.set(p.contentHash, created.id);
        ids.push(created.id);
        saved++;
      } catch (err) {
        console.error(`bulk-save item Q${p.idx + 1} failed:`, err);
        const msg = err instanceof Error ? err.message : "Database error";
        errors.push(`Q${p.idx + 1}: ${msg}`);
      }
    }

    if (ids.length === 0 && errors.length > 0) {
      return NextResponse.json(
        { ok: false, saved: 0, reused: 0, failed: errors.length, ids: [], errors, error: errors[0] },
        { status: 500 }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        saved,
        reused,
        failed: errors.length,
        ids,
        errors,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("bulk-save error:", err);
    const msg = err instanceof Error ? err.message : "Failed to save questions batch.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
