import { NotificationType, Prisma } from "@prisma/client";
import { prisma } from "./prisma";

export async function writeAuditLog(params: {
  instituteId?: string | null;
  userId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  details?: Record<string, unknown>;
  ipAddress?: string | null;
}) {
  try {
    await prisma.auditLog.create({
      data: {
        instituteId: params.instituteId ?? undefined,
        userId: params.userId ?? undefined,
        action: params.action,
        entityType: params.entityType,
        entityId: params.entityId ?? undefined,
        details: params.details as Prisma.InputJsonValue | undefined,
        ipAddress: params.ipAddress ?? undefined,
      },
    });
  } catch (err) {
    console.error("Audit log failed:", err);
  }
}

export async function sendNotification(params: {
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  linkUrl?: string;
  channel?: string;
}) {
  try {
    await prisma.notification.create({
      data: {
        userId: params.userId,
        type: params.type,
        title: params.title,
        message: params.message,
        linkUrl: params.linkUrl,
        channel: params.channel ?? "IN_APP",
      },
    });
  } catch (err) {
    console.error("Notification send failed:", err);
  }
}

export async function notifyStudentAndParents(params: {
  studentId: string;
  type: NotificationType;
  title: string;
  message: string;
  studentLink?: string;
  parentLink?: string;
}) {
  const student = await prisma.student.findUnique({
    where: { id: params.studentId },
    include: {
      parentRelations: {
        include: {
          parent: { select: { userId: true } },
        },
      },
    },
  });
  if (!student) return;

  await sendNotification({
    userId: student.userId,
    type: params.type,
    title: params.title,
    message: params.message,
    linkUrl: params.studentLink,
  });

  for (const rel of student.parentRelations) {
    await sendNotification({
      userId: rel.parent.userId,
      type: params.type,
      title: params.title,
      message: params.message,
      linkUrl: params.parentLink ?? "/parent",
    });
  }
}
