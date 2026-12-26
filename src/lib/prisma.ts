import { PrismaClient } from "@prisma/client";

function buildDatabaseUrl(): string | undefined {
  const raw = process.env.DATABASE_URL;
  if (!raw) return undefined;
  try {
    const u = new URL(raw);
    const isSupabasePooler = u.hostname.toLowerCase().includes("pooler.supabase.com");
    if (isSupabasePooler) {
      // Keep pool tiny per serverless instance to avoid Supabase MaxClientsInSessionMode errors
      if (!u.searchParams.has("connection_limit")) {
        u.searchParams.set("connection_limit", "1");
      }
      if (!u.searchParams.has("pool_timeout")) {
        u.searchParams.set("pool_timeout", "20");
      }
      if (u.port === "6543" && !u.searchParams.has("pgbouncer")) {
        u.searchParams.set("pgbouncer", "true");
      }
    }
    return u.toString();
  } catch {
    return raw;
  }
}

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

const pooledUrl = buildDatabaseUrl();

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    ...(pooledUrl ? { datasources: { db: { url: pooledUrl } } } : {}),
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });

// Reuse client across warm serverless invocations (Vercel + Supabase pooler)
globalForPrisma.prisma = prisma;
