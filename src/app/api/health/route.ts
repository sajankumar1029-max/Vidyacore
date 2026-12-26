import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

function maskHost(host: string): string {
  const parts = host.split(".");
  if (parts.length <= 2) return host;
  const first = parts[0];
  const maskedFirst =
    first.length > 8 ? `${first.slice(0, 4)}***${first.slice(-3)}` : first;
  return [maskedFirst, ...parts.slice(1)].join(".");
}

function classifyDatabaseUrl(raw: string | undefined): {
  configured: boolean;
  hostType: string;
  hostMasked: string | null;
  port: string | null;
  schemaParam: string | null;
  hint?: string;
} {
  if (!raw || !raw.trim()) {
    return {
      configured: false,
      hostType: "missing",
      hostMasked: null,
      port: null,
      schemaParam: null,
      hint: "DATABASE_URL is not set in environment variables.",
    };
  }
  try {
    const u = new URL(raw);
    const host = u.hostname.toLowerCase();
    const port = u.port || "5432";
    const schemaParam = u.searchParams.get("schema");
    const hostMasked = maskHost(host);

    if (host === "localhost" || host === "127.0.0.1") {
      return {
        configured: true,
        hostType: "localhost",
        hostMasked,
        port,
        schemaParam,
        hint: "DATABASE_URL points to localhost, which is unreachable from Vercel. Use your Supabase Pooler URL (*.pooler.supabase.com).",
      };
    }
    if (host.endsWith(".supabase.co") && host.startsWith("db.")) {
      return {
        configured: true,
        hostType: "supabase-direct-ipv6",
        hostMasked,
        port,
        schemaParam,
        hint: "Supabase direct db.<ref>.supabase.co is IPv6-only on free plans and often fails on Vercel. Switch DATABASE_URL to the Pooler host (*.pooler.supabase.com).",
      };
    }
    if (host.includes("pooler.supabase.com")) {
      const hasPgbouncer = u.searchParams.get("pgbouncer") === "true";
      return {
        configured: true,
        hostType:
          port === "6543"
            ? "supabase-transaction-pooler"
            : "supabase-session-pooler",
        hostMasked,
        port,
        schemaParam,
        hint:
          port === "6543" && !hasPgbouncer
            ? "Add ?pgbouncer=true to your port-6543 Supabase pooler DATABASE_URL for Prisma compatibility."
            : undefined,
      };
    }
    if (host.includes("neon.tech")) {
      return {
        configured: true,
        hostType: "neon-postgres",
        hostMasked,
        port,
        schemaParam,
        hint: "Vercel is connected to a Neon Postgres database, NOT your Supabase project (fqxbubasjwtuubltvuzs). Either replace DATABASE_URL with Supabase's Pooler URL or run supabase/schema.sql + supabase/seed.sql on this Neon database.",
      };
    }
    return {
      configured: true,
      hostType: "external-postgres",
      hostMasked,
      port,
      schemaParam,
    };
  } catch {
    return {
      configured: true,
      hostType: "invalid-url",
      hostMasked: null,
      port: null,
      schemaParam: null,
      hint: "DATABASE_URL could not be parsed as a valid URL. URL-encode special characters in the password.",
    };
  }
}

