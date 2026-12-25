import { NextRequest, NextResponse } from "next/server";
import { clearSessionCookie, getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (user) {
    await prisma.session.deleteMany({ where: { tokenId: user.sessionTokenId } });
    await writeAuditLog({
      instituteId: user.instituteId,
      userId: user.id,
      action: "USER_LOGOUT",
      entityType: "User",
      entityId: user.id,
    });
  }
  const res = NextResponse.json({ ok: true });
  clearSessionCookie(res, req);
  return res;
}
