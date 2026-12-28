import { createHash, randomBytes, randomUUID, timingSafeEqual } from "crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";

export interface SchoolStudentInviteRecord {
  id: string;
  tokenHash: string;
  tokenPreview: string;
  label: string;
  classLevelId: string | null;
  className: string | null;
  maxUses: number;
  usedCount: number;
  expiresAt: string;
  createdAt: string;
  createdByUserId: string;
  createdByName: string;
  revoked: boolean;
  revokedAt?: string;
}

export interface PendingStudentApprovalRecord {
  id: string;
  userId: string;
  studentId: string;
  fullName: string;
  email: string;
  phone: string;
  rollNumber: string;
  classLevelId: string | null;
  className: string;
  medium: string;
  targetExam: string;
  inviteId: string;
  inviteLabel: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  requestedAt: string;
  reviewedAt?: string;
  reviewedByName?: string;
}

export type SchoolInviteStatus = "ACTIVE" | "USED" | "EXPIRED" | "REVOKED";

export interface PublicSchoolInviteView {
  id: string;
  tokenPreview: string;
  label: string;
  classLevelId: string | null;
  className: string | null;
  maxUses: number;
  usedCount: number;
  expiresAt: string;
  createdAt: string;
  createdByName: string;
  revoked: boolean;
  status: SchoolInviteStatus;
}

export function hashSchoolInviteToken(rawToken: string): string {
  return createHash("sha256").update(rawToken.trim()).digest("hex");
}

function hashesMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "hex");
  const bufB = Buffer.from(b, "hex");
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return timingSafeEqual(bufA, bufB);
}

export function extractInstituteSettings(settings: Prisma.JsonValue | null | undefined): Record<string, unknown> {
  if (settings && typeof settings === "object" && !Array.isArray(settings)) {
    return { ...(settings as Record<string, unknown>) };
  }
  return {};
}

export function readStudentInvites(settings: Prisma.JsonValue | null | undefined): SchoolStudentInviteRecord[] {
  const obj = extractInstituteSettings(settings);
  if (!Array.isArray(obj.studentInvites)) return [];
  return obj.studentInvites.filter(
    (item): item is SchoolStudentInviteRecord =>
      Boolean(item) &&
      typeof item === "object" &&
      typeof item.id === "string" &&
      typeof item.tokenHash === "string"
  );
}

export function readPendingApprovals(settings: Prisma.JsonValue | null | undefined): PendingStudentApprovalRecord[] {
  const obj = extractInstituteSettings(settings);
  if (!Array.isArray(obj.pendingStudentApprovals)) return [];
  return obj.pendingStudentApprovals.filter(
    (item): item is PendingStudentApprovalRecord =>
      Boolean(item) &&
      typeof item === "object" &&
      typeof item.userId === "string" &&
      typeof item.studentId === "string"
  );
}

export function getSchoolInviteStatus(inv: SchoolStudentInviteRecord, now = new Date()): SchoolInviteStatus {
  if (inv.revoked) return "REVOKED";
  if (inv.maxUses > 0 && inv.usedCount >= inv.maxUses) return "USED";
  if (new Date(inv.expiresAt).getTime() <= now.getTime()) return "EXPIRED";
  return "ACTIVE";
}

export function toPublicSchoolInviteView(inv: SchoolStudentInviteRecord): PublicSchoolInviteView {
  return {
    id: inv.id,
    tokenPreview: inv.tokenPreview,
    label: inv.label,
    classLevelId: inv.classLevelId,
    className: inv.className,
    maxUses: inv.maxUses,
    usedCount: inv.usedCount,
    expiresAt: inv.expiresAt,
    createdAt: inv.createdAt,
    createdByName: inv.createdByName || "School Admin",
    revoked: Boolean(inv.revoked),
    status: getSchoolInviteStatus(inv),
  };
}

export function buildSchoolStudentInvite(params: {
  label?: string;
  classLevelId?: string | null;
  className?: string | null;
  expiresInDays?: number;
  maxUses?: number;
  createdByUserId: string;
  createdByName: string;
}): { rawToken: string; record: SchoolStudentInviteRecord } {
  const rawToken = randomBytes(24).toString("base64url");
  const tokenHash = hashSchoolInviteToken(rawToken);
  const tokenPreview = `${rawToken.slice(0, 4)}…${rawToken.slice(-4)}`;
  const days = Math.min(Math.max(Number(params.expiresInDays) || 14, 1), 180);
  const maxUses = Math.min(Math.max(Number(params.maxUses) || 100, 1), 1000);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);

  return {
    rawToken,
    record: {
      id: randomUUID(),
      tokenHash,
      tokenPreview,
      label: params.label?.trim().slice(0, 80) || "Student Admission Link",
      classLevelId: params.classLevelId || null,
      className: params.className || null,
      maxUses,
      usedCount: 0,
      expiresAt: expiresAt.toISOString(),
      createdAt: now.toISOString(),
      createdByUserId: params.createdByUserId,
      createdByName: params.createdByName,
      revoked: false,
    },
  };
}

export async function findSchoolInviteByToken(rawToken: string): Promise<{
  institute: {
    id: string;
    name: string;
    code: string;
    city: string | null;
    state: string | null;
    settings: Prisma.JsonValue | null;
    classes: Array<{ id: string; name: string; level: number }>;
  };
  invite: SchoolStudentInviteRecord;
} | null> {
  const cleaned = rawToken.trim();
  if (cleaned.length < 16 || cleaned.length > 200) return null;
  const candidateHash = hashSchoolInviteToken(cleaned);

  const institutes = await prisma.institute.findMany({
    where: { isActive: true },
    select: {
      id: true,
      name: true,
      code: true,
      city: true,
      state: true,
      settings: true,
      classes: { orderBy: { level: "asc" }, select: { id: true, name: true, level: true } },
    },
  });

  for (const inst of institutes) {
    const invites = readStudentInvites(inst.settings);
    const match = invites.find((i) => hashesMatch(i.tokenHash, candidateHash));
    if (match) {
      return { institute: inst, invite: match };
    }
  }
  return null;
}

export function getInviteRequestOrigin(req: Request): string {
  const proto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const host = req.headers.get("x-forwarded-host")?.split(",")[0]?.trim() || req.headers.get("host");
  if (host) {
    const scheme = proto || (host.includes("localhost") || host.startsWith("127.") ? "http" : "https");
    return `${scheme}://${host}`;
  }
  return (process.env.NEXT_PUBLIC_APP_URL || "https://vidyacore-nine.vercel.app").replace(/\/+$/, "");
}

export function slugifySchoolName(name: string): string {
  const slug = String(name || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 42)
    .replace(/-+$/g, "");
  return slug || "school";
}

export function buildPartnerJoinSlug(schoolName: string): string {
  const s = slugifySchoolName(schoolName);
  if (s.includes("vidyacore")) return s;
  return `vidyacore-x-${s}`;
}
