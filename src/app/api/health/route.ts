import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

function classifyDatabaseUrl(raw: string | undefined): {
  configured: boolean;
  hostType: string;
  hint?: string;
} {
  if (!raw || !raw.trim()) {
    return {
      configured: false,
      hostType: "missing",
      hint: "DATABASE_URL is not set in environment variables.",
    };
  }
  try {
    const u = new URL(raw);
    const host = u.hostname.toLowerCase();
    if (host === "localhost" || host === "127.0.0.1") {
      return {
        configured: true,
        hostType: "localhost",
        hint: "DATABASE_URL points to localhost, which is unreachable from Vercel. Use Supabase's Transaction Pooler URL (port 6543 with ?pgbouncer=true).",
      };
    }
    if (host.endsWith(".supabase.co") && host.startsWith("db.")) {
      return {
        configured: true,
        hostType: "supabase-direct-ipv6",
        hint: "Supabase direct db.<ref>.supabase.co is IPv6-only on free plans and often fails on Vercel. Switch DATABASE_URL to the Session/Transaction Pooler host (*.pooler.supabase.com).",
      };
    }
    if (host.includes("pooler.supabase.com")) {
      const hasPgbouncer = u.searchParams.get("pgbouncer") === "true";
      return {
        configured: true,
        hostType: u.port === "6543" ? "supabase-transaction-pooler" : "supabase-session-pooler",
        hint:
          u.port === "6543" && !hasPgbouncer
            ? "Add ?pgbouncer=true to your port-6543 Supabase pooler DATABASE_URL for Prisma compatibility."
            : undefined,
      };
    }
    return { configured: true, hostType: "external-postgres" };
  } catch {
    return {
      configured: true,
      hostType: "invalid-url",
      hint: "DATABASE_URL could not be parsed as a valid URL. URL-encode special characters in the password.",
    };
  }
}

export async function GET() {
  const dbInfo = classifyDatabaseUrl(process.env.DATABASE_URL);
  const hasDirectUrl = Boolean(process.env.DIRECT_URL?.trim());
  const hasJwtSecret = Boolean(process.env.JWT_SECRET?.trim());
  const supabaseUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseStorageReady = Boolean(supabaseUrl && process.env.SUPABASE_SERVICE_ROLE_KEY);

  let dbReachable = false;
  let userTableExists = false;
  let userCount = 0;
  let prismaErrorCode: string | null = null;
  let diagnosticHint: string | undefined = dbInfo.hint;

  if (dbInfo.configured && dbInfo.hostType !== "invalid-url") {
    try {
      await prisma.$queryRaw`SELECT 1`;
      dbReachable = true;
      userCount = await prisma.user.count();
      userTableExists = true;
    } catch (err: unknown) {
      const e = err as { code?: string; name?: string };
      prismaErrorCode = e?.code || e?.name || "UNKNOWN";
      if (e?.code === "P2021") {
        dbReachable = true;
        userTableExists = false;
        diagnosticHint =
          "Connected to PostgreSQL, but tables do not exist yet. Run `supabase/schema.sql` in Supabase SQL Editor or run `npx prisma db push && npx tsx prisma/seed.ts`.";
      } else if (e?.code === "P1000") {
        diagnosticHint = "Authentication failed against PostgreSQL. Double-check the password in DATABASE_URL (URL-encode special characters like @, #, %).";
      } else if (e?.code === "P1001" || e?.code === "P1002") {
        diagnosticHint =
          diagnosticHint ||
          "Could not reach PostgreSQL host. On Vercel with Supabase, use the IPv4-compatible Pooler URL (*.pooler.supabase.com), not db.<ref>.supabase.co.";
      }
    }
  }

  const ok = dbReachable && userTableExists && userCount > 0;
  return NextResponse.json(
    {
      ok,
      env: {
        databaseUrl: dbInfo.configured,
        databaseHostType: dbInfo.hostType,
        directUrl: hasDirectUrl,
        jwtSecret: hasJwtSecret,
        supabaseUrl: Boolean(supabaseUrl),
        supabaseServiceRoleKey: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
        supabaseStorageReady,
      },
      database: {
        reachable: dbReachable,
        schemaInitialized: userTableExists,
        userCount,
        prismaErrorCode,
      },
      hint:
        ok
          ? "Database and schema are healthy and seeded!"
          : diagnosticHint ||
            (userTableExists && userCount === 0
              ? "Tables exist, but no users are seeded yet. Run `npx tsx prisma/seed.ts` against your Supabase database."
              : "Check Vercel Runtime Logs and verify DATABASE_URL."),
    },
    { status: ok ? 200 : 503 }
  );
}
