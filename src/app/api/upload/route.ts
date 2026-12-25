import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth";
import { saveUploadedFile } from "@/lib/storage";
import { prisma } from "@/lib/prisma";

export async function POST(req: NextRequest) {
  const { user, error } = await requireApiUser();
  if (error) return error;

  try {
    const formData = await req.formData();
    const file = formData.get("file");
    const folder = String(formData.get("folder") || "general");

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "No file uploaded" }, { status: 400 });
    }

    const saved = await saveUploadedFile(file, folder);

    await prisma.institute.update({
      where: { id: user.instituteId },
      data: { storageUsedMb: { increment: Math.max(0.01, saved.sizeKb / 1024) } },
    });

    return NextResponse.json(saved, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Upload failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