export async function GET() {
  const dbInfo = classifyDatabaseUrl(process.env.DATABASE_URL);
  const hasDirectUrl = Boolean(process.env.DIRECT_URL?.trim());
  const hasJwtSecret = Boolean(process.env.JWT_SECRET?.trim());
  const supabaseUrl =
    process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseStorageReady = Boolean(
    supabaseUrl && process.env.SUPABASE_SERVICE_ROLE_KEY
  );

  let dbReachable = false;
  let userTableExists = false;
  let userCount = 0;
  let publicUserCount: number | null = null;
  let currentDatabase: string | null = null;
  let currentSchema: string | null = null;
  let tablesInPublic = 0;
  let prismaErrorCode: string | null = null;
  let errorKind: string | null = null;
  let diagnosticHint: string | undefined = dbInfo.hint;

  if (dbInfo.configured && dbInfo.hostType !== "invalid-url") {
    try {
      const meta = await prisma.$queryRaw<
        Array<{ db: string; sch: string; tbls: number }>
      >`
        SELECT
          current_database() AS db,
          current_schema() AS sch,
          (SELECT count(*)::int FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE') AS tbls
      `;
      dbReachable = true;
      currentDatabase = meta[0]?.db ?? null;
      currentSchema = meta[0]?.sch ?? null;
      tablesInPublic = meta[0]?.tbls ?? 0;

      // Also check public."User" explicitly in case ?schema= points elsewhere
      try {
        const pub = await prisma.$queryRaw<Array<{ cnt: number }>>`
          SELECT count(*)::int AS cnt FROM public."User"
        `;
        publicUserCount = pub[0]?.cnt ?? 0;
      } catch {
        publicUserCount = null;
      }

      userCount = await prisma.user.count();
      userTableExists = true;
    } catch (err: unknown) {
      const e = err as { code?: string; name?: string; message?: string };
      prismaErrorCode = e?.code || e?.name || "UNKNOWN";
      const msg = (e?.message || "").toLowerCase();
      if (msg.includes("maxclientsinsessionmode") || msg.includes("max clients") || msg.includes("too many connections")) {
        errorKind = "MAX_CLIENTS_SESSION_MODE";
        diagnosticHint =
          "Supabase Session Pooler (port 5432) ran out of connection slots! Change :5432 to :6543 and add ?pgbouncer=true&connection_limit=1 in Vercel DATABASE_URL.";
      } else if (msg.includes("prepared statement")) {
        errorKind = "PREPARED_STATEMENT_CONFLICT";
        diagnosticHint = "Add ?pgbouncer=true to your Supabase DATABASE_URL.";
      } else if (msg.includes("timed out") || msg.includes("timeout")) {
        errorKind = "CONNECTION_TIMEOUT";
        diagnosticHint = "Database connection timed out. Switch to port 6543 Transaction Pooler and match Vercel Function Region to Supabase region.";
      } else if (msg.includes("password") || msg.includes("authentication failed") || e?.code === "P1000") {
        errorKind = "AUTH_FAILED";
        diagnosticHint =
          "Authentication failed against PostgreSQL. Double-check the password in DATABASE_URL (URL-encode special characters like @, #, %).";
      } else if (msg.includes("can't reach") || e?.code === "P1001" || e?.code === "P1002") {
        errorKind = "HOST_UNREACHABLE";
        diagnosticHint =
          diagnosticHint ||
          "Could not reach PostgreSQL host. On Vercel with Supabase, use the IPv4-compatible Pooler URL (*.pooler.supabase.com), not db.<ref>.supabase.co.";
      } else if (msg.includes("environment variable not found")) {
        errorKind = "MISSING_ENV_VAR";
        diagnosticHint = "A required Prisma environment variable (DATABASE_URL or DIRECT_URL) is missing on Vercel.";
      } else if (e?.code === "P2021") {
        errorKind = "TABLE_MISSING";
        dbReachable = true;
        userTableExists = false;
        if (publicUserCount !== null && publicUserCount > 0) {
          diagnosticHint = `Found ${publicUserCount} users in public."User", but Prisma queried schema "${currentSchema}" (DATABASE_URL ?schema=${dbInfo.schemaParam ?? "none"}). Change ?schema=public or remove the schema parameter.`;
        } else if (tablesInPublic === 0) {
          diagnosticHint =
            "Vercel is connected to an EMPTY PostgreSQL database (0 tables in public). This is a DIFFERENT database than the Supabase project where you saw 16 users. Replace DATABASE_URL in Vercel with the right database URL (or run schema.sql + seed.sql on this database).";
        } else {
          diagnosticHint = `Connected to PostgreSQL (${tablesInPublic} tables in public), but "User" table is missing. Run supabase/schema.sql in the matching database.`;
        }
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
        databaseHostMasked: dbInfo.hostMasked,
        databasePort: dbInfo.port,
        databaseSchemaParam: dbInfo.schemaParam,
        directUrl: hasDirectUrl,
        jwtSecret: hasJwtSecret,
        supabaseUrl: Boolean(supabaseUrl),
        supabaseServiceRoleKey: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
        supabaseStorageReady,
      },
      database: {
        reachable: dbReachable,
        currentDatabase,
        currentSchema,
        tablesInPublic,
        publicUserCount,
        schemaInitialized: userTableExists,
        userCount,
        prismaErrorCode,
        errorKind,
      },
      hint: ok
        ? "Database and schema are healthy and seeded!"
        : diagnosticHint ||
          (userTableExists && userCount === 0
            ? "Tables exist, but no users are seeded yet. Run supabase/seed.sql in your SQL Editor."
            : "Check Vercel Runtime Logs and verify DATABASE_URL."),
    },
    { status: ok ? 200 : 503 }
  );
}
