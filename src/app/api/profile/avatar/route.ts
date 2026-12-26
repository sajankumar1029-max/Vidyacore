import { NextRequest, NextResponse } from "next/server";
import path from "path";
import { requireApiUser } from "@/lib/auth";
import { saveUploadedFile } from "@/lib/storage";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";

const IMAGE_EXTS = new Set([".png", ".jpg", ".jpeg", ".webp"]);
const MAX_AVATAR_BYTES = 5 * 1024 * 1024; // 5 MB

export async function POST(req: NextRequest) {
  const { user, error } = await requireApiUser();
  if (error) return error;

  try {
    const formData = await req.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Please select an image file." }, { status: 400 });
    }

    const ext = path.extname(file.name).toLowerCase();
    if (!IMAGE_EXTS.has(ext) && !file.type.startsWith("image/")) {
      return NextResponse.json(
        { error: "Only JPG, PNG, or WEBP profile photos are allowed." },
        { status: 400 }
      );
    }

    if (file.size > MAX_AVATAR_BYTES) {
      return NextResponse.json(
        { error: "Profile photo must be smaller than 5 MB." },
        { status: 400 }
      );
    }

    const saved = await saveUploadedFile(file, "avatars");

    await prisma.user.update({
      where: { id: user.id },
      data: { avatarUrl: saved.fileUrl },
    });

    await writeAuditLog({
      instituteId: user.instituteId,
      userId: user.id,
      action: "PROFILE_AVATAR_UPDATED",
      entityType: "User",
      entityId: user.id,
      details: { role: user.role, sizeKb: saved.sizeKb },
    });

    return NextResponse.json({ avatarUrl: saved.fileUrl }, { status: 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to upload profile photo";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
