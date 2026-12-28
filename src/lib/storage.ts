import { promises as fs } from "fs";
import path from "path";
import { randomUUID } from "crypto";

const STORAGE_ROOT = path.resolve(
  /*turbopackIgnore: true*/ process.cwd(),
  process.env.LOCAL_STORAGE_DIR || "./storage/uploads"
);

const ALLOWED_EXTENSIONS = new Set([
  ".pdf",
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".gif",
  ".bmp",
  ".csv",
  ".xlsx",
  ".xls",
  ".txt",
  ".md",
  ".json",
  ".rtf",
  ".odt",
  ".doc",
  ".docx",
  ".ppt",
  ".pptx",
]);

const MIME_MAP: Record<string, string> = {
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".bmp": "image/bmp",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".rtf": "application/rtf",
  ".odt": "application/vnd.oasis.opendocument.text",
  ".csv": "text/csv; charset=utf-8",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".xls": "application/vnd.ms-excel",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".ppt": "application/vnd.ms-powerpoint",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};

const MAX_FILE_BYTES = 15 * 1024 * 1024; // 15 MB

function getSupabaseStorageConfig() {
  const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/, "");
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  const bucket = process.env.SUPABASE_STORAGE_BUCKET || "vidyacore-assets";
  const enabled =
    process.env.STORAGE_DRIVER === "supabase" ||
    (process.env.STORAGE_DRIVER !== "local" && Boolean(url && serviceKey));
  return { enabled, url, serviceKey, bucket };
}

export async function saveUploadedFile(
  file: File,
  folder = "general"
): Promise<{ fileUrl: string; storedName: string; sizeKb: number }> {
  const ext = path.extname(file.name).toLowerCase() || ".bin";
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new Error(`Unsupported file type: ${ext}`);
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new Error("File exceeds 15 MB limit");
  }

  const safeFolder = folder.replace(/[^a-zA-Z0-9_-]/g, "") || "general";
  const storedName = `${randomUUID()}${ext}`;
  const buffer = Buffer.from(await file.arrayBuffer());
  const mimeType = file.type || MIME_MAP[ext] || "application/octet-stream";

  const sb = getSupabaseStorageConfig();
  if (sb.enabled) {
    if (!sb.url || !sb.serviceKey) {
      throw new Error("Supabase Storage is enabled, but SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is missing.");
    }
    const objectPath = `${safeFolder}/${storedName}`;
    const res = await fetch(`${sb.url}/storage/v1/object/${sb.bucket}/${objectPath}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${sb.serviceKey}`,
        apikey: sb.serviceKey,
        "Content-Type": mimeType,
        "x-upsert": "false",
      },
      body: new Uint8Array(buffer),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new Error(`Supabase Storage upload failed (${res.status}): ${detail || res.statusText}`);
    }
    return {
      fileUrl: `/api/files/${safeFolder}/${storedName}`,
      storedName,
      sizeKb: Math.max(1, Math.round(buffer.length / 1024)),
    };
  }

  const dir = path.join(/*turbopackIgnore: true*/ STORAGE_ROOT, safeFolder);
  await fs.mkdir(dir, { recursive: true });
  const fullPath = path.join(/*turbopackIgnore: true*/ dir, storedName);
  await fs.writeFile(fullPath, buffer);

  return {
    fileUrl: `/api/files/${safeFolder}/${storedName}`,
    storedName,
    sizeKb: Math.max(1, Math.round(buffer.length / 1024)),
  };
}

export async function readStoredFile(
  folder: string,
  filename: string
): Promise<{ buffer: Buffer; mimeType: string } | null> {
  const safeFolder = path.basename(folder);
  const safeFile = path.basename(filename);
  const ext = path.extname(safeFile).toLowerCase();
  const fallbackMime = MIME_MAP[ext] ?? "application/octet-stream";

  const sb = getSupabaseStorageConfig();
  if (sb.enabled && sb.url && sb.serviceKey) {
    try {
      const res = await fetch(`${sb.url}/storage/v1/object/authenticated/${sb.bucket}/${safeFolder}/${safeFile}`, {
        headers: {
          Authorization: `Bearer ${sb.serviceKey}`,
          apikey: sb.serviceKey,
        },
      });
      if (!res.ok) return null;
      const arr = await res.arrayBuffer();
      return {
        buffer: Buffer.from(arr),
        mimeType: res.headers.get("content-type") || fallbackMime,
      };
    } catch {
      return null;
    }
  }

  const fullPath = path.join(/*turbopackIgnore: true*/ STORAGE_ROOT, safeFolder, safeFile);
  if (!fullPath.startsWith(STORAGE_ROOT)) return null;

  try {
    const buffer = await fs.readFile(fullPath);
    return { buffer, mimeType: fallbackMime };
  } catch {
    return null;
  }
}
