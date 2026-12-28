import { prisma } from "./prisma";
import { writeAuditLog } from "./audit";
import { evaluateTestAttempt, recalculateTestRankings } from "./grading";

export interface TestScheduleLike {
  resultsPublished: boolean;
  scheduledEndAt?: Date | string | null;
  publishResultsAt?: Date | string | null;
}

export function getResultReleaseAt(test: TestScheduleLike): Date | null {
  const raw = test.publishResultsAt ?? test.scheduledEndAt ?? null;
  if (!raw) return null;
  const d = raw instanceof Date ? raw : new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Results remain strictly hidden while the exam end time (`scheduledEndAt` / `publishResultsAt`)
 * has not passed yet. Once `now >= releaseAt`, the result is considered released.
 */
export function isTestResultReleased(test: TestScheduleLike, now = new Date()): boolean {
  const releaseAt = getResultReleaseAt(test);
  if (releaseAt) {
    return now.getTime() >= releaseAt.getTime();
  }
  return Boolean(test.resultsPublished);
}

export function formatResultDateTime(date: Date | string | null | undefined): string {
  if (!date) return "after the exam ends";
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return "after the exam ends";
  try {
    return (
      new Intl.DateTimeFormat("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
        timeZone: "Asia/Kolkata",
      }).format(d) + " IST"
    );
  } catch {
    return d.toISOString();
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function maskEmail(email: string): string {
  const [name, domain] = email.split("@");
  if (!domain) return "email";
  return `${name.slice(0, 2)}•••@${domain}`;
}

function maskPhone(phone: string): string {
  if (phone.length < 4) return "phone";
  return `${phone.slice(0, 4)}•••••${phone.slice(-2)}`;
}

async function sendEmailMessage(params: {
  to: string;
  subject: string;
  text: string;
  html: string;
}): Promise<boolean> {
  // 1. Resend API (recommended on Vercel)
  if (process.env.RESEND_API_KEY) {
    try {
      const from = process.env.EMAIL_FROM || "VidyaCore Results <results@vidyacore.in>";
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from,
          to: [params.to],
          subject: params.subject,
          text: params.text,
          html: params.html,
        }),
      });
      if (res.ok) return true;
      console.error("Resend email error:", res.status, await res.text().catch(() => ""));
    } catch (err) {
      console.error("Resend email exception:", err);
    }
  }

  // 2. Generic Email Webhook adapter
  if (process.env.EMAIL_WEBHOOK_URL) {
    try {
      const res = await fetch(process.env.EMAIL_WEBHOOK_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(process.env.EMAIL_API_KEY
            ? { Authorization: `Bearer ${process.env.EMAIL_API_KEY}` }
            : {}),
        },
        body: JSON.stringify({
          to: params.to,
          subject: params.subject,
          text: params.text,
          html: params.html,
        }),
      });
      if (res.ok) return true;
      console.error("Email webhook error:", res.status);
    } catch (err) {
      console.error("Email webhook exception:", err);
    }
  }

  return false;
}

