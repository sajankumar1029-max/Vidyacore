import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { ADMIN_ROLES, requireApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import {
  buildInviteRecord,
  extractSettingsObj,
  getRequestOrigin,
  readInvitesFromSettings,
  toPublicInviteView,
} from "@/lib/teacher-invites";
import { Prisma } from "@prisma/client";

const createInviteSchema = z.object({
  label: z.string().trim().max(80).optional(),
  email: z.string().trim().email().optional().or(z.literal("")),
  expiresInDays: z.number().int().min(1).max(90).optional().default(7),
  singleUse: z.boolean().optional().default(true),
  maxUses: z.number().int().min(1).max(200).optional(),
});

export async function GET() {
  const { user, error } = await requireApiUser(ADMIN_ROLES);
  if (error) return error;

  const institute = await prisma.institute.findUnique({
    where: { id: user.instituteId },
    select: { id: true, name: true, settings: true },
  });
  if (!institute) {
    return NextResponse.json({ error: "Institute not found" }, { status: 404 });
  }

  const invites = readInvitesFromSettings(institute.settings)
    .map(toPublicInviteView)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  return NextResponse.json({ invites, instituteName: institute.name });
}

export async function POST(req: NextRequest) {
  const { user, error } = await requireApiUser(ADMIN_ROLES);
  if (error) return error;

  try {
    const body = await req.json().catch(() => ({}));
    const parsed = createInviteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid invite parameters" },
        { status: 400 }
      );
    }

    const institute = await prisma.institute.findUnique({
      where: { id: user.instituteId },
      select: { id: true, name: true, settings: true },
    });
    if (!institute) {
      return NextResponse.json({ error: "Institute not found" }, { status: 404 });
    }

    const { rawToken, record } = buildInviteRecord({
      label: parsed.data.label,
      prefillEmail: parsed.data.email || null,
      expiresInDays: parsed.data.expiresInDays,
      singleUse: parsed.data.singleUse,
      maxUses: parsed.data.maxUses,
      createdByUserId: user.id,
      createdByName: user.fullName,
    });

    const settingsObj = extractSettingsObj(institute.settings);
    const existingInvites = readInvitesFromSettings(institute.settings);
    // Keep most recent 100 invite records so settings JSON stays compact
    const updatedInvites = [record, ...existingInvites].slice(0, 100);

    await prisma.institute.update({
      where: { id: institute.id },
      data: {
        settings: {
          ...settingsObj,
          teacherInvites: updatedInvites,
        } as unknown as Prisma.InputJsonValue,
      },
    });

    await writeAuditLog({
      instituteId: institute.id,
      userId: user.id,
      action: "TEACHER_INVITE_CREATED",
      entityType: "Institute",
      entityId: institute.id,
      details: {
        inviteId: record.id,
        label: record.label,
        prefillEmail: record.prefillEmail,
        maxUses: record.maxUses,
        expiresAt: record.expiresAt,
      },
    });

    const origin = getRequestOrigin(req);
    const inviteUrl = `${origin}/teacher-invite/${rawToken}`;

    return NextResponse.json(
      {
        invite: toPublicInviteView(record),
        inviteUrl,
        instituteName: institute.name,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("Teacher invite create error:", err);
    return NextResponse.json({ error: "Failed to generate invite link." }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const { user, error } = await requireApiUser(ADMIN_ROLES);
  if (error) return error;

  const id = req.nextUrl.searchParams.get("id")?.trim();
  if (!id) {
    return NextResponse.json({ error: "Invite id is required." }, { status: 400 });
  }

  const institute = await prisma.institute.findUnique({
    where: { id: user.instituteId },
    select: { id: true, settings: true },
  });
  if (!institute) {
    return NextResponse.json({ error: "Institute not found" }, { status: 404 });
  }

  const settingsObj = extractSettingsObj(institute.settings);
  const existingInvites = readInvitesFromSettings(institute.settings);
  const idx = existingInvites.findIndex((i) => i.id === id);
  if (idx < 0) {
    return NextResponse.json({ error: "Invite link not found." }, { status: 404 });
  }

  const updated = existingInvites.map((inv) =>
    inv.id === id
      ? { ...inv, revoked: true, revokedAt: new Date().toISOString() }
      : inv
  );

  await prisma.institute.update({
    where: { id: institute.id },
    data: {
      settings: {
        ...settingsObj,
        teacherInvites: updated,
      } as unknown as Prisma.InputJsonValue,
    },
  });

  await writeAuditLog({
    instituteId: institute.id,
    userId: user.id,
    action: "TEACHER_INVITE_REVOKED",
    entityType: "Institute",
    entityId: institute.id,
    details: { inviteId: id },
  });

  return NextResponse.json({ ok: true });
}
