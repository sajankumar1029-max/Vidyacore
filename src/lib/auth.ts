import bcrypt from "bcryptjs";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { UserRole } from "@prisma/client";
import { prisma } from "./prisma";

export const SESSION_COOKIE = "vc_session";
const SESSION_TTL_HOURS = 72;

function getJwtSecret(): Uint8Array {
  const secret =
    process.env.JWT_SECRET ||
    "vidyacore_fallback_secret_please_set_env_in_production";
  return new TextEncoder().encode(secret);
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(
  password: string,
  hash: string
): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  instituteId: string;
  instituteName: string;
  phone: string | null;
  state: string | null;
  avatarUrl: string | null;
  medium: string;
  emailVerified: boolean;
  phoneVerified: boolean;
  studentId: string | null;
  teacherId: string | null;
  parentId: string | null;
  sessionTokenId: string;
}

export async function createSession(
  userId: string,
  role: UserRole,
  reqMeta?: { userAgent?: string; ipAddress?: string }
): Promise<{ token: string; expiresAt: Date }> {
  const tokenId = randomUUID();
  const expiresAt = new Date(Date.now() + SESSION_TTL_HOURS * 60 * 60 * 1000);

  await prisma.session.create({
    data: {
      userId,
      tokenId,
      userAgent: reqMeta?.userAgent?.slice(0, 250),
      ipAddress: reqMeta?.ipAddress,
      expiresAt,
    },
  });

  const token = await new SignJWT({ sub: userId, role, tid: tokenId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(expiresAt)
    .sign(getJwtSecret());

  return { token, expiresAt };
}

function shouldUseSecureCookie(req?: Request & { nextUrl?: { protocol: string } }): boolean {
  if (process.env.ALLOW_INSECURE_COOKIE === "true" || process.env.COOKIE_SECURE === "false") {
    return false;
  }
  if (process.env.COOKIE_SECURE === "true") {
    return true;
  }
  if (req) {
    const forwardedProto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
    if (forwardedProto) {
      return forwardedProto === "https";
    }
    if (req.nextUrl?.protocol) {
      return req.nextUrl.protocol === "https:";
    }
    try {
      return new URL(req.url).protocol === "https:";
    } catch {
      return false;
    }
  }
  return process.env.NODE_ENV === "production";
}

export function attachSessionCookie(
  res: NextResponse,
  token: string,
  expiresAt: Date,
  req?: Request & { nextUrl?: { protocol: string } }
) {
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: shouldUseSecureCookie(req),
    path: "/",
    expires: expiresAt,
  });
}

export function clearSessionCookie(
  res: NextResponse,
  req?: Request & { nextUrl?: { protocol: string } }
) {
  res.cookies.set(SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: shouldUseSecureCookie(req),
    path: "/",
    maxAge: 0,
  });
}

export async function getCurrentUser(): Promise<AuthUser | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE)?.value;
    if (!token) return null;

    const { payload } = await jwtVerify(token, getJwtSecret());
    const userId = payload.sub;
    const tokenId = payload.tid;
    if (!userId || typeof tokenId !== "string") return null;

    const session = await prisma.session.findUnique({
      where: { tokenId },
      include: {
        user: {
          include: {
            institute: { select: { name: true } },
            studentProfile: { select: { id: true, medium: true } },
            teacherProfile: { select: { id: true } },
            parentProfile: { select: { id: true } },
          },
        },
      },
    });

    if (!session || session.expiresAt < new Date() || !session.user.isActive) {
      return null;
    }

    const u = session.user;
    let emailVerified = false;
    if (u.phoneVerified) {
      const ev = await prisma.auditLog.findFirst({
        where: { userId: u.id, action: "EMAIL_PHONE_VERIFIED" },
        select: { id: true },
      });
      emailVerified = Boolean(ev);
    }

    return {
      id: u.id,
      email: u.email,
      fullName: u.fullName,
      role: u.role,
      instituteId: u.instituteId,
      instituteName: u.institute.name,
      phone: u.phone,
      state: u.state,
      avatarUrl: u.avatarUrl,
      medium: u.studentProfile?.medium || "ENGLISH",
      emailVerified,
      phoneVerified: u.phoneVerified,
      studentId: u.studentProfile?.id ?? null,
      teacherId: u.teacherProfile?.id ?? null,
      parentId: u.parentProfile?.id ?? null,
      sessionTokenId: tokenId,
    };
  } catch {
    return null;
  }
}

export const ADMIN_ROLES: UserRole[] = [
  "SUPER_ADMIN",
  "INSTITUTE_ADMIN",
  "ACADEMIC_COORDINATOR",
];

// Super Admin + Operations Admin (working under Super Admin) monitor across ALL schools/institutes
export const PLATFORM_ADMIN_ROLES: UserRole[] = [
  "SUPER_ADMIN",
  "ACADEMIC_COORDINATOR",
];

export function isAdminRole(role: UserRole): boolean {
  return ADMIN_ROLES.includes(role);
}

export function isPlatformAdmin(role: UserRole | string): boolean {
  return role === "SUPER_ADMIN" || role === "ACADEMIC_COORDINATOR";
}

export async function requireApiUser(allowedRoles?: UserRole[]): Promise<
  | { user: AuthUser; error: null }
  | { user: null; error: NextResponse }
> {
  const user = await getCurrentUser();
  if (!user) {
    return {
      user: null,
      error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }
  if (allowedRoles && allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
    return {
      user: null,
      error: NextResponse.json({ error: "Forbidden for your role" }, { status: 403 }),
    };
  }
  return { user, error: null };
}

/**
 * Strict student data isolation check:
 * - Admin/Coordinator: allowed for institute students
 * - Teacher: allowed for students in assigned batches (or same institute)
 * - Student: allowed ONLY for own studentId
 * - Parent: allowed ONLY for explicitly linked children
 */
export async function canAccessStudent(
  user: AuthUser,
  studentId: string
): Promise<boolean> {
  if (isAdminRole(user.role)) {
    const s = await prisma.student.findUnique({
      where: { id: studentId },
      include: { user: { select: { instituteId: true } } },
    });
    return !!s && (isPlatformAdmin(user.role) || s.user.instituteId === user.instituteId);
  }
  if (user.role === "STUDENT") {
    return user.studentId === studentId;
  }
  if (user.role === "PARENT" && user.parentId) {
    const link = await prisma.parentStudentRelation.findUnique({
      where: {
        parentId_studentId: { parentId: user.parentId, studentId },
      },
    });
    return !!link;
  }
  if (user.role === "TEACHER" && user.teacherId) {
    const enrollment = await prisma.batchEnrollment.findFirst({
      where: {
        studentId,
        isActive: true,
        batch: {
          teacherAssignments: {
            some: { teacherId: user.teacherId },
          },
        },
      },
    });
    return !!enrollment;
  }
  return false;
}