async function sendSmsMessage(params: { to: string; message: string }): Promise<boolean> {
  // 1. Generic SMS Webhook adapter (MSG91 / Fast2SMS / custom — matches send-otp)
  if (process.env.SMS_WEBHOOK_URL) {
    try {
      const res = await fetch(process.env.SMS_WEBHOOK_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(process.env.SMS_API_KEY
            ? { Authorization: `Bearer ${process.env.SMS_API_KEY}` }
            : {}),
        },
        body: JSON.stringify({
          to: params.to,
          message: params.message,
        }),
      });
      if (res.ok) return true;
      console.error("SMS webhook error:", res.status);
    } catch (err) {
      console.error("SMS webhook exception:", err);
    }
  }

  // 2. Twilio REST API (if configured)
  if (
    process.env.TWILIO_ACCOUNT_SID &&
    process.env.TWILIO_AUTH_TOKEN &&
    process.env.TWILIO_FROM_NUMBER
  ) {
    try {
      const auth = Buffer.from(
        `${process.env.TWILIO_ACCOUNT_SID}:${process.env.TWILIO_AUTH_TOKEN}`
      ).toString("base64");
      const form = new URLSearchParams({
        To: params.to,
        From: process.env.TWILIO_FROM_NUMBER,
        Body: params.message,
      });
      const res = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${process.env.TWILIO_ACCOUNT_SID}/Messages.json`,
        {
          method: "POST",
          headers: {
            Authorization: `Basic ${auth}`,
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: form.toString(),
        }
      );
      if (res.ok) return true;
      console.error("Twilio SMS error:", res.status);
    } catch (err) {
      console.error("Twilio SMS exception:", err);
    }
  }

  return false;
}

export type ParentDispatchChannel = "EMAIL" | "SMS" | "IN_APP_QUEUED" | "SKIPPED";

/**
 * Sends STRICTLY ONE result notification (Email OR SMS — never both) to a single parent
 * for a specific student's test result. Deduplicated via a deterministic Notification linkUrl.
 */
async function sendParentResultOnce(params: {
  instituteId: string;
  parentUserId: string;
  parentName: string;
  parentEmail: string | null;
  parentPhone: string | null;
  studentName: string;
  testId: string;
  testTitle: string;
  resultId: string;
  totalMarks: number;
  maxMarks: number;
  percentage: number;
  accuracy: number;
  airRank: number | null;
  batchRank: number | null;
}): Promise<ParentDispatchChannel> {
  const dedupLink = `/parent?resultId=${params.resultId}`;

  const existing = await prisma.notification.findFirst({
    where: {
      userId: params.parentUserId,
      type: "TEST_RESULT",
      linkUrl: dedupLink,
    },
    select: { id: true },
  });
  if (existing) {
    return "SKIPPED";
  }

  const summaryLine = `${params.studentName} scored ${params.totalMarks}/${params.maxMarks} (${params.percentage}%) in "${params.testTitle}". Accuracy: ${params.accuracy}% | AIR: #${params.airRank ?? "—"} | Batch Rank: #${params.batchRank ?? "—"}.`;
  const emailSubject = `Result Published: ${params.testTitle} — ${params.studentName}`;
  const htmlBody = `
    <div style="font-family:system-ui,-apple-system,sans-serif;max-width:560px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px;">
      <h2 style="margin:0 0 8px;color:#1e3a8a;">VidyaCore Exam Result</h2>
      <p style="margin:0 0 16px;color:#334155;">Dear ${escapeHtml(params.parentName)},</p>
      <p style="margin:0 0 16px;color:#0f172a;">The result for <strong>${escapeHtml(params.testTitle)}</strong> has been published.</p>
      <table style="width:100%;border-collapse:collapse;margin-bottom:16px;font-size:14px;">
        <tr><td style="padding:8px;border:1px solid #e2e8f0;background:#f8fafc;">Student</td><td style="padding:8px;border:1px solid #e2e8f0;"><strong>${escapeHtml(params.studentName)}</strong></td></tr>
        <tr><td style="padding:8px;border:1px solid #e2e8f0;background:#f8fafc;">Marks</td><td style="padding:8px;border:1px solid #e2e8f0;"><strong>${params.totalMarks} / ${params.maxMarks} (${params.percentage}%)</strong></td></tr>
        <tr><td style="padding:8px;border:1px solid #e2e8f0;background:#f8fafc;">Accuracy</td><td style="padding:8px;border:1px solid #e2e8f0;">${params.accuracy}%</td></tr>
        <tr><td style="padding:8px;border:1px solid #e2e8f0;background:#f8fafc;">AIR / Batch Rank</td><td style="padding:8px;border:1px solid #e2e8f0;">#${params.airRank ?? "—"} / #${params.batchRank ?? "—"}</td></tr>
      </table>
      <p style="margin:0;font-size:12px;color:#64748b;">Log in to your Parent Dashboard to view the complete subject-wise report.</p>
    </div>
  `;

  // ONE message rule: try Email first; only fall back to SMS if Email was not sent.
  let channel: "EMAIL" | "SMS" | "IN_APP_QUEUED" = "IN_APP_QUEUED";
  let recipientMasked = "in-app";

  if (params.parentEmail) {
    const emailOk = await sendEmailMessage({
      to: params.parentEmail,
      subject: emailSubject,
      text: `Dear ${params.parentName},\n\n${summaryLine}\n\nLog in to your VidyaCore Parent Dashboard for full analytics.`,
      html: htmlBody,
    });
    if (emailOk) {
      channel = "EMAIL";
      recipientMasked = maskEmail(params.parentEmail);
    }
  }

  if (channel === "IN_APP_QUEUED" && params.parentPhone) {
    const smsOk = await sendSmsMessage({
      to: params.parentPhone,
      message: `VidyaCore Result: ${summaryLine}`,
    });
    if (smsOk) {
      channel = "SMS";
      recipientMasked = maskPhone(params.parentPhone);
    }
  }

  // Record ONE deduplicated Notification row regardless of external gateway status
  await prisma.notification.create({
    data: {
      userId: params.parentUserId,
      type: "TEST_RESULT",
      title: `Result Published: ${params.testTitle}`,
      message: summaryLine,
      linkUrl: dedupLink,
      channel,
    },
  });

  await writeAuditLog({
    instituteId: params.instituteId,
    userId: params.parentUserId,
    action: "PARENT_RESULT_NOTIFIED",
    entityType: "TestResult",
    entityId: params.resultId,
    details: {
      testId: params.testId,
      channel,
      recipient: recipientMasked,
    },
  });

  return channel;
}

async function sendStudentResultOnce(params: {
  studentUserId: string;
  attemptId: string;
  testTitle: string;
  totalMarks: number;
  maxMarks: number;
  percentage: number;
  accuracy: number;
  airRank: number | null;
}): Promise<boolean> {
  const dedupLink = `/student/results?attemptId=${params.attemptId}`;
  const existing = await prisma.notification.findFirst({
    where: {
      userId: params.studentUserId,
      type: "TEST_RESULT",
      linkUrl: dedupLink,
    },
    select: { id: true },
  });
  if (existing) return false;

  await prisma.notification.create({
    data: {
      userId: params.studentUserId,
      type: "TEST_RESULT",
      title: `Result Published: ${params.testTitle}`,
      message: `Score ${params.totalMarks}/${params.maxMarks} (${params.percentage}%) · AIR #${params.airRank ?? "—"} · Accuracy ${params.accuracy}%`,
      linkUrl: dedupLink,
      channel: "IN_APP",
    },
  });
  return true;
}

export interface PublishSummary {
  publishedTests: number;
  emailsSent: number;
  smsSent: number;
  inAppQueued: number;
  skippedDuplicates: number;
}

const inFlightPublishes = new Set<string>();

/**
 * Releases any test whose exam end time (`publishResultsAt ?? scheduledEndAt`) has passed,
 * recalculates final AIR/batch ranks, and notifies each linked parent ONCE (Email OR SMS).
 * Safe to invoke lazily on dashboard/result/rankings requests and from the cron endpoint.
 */
export async function publishDueTestResults(
  specificTestId?: string,
  options?: { force?: boolean }
): Promise<PublishSummary> {
  const now = new Date();
  const summary: PublishSummary = {
    publishedTests: 0,
    emailsSent: 0,
    smsSent: 0,
    inAppQueued: 0,
    skippedDuplicates: 0,
  };

  try {
    const tests = await prisma.test.findMany({
      where: specificTestId
        ? { id: specificTestId }
        : {
            OR: [
              {
                resultsPublished: false,
                publishResultsAt: { lte: now },
              },
              {
                resultsPublished: false,
                publishResultsAt: null,
                scheduledEndAt: { lte: now },
              },
            ],
          },
      select: {
        id: true,
        instituteId: true,
        title: true,
        resultsPublished: true,
        scheduledEndAt: true,
        publishResultsAt: true,
      },
    });

    for (const test of tests) {
      if (inFlightPublishes.has(test.id)) continue;
      const due = options?.force || isTestResultReleased(test, now);
      if (!due) continue;

      inFlightPublishes.add(test.id);
      try {
        // 1. Evaluate any submitted attempts that are missing a TestResult record
        const ungradedAttempts = await prisma.testAttempt.findMany({
          where: {
            testId: test.id,
            status: { in: ["SUBMITTED", "AUTO_SUBMITTED"] },
            result: null,
          },
          select: { id: true },
        });
        for (const ua of ungradedAttempts) {
          await evaluateTestAttempt(ua.id);
        }

        // 2. Flip resultsPublished = true (and set publishResultsAt if admin force-released early)
        const needsFlagUpdate =
          !test.resultsPublished || (options?.force && !isTestResultReleased(test, now));
        if (needsFlagUpdate) {
          await prisma.test.update({
            where: { id: test.id },
            data: {
              resultsPublished: true,
              ...(options?.force && !isTestResultReleased(test, now)
                ? { publishResultsAt: now }
                : {}),
            },
          });
          summary.publishedTests++;
          await writeAuditLog({
            instituteId: test.instituteId,
            action: options?.force ? "RESULTS_FORCE_PUBLISHED" : "RESULTS_AUTO_PUBLISHED",
            entityType: "Test",
            entityId: test.id,
            details: { title: test.title, publishedAt: now.toISOString() },
          });
        }

        // 3. Finalize rankings across all participants before notifying parents
        const existingResults = await prisma.testResult.findMany({
          where: { testId: test.id },
          select: { id: true },
        });
        if (existingResults.length > 0) {
          await recalculateTestRankings(test.id);
        }

        // 4. Reload evaluated results with student + linked parents
        const results = await prisma.testResult.findMany({
          where: { testId: test.id },
          include: {
            student: {
              include: {
                user: { select: { id: true, fullName: true } },
                parentRelations: {
                  include: {
                    parent: {
                      include: {
                        user: {
                          select: { id: true, fullName: true, email: true, phone: true },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        });

        for (const r of results) {
          await sendStudentResultOnce({
            studentUserId: r.student.user.id,
            attemptId: r.attemptId,
            testTitle: test.title,
            totalMarks: r.totalMarks,
            maxMarks: r.maxMarks,
            percentage: r.percentage,
            accuracy: r.accuracy,
            airRank: r.airRank,
          });

          // Deduplicate parents by userId in case of duplicate relation rows
          const seenParents = new Set<string>();
          for (const rel of r.student.parentRelations) {
            const pUser = rel.parent.user;
            if (!pUser || seenParents.has(pUser.id)) continue;
            seenParents.add(pUser.id);

            const channel = await sendParentResultOnce({
              instituteId: test.instituteId,
              parentUserId: pUser.id,
              parentName: pUser.fullName,
              parentEmail: pUser.email,
              parentPhone: pUser.phone,
              studentName: r.student.user.fullName,
              testId: test.id,
              testTitle: test.title,
              resultId: r.id,
              totalMarks: r.totalMarks,
              maxMarks: r.maxMarks,
              percentage: r.percentage,
              accuracy: r.accuracy,
              airRank: r.airRank,
              batchRank: r.batchRank,
            });

            if (channel === "EMAIL") summary.emailsSent++;
            else if (channel === "SMS") summary.smsSent++;
            else if (channel === "IN_APP_QUEUED") summary.inAppQueued++;
            else summary.skippedDuplicates++;
          }
        }
      } finally {
        inFlightPublishes.delete(test.id);
      }
    }
  } catch (err) {
    console.error("publishDueTestResults error:", err);
  }

  return summary;
}
