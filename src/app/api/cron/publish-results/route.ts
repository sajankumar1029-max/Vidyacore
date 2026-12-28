import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser, ADMIN_ROLES } from "@/lib/auth";
import { publishDueTestResults } from "@/lib/result-publisher";

export const maxDuration = 60;

async function handlePublish(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const authHeader = req.headers.get("authorization") || "";
  const isCronAuthorized = Boolean(secret && authHeader === `Bearer ${secret}`);

  if (!isCronAuthorized) {
    const user = await getCurrentUser();
    if (!user || !ADMIN_ROLES.includes(user.role)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  const summary = await publishDueTestResults();
  return NextResponse.json({ ok: true, ...summary, checkedAt: new Date().toISOString() });
}

export async function GET(req: NextRequest) {
  return handlePublish(req);
}

export async function POST(req: NextRequest) {
  return handlePublish(req);
}
