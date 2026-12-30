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

  const safeDownloadName = filename.replace(/[^\w.-]/g, "_");
  const isPdf = file.mimeType.includes("pdf") || filename.toLowerCase().endsWith(".pdf");

  const headers: Record<string, string> = {
    "Content-Type": file.mimeType,
    "Cache-Control": "private, max-age=3600",
    "X-Content-Type-Options": "nosniff",
  };
  if (isPdf) {
    headers["Content-Disposition"] = `inline; filename="${safeDownloadName}"`;
  }

  return new NextResponse(new Uint8Array(file.buffer), {
    status: 200,
    headers,
  });
}
