import { NextRequest, NextResponse } from "next/server";
import { MaterialType } from "@prisma/client";
import { requireApiUser } from "@/lib/auth";
import { mediumFilterForUser, normalizeMedium } from "@/lib/medium";
import { prisma } from "@/lib/prisma";
import { sendNotification } from "@/lib/audit";

export async function GET(req: NextRequest) {
  const { user, error } = await requireApiUser();
  if (error) return error;

  const mf = mediumFilterForUser(user, req.nextUrl.searchParams.get("medium"));
  const medWhere = mf ? { medium: mf } : {};

  const liveClasses = await prisma.liveClass.findMany({
    where: medWhere,
    include: {
      batch: { select: { id: true, name: true, medium: true } },
      subject: { select: { id: true, name: true, color: true } },
      chapter: { select: { id: true, name: true } },
      teacher: { include: { user: { select: { fullName: true, avatarUrl: true } } } },
      _count: { select: { messages: true } },
    },
    orderBy: { scheduledAt: "asc" },
  });
  const recordedClasses = await prisma.recordedClass.findMany({
    where: medWhere,
    include: {
      subject: { select: { id: true, name: true, color: true } },
      chapter: { select: { id: true, name: true } },
      teacher: { include: { user: { select: { fullName: true } } } },
    },
    orderBy: { recordedAt: "desc" },
  });
  const materials = await prisma.studyMaterial.findMany({
    where: medWhere,
    include: {
      subject: { select: { id: true, name: true, color: true } },
      chapter: { select: { id: true, name: true } },
      batch: { select: { id: true, name: true, medium: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ liveClasses, recordedClasses, materials });
}

export async function POST(req: NextRequest) {
  const { user, error } = await requireApiUser(["TEACHER", "SUPER_ADMIN", "INSTITUTE_ADMIN", "ACADEMIC_COORDINATOR"]);
  if (error) return error;

  const body = await req.json();
  const medium = normalizeMedium(body.medium);
  let teacherId = user.teacherId;
  if (!teacherId) {
    const t = await prisma.teacher.findFirst();
    teacherId = t?.id ?? null;
  }
  if (!teacherId) return NextResponse.json({ error: "No teacher found" }, { status: 400 });

  if (body.kind === "MATERIAL") {
    const mat = await prisma.studyMaterial.create({
      data: {
        title: body.title,
        description: body.description,
        materialType: (body.materialType || "PDF_NOTES") as MaterialType,
        medium,
        subjectId: body.subjectId,
        chapterId: body.chapterId || undefined,
        batchId: body.batchId || undefined,
        uploadedById: teacherId,
        fileUrl: body.fileUrl || "/images/sample-physics-sheet.jpg",
        fileSizeKb: Number(body.fileSizeKb) || 250,
        classLabel: body.classLabel || "Class 12",
      },
      include: { subject: true, chapter: true },
    });
    return NextResponse.json({ material: mat }, { status: 201 });
  }

  if (body.kind === "RECORDED") {
    const rec = await prisma.recordedClass.create({
      data: {
        title: body.title,
        description: body.description,
        medium,
        subjectId: body.subjectId,
        chapterId: body.chapterId || undefined,
        batchId: body.batchId || undefined,
        teacherId,
        videoUrl: body.videoUrl || "https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4",
        durationMin: Number(body.durationMin) || 45,
      },
    });
    return NextResponse.json({ recorded: rec }, { status: 201 });
  }

  // Schedule Live Class
  const roomCode = `vc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const live = await prisma.liveClass.create({
    data: {
      title: body.title,
      description: body.description,
      medium,
      batchId: body.batchId,
      subjectId: body.subjectId,
      chapterId: body.chapterId || undefined,
      teacherId,
      roomCode,
      meetingUrl: `https://${process.env.NEXT_PUBLIC_JITSI_DOMAIN || "meet.jit.si"}/${roomCode}`,
      scheduledAt: body.scheduledAt ? new Date(body.scheduledAt) : new Date(),
      durationMin: Number(body.durationMin) || 60,
      status: body.startNow ? "LIVE" : "SCHEDULED",
    },
    include: { batch: true, subject: true, teacher: { include: { user: { select: { fullName: true } } } } },
  });

  const enrolls = await prisma.batchEnrollment.findMany({
    where: { batchId: body.batchId, isActive: true },
    include: { student: { select: { userId: true } } },
  });
  await Promise.all(
    enrolls.map((e) =>
      sendNotification({
        userId: e.student.userId,
        type: "LIVE_CLASS",
        title: `Live Class Scheduled: ${live.title}`,
        message: `${live.subject.name} · ${new Date(live.scheduledAt).toLocaleString("en-IN")}`,
        linkUrl: "/classroom",
      })
    )
  );

  return NextResponse.json({ liveClass: live }, { status: 201 });
}
