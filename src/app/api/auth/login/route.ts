import { NextRequest, NextResponse, after } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { attachSessionCookie, createSession, verifyPassword } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { getDashboardPathForRole } from "@/lib/utils";

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(4),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Please enter a valid email and password." }, { status: 400 });
    }

    const email = parsed.data.email.trim().toLowerCase();
    const user = await prisma.user.findUnique({
      where: { email },
      include: {
        institute: { select: { name: true } },
        studentProfile: { select: { id: true, rollNumber: true } },
        teacherProfile: { select: { id: true, employeeCode: true } },
        parentProfile: { select: { id: true } },
      },
    });

    if (!user || !(await verifyPassword(parsed.data.password, user.passwordHash))) {
      return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
    }

    if (!user.isActive) {
      return NextResponse.json(
        { error: "This account is deactivated. Contact your institute administrator." },
        { status: 403 }
      );
    }

    const { token, expiresAt } = await createSession(user.id, user.role, {
      userAgent: req.headers.get("user-agent") ?? undefined,
      ipAddress: req.headers.get("x-forwarded-for") ?? undefined,
    });

    after(async () => {
      try {
        await prisma.user.update({
          where: { id: user.id },
          data: { lastLoginAt: new Date() },
        });
        await writeAuditLog({
          instituteId: user.instituteId,
          userId: user.id,
          action: "USER_LOGIN",
          entityType: "User",
          entityId: user.id,
        });
      } catch (e) {
        console.error("Post-login background update failed:", e);
      }
    });

    const res = NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        instituteName: user.institute.name,
        studentId: user.studentProfile?.id ?? null,
        teacherId: user.teacherProfile?.id ?? null,
        parentId: user.parentProfile?.id ?? null,
      },
      redirectTo: getDashboardPathForRole(user.role),
    });

    attachSessionCookie(res, token, expiresAt, req);
    return res;
  } catch (err: unknown) {
    console.error("Login error:", err);
    const e = err as { code?: string; name?: string };
    if (
      e?.name === "PrismaClientInitializationError" ||
      e?.code === "P1000" ||
      e?.code === "P1001" ||
      e?.code === "P1002"
    ) {
      return NextResponse.json(
        {
          error:
            "Database connection failed. On Vercel + Supabase, use the Transaction Pooler DATABASE_URL (port 6543 with ?pgbouncer=true) and check /api/health for exact diagnostics.",
        },
        { status: 503 }
      );
    }
    if (e?.code === "P2021" || e?.code === "P2022") {
      return NextResponse.json(
        {
          error:
            "Database tables are not initialized yet. Run supabase/schema.sql in Supabase SQL Editor (or npx prisma db push && npx tsx prisma/seed.ts).",
        },
        { status: 503 }
      );
    }
    return NextResponse.json({ error: "Unable to sign in right now. Please try again." }, { status: 500 });
  }
}
