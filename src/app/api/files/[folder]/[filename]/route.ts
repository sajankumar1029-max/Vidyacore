import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth";
import { readStoredFile } from "@/lib/storage";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ folder: string; filename: string }> }
) {
  const { error } = await requireApiUser();
  if (error) return error;

  const { folder, filename } = await context.params;
  const file = await readStoredFile(folder, filename);
  if (!file) {
    return NextResponse.json({ error: "File not found" }, { status: 404 });
  }

  return new NextResponse(new Uint8Array(file.buffer), {
    status: 200,
    headers: {
      "Content-Type": file.mimeType,
      "Cache-Control": "private, max-age=3600",
    },
  });
}
