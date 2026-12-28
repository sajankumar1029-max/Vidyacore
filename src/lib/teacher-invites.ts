import { createHash, randomBytes, randomUUID, timingSafeEqual } from "crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";

export interface TeacherInviteRecord {
  id: string;
  tokenHash: string;
  tokenPreview: string;
  label: string;
  prefillEmail: string | null;
  maxUses: number;
  usedCount: number;
  usedByEmails: string[];
  expiresAt: string;
  createdAt: string;
  createdByUserId: string;
  createdByName: string;
  revoked: boolean;
  revokedAt?: string;
}

export type TeacherInviteStatus = "ACTIVE" | "USED" | "EXPIRED" | "REVOKED";

export interface PublicTeacherInviteView {
  id: string;
  tokenPreview: string;
  label: string;
  prefillEmail: string | null;
  maxUses: number;
  usedCount: number;
  usedByEmails: string[];
  expiresAt: string;
  createdAt: string;
  createdByName: string;
  revoked: boolean;
  revokedAt?: string;
  status: TeacherInviteStatus;
}

type InstituteSettingsObj = Record<string, unknown> & {
  teacherInvites?: TeacherInviteRecord[];
};

export function hashInviteToken(rawToken: string): string {
  return createHash("sha256").update(rawToken.trim()).digest("hex");
}

export function generateInviteToken(): { rawToken: string; tokenHash: string; tokenPreview: string } {
  const rawToken = randomBytes(24).toString("base64url");
  const tokenHash = hashInviteToken(rawToken);
  const tokenPreview = `${rawToken.slice(0, 4)}…${rawToken.slice(-4)}`;
  return { rawToken, tokenHash, tokenPreview };
}

export function extractSettingsObj(settings: Prisma.JsonValue | null | undefined): InstituteSettingsObj {
  if (settings && typeof settings === "object" && !Array.isArray(settings)) {
    return { ...(settings as Record<string, unknown>) };
  }
  return {};
}

export function readInvitesFromSettings(settings: Prisma.JsonValue | null | undefined): TeacherInviteRecord[] {
  const obj = extractSettingsObj(settings);
  if (!Array.isArray(obj.teacherInvites)) return [];
  return obj.teacherInvites.filter(
    (item): item is TeacherInviteRecord =>
      Boolean(item) &&
      typeof item === "object" &&
      typeof item.id === "string" &&
      typeof item.tokenHash === "string"
  );
}

export function getInviteStatus(inv: TeacherInviteRecord, now = new Date()): TeacherInviteStatus {
  if (inv.revoked) return "REVOKED";
  if (inv.maxUses > 0 && inv.usedCount >= inv.maxUses) return "USED";
  if (new Date(inv.expiresAt).getTime() <= now.getTime()) return "EXPIRED";
  return "ACTIVE";
}

export function toPublicInviteView(inv: TeacherInviteRecord): PublicTeacherInviteView {
  return {
    id: inv.id,
    tokenPreview: inv.tokenPreview,
    label: inv.label,
    prefillEmail: inv.prefillEmail ?? null,
    maxUses: inv.maxUses,
    usedCount: inv.usedCount,
    usedByEmails: Array.isArray(inv.usedByEmails) ? inv.usedByEmails : [],
    expiresAt: inv.expiresAt,
    createdAt: inv.createdAt,
    createdByName: inv.createdByName || "Admin",
    revoked: Boolean(inv.revoked),
    revokedAt: inv.revokedAt,
    status: getInviteStatus(inv),
  };
}

export function buildInviteRecord(params: {
  label?: string;
  prefillEmail?: string | null;
  expiresInDays?: number;
  singleUse?: boolean;
  maxUses?: number;
  createdByUserId: string;
  createdByName: string;
}): { rawToken: string; record: TeacherInviteRecord } {
  const { rawToken, tokenHash, tokenPreview } = generateInviteToken();
  const days = Math.min(Math.max(Number(params.expiresInDays) || 7, 1), 90);
  const maxUses =
    params.singleUse === false
      ? Math.min(Math.max(Number(params.maxUses) || 25, 1), 200)
      : 1;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
  const prefill = params.prefillEmail?.trim().toLowerCase() || null;

  const record: TeacherInviteRecord = {
    id: randomUUID(),
    tokenHash,
    tokenPreview,
    label: params.label?.trim().slice(0, 80) || "Faculty Onboarding Link",
    prefillEmail: prefill,
    maxUses,
    usedCount: 0,
    usedByEmails: [],
    expiresAt: expiresAt.toISOString(),
    createdAt: now.toISOString(),
    createdByUserId: params.createdByUserId,
    createdByName: params.createdByName,
    revoked: false,
  };

  return { rawToken, record };
}

function hashesMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "hex");
  const bufB = Buffer.from(b, "hex");
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return timingSafeEqual(bufA, bufB);
}

export async function findInviteByRawToken(rawToken: string): Promise<{
  instituteId: string;
  instituteName: string;
  settings: InstituteSettingsObj;
  invites: TeacherInviteRecord[];
  invite: TeacherInviteRecord;
  index: number;
} | null> {
  const cleaned = rawToken.trim();
  if (cleaned.length < 16 || cleaned.length > 200) return null;
  const candidateHash = hashInviteToken(cleaned);

  const institutes = await prisma.institute.findMany({
    where: { isActive: true },
    select: { id: true, name: true, settings: true },
  });

  for (const inst of institutes) {
    const settings = extractSettingsObj(inst.settings);
    const invites = readInvitesFromSettings(inst.settings);
    const idx = invites.findIndex((inv) => hashesMatch(inv.tokenHash, candidateHash));
    if (idx >= 0) {
      return {
        instituteId: inst.id,
        instituteName: inst.name,
        settings,
        invites,
        invite: invites[idx],
        index: idx,
      };
    }
  }
  return null;
}

export function getRequestOrigin(req: Request): string {
  const proto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const host = req.headers.get("x-forwarded-host")?.split(",")[0]?.trim() || req.headers.get("host");
  if (host) {
    const scheme = proto || (host.includes("localhost") || host.startsWith("127.") ? "http" : "https");
    return `${scheme}://${host}`;
  }
  return (process.env.NEXT_PUBLIC_APP_URL || "https://vidyacore-nine.vercel.app").replace(/\/+$/, "");
}

export function matchesTeacherSubjectName(dbName: string, pickedName: string): boolean {
  const a = dbName.toLowerCase();
  const b = pickedName.toLowerCase();
  if (a === b || a.includes(b) || b.includes(a)) return true;
  if (b === "maths" && a.includes("math")) return true;
  if (b === "mathematics" && a.includes("math")) return true;
  return false;
}

export async function assignMatchingSubjectsToTeacher(
  tx: Prisma.TransactionClient,
  params: {
    instituteId: string;
    teacherId: string;
    sectionsMap: Record<string, string[]>;
  }
): Promise<number> {
  const selectedSubjectNames = new Set<string>();
  for (const subs of Object.values(params.sectionsMap)) {
    if (Array.isArray(subs)) {
      for (const s of subs) {
        if (typeof s === "string" && s.trim()) selectedSubjectNames.add(s.trim());
      }
    }
  }
  if (selectedSubjectNames.size === 0) return 0;

  const [subjects, defaultBatch] = await Promise.all([
    tx.subject.findMany({ where: { instituteId: params.instituteId } }),
    tx.batch.findFirst({ where: { instituteId: params.instituteId, isActive: true } }),
  ]);

  if (!defaultBatch || subjects.length === 0) return 0;

  const matchedSubjectIds = new Set<string>();
  for (const picked of selectedSubjectNames) {
    const match = subjects.find((s) => matchesTeacherSubjectName(s.name, picked));
    if (match) matchedSubjectIds.add(match.id);
  }

  for (const subjectId of matchedSubjectIds) {
    await tx.teacherAssignment.upsert({
      where: {
        teacherId_batchId_subjectId: {
          teacherId: params.teacherId,
          batchId: defaultBatch.id,
          subjectId,
        },
      },
      update: {},
      create: { teacherId: params.teacherId, batchId: defaultBatch.id, subjectId },
    });
  }
  return matchedSubjectIds.size;
}
