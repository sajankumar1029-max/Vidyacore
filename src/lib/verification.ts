import { createHash, randomInt, timingSafeEqual } from "crypto";
import { SignJWT, jwtVerify } from "jose";
import { NextResponse } from "next/server";

export const TRUSTED_DEVICE_COOKIE = "vc_trusted_device";
const TRUSTED_DEVICE_TTL_DAYS = 180;

export type OtpPurpose =
  | "REGISTER"
  | "TEACHER_INVITE"
  | "VERIFY_CONTACTS"
  | "CHANGE_PHONE";

function getChallengeSecret(): Uint8Array {
  const secret =
    process.env.JWT_SECRET ||
    "vidyacore_fallback_secret_please_set_env_in_production";
  return new TextEncoder().encode(`${secret}:dual-otp-v1`);
}

function getTrustedDeviceSecret(): Uint8Array {
  const secret =
    process.env.JWT_SECRET ||
    "vidyacore_fallback_secret_please_set_env_in_production";
  return new TextEncoder().encode(`${secret}:trusted-device-v1`);
}

interface TrustedEntry {
  uid: string;
  phone: string;
  at: number;
}

function shouldUseSecureCookieForReq(req?: Request & { nextUrl?: { protocol: string } }): boolean {
  if (process.env.ALLOW_INSECURE_COOKIE === "true" || process.env.COOKIE_SECURE === "false") {
    return false;
  }
  if (process.env.COOKIE_SECURE === "true") {
    return true;
  }
  if (req) {
    const forwardedProto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
    if (forwardedProto) return forwardedProto === "https";
    if (req.nextUrl?.protocol) return req.nextUrl.protocol === "https:";
    try {
      return new URL(req.url).protocol === "https:";
    } catch {
      return false;
    }
  }
  return process.env.NODE_ENV === "production";
}

function parseCookieHeader(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    const k = part.slice(0, eq).trim();
    if (k === name) {
      try {
        return decodeURIComponent(part.slice(eq + 1).trim());
      } catch {
        return part.slice(eq + 1).trim();
      }
    }
  }
  return null;
}

async function readTrustedEntries(req?: Request): Promise<TrustedEntry[]> {
  try {
    const raw = parseCookieHeader(req?.headers.get("cookie") ?? null, TRUSTED_DEVICE_COOKIE);
    if (!raw) return [];
    const { payload } = await jwtVerify(raw, getTrustedDeviceSecret());
    const entries = payload.entries;
    if (!Array.isArray(entries)) return [];
    return entries.filter(
      (e): e is TrustedEntry =>
        Boolean(e) &&
        typeof e === "object" &&
        typeof (e as TrustedEntry).uid === "string" &&
        typeof (e as TrustedEntry).phone === "string" &&
        typeof (e as TrustedEntry).at === "number"
    );
  } catch {
    return [];
  }
}

export async function isTrustedDeviceForUser(
  req: Request,
  userId: string,
  normalizedPhone: string
): Promise<boolean> {
  const entries = await readTrustedEntries(req);
  return entries.some((e) => e.uid === userId && e.phone === normalizedPhone);
}

export async function attachTrustedDeviceCookie(
  res: NextResponse,
  req: Request & { nextUrl?: { protocol: string } },
  userId: string,
  normalizedPhone: string
): Promise<void> {
  const existing = await readTrustedEntries(req);
  const filtered = existing.filter((e) => e.uid !== userId);
  const next: TrustedEntry[] = [
    { uid: userId, phone: normalizedPhone, at: Date.now() },
    ...filtered,
  ].slice(0, 12);

  const expiresAt = new Date(Date.now() + TRUSTED_DEVICE_TTL_DAYS * 24 * 60 * 60 * 1000);
  const token = await new SignJWT({ entries: next })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(expiresAt)
    .sign(getTrustedDeviceSecret());

  res.cookies.set(TRUSTED_DEVICE_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: shouldUseSecureCookieForReq(req),
    path: "/",
    expires: expiresAt,
  });
}

export function generateOtpCode(): string {
  return String(randomInt(100000, 999999));
}

export function generateDualOtp(): { emailOtp: string; phoneOtp: string } {
  const emailOtp = generateOtpCode();
  let phoneOtp = generateOtpCode();
  // Ensure the two codes are distinct for stronger dual-channel verification
  while (phoneOtp === emailOtp) {
    phoneOtp = generateOtpCode();
  }
  return { emailOtp, phoneOtp };
}

export function hashOtp(scope: string, code: string): string {
  return createHash("sha256")
    .update(`${scope.trim().toLowerCase()}:${code.trim()}`)
    .digest("hex");
}

export function safeEqualHex(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  try {
    return timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
  } catch {
    return false;
  }
}

export function maskEmail(email: string): string {
  const clean = email.trim().toLowerCase();
  const [local, domain] = clean.split("@");
  if (!local || !domain) return "***";
  const visible = local.length <= 2 ? local[0] : local.slice(0, 2);
  return `${visible}${"•".repeat(Math.min(Math.max(local.length - visible.length, 2), 5))}@${domain}`;
}

export function maskPhone(normalizedPhone: string): string {
  if (normalizedPhone.length < 7) return "••••••";
  return `${normalizedPhone.slice(0, 5)}•••••${normalizedPhone.slice(-2)}`;
}

export function packLoginOtpHashes(emailHash: string, phoneHash: string): string {
  return `${emailHash}:${phoneHash}`;
}

export function unpackLoginOtpHashes(
  packed: string | null | undefined
): { emailHash: string; phoneHash: string } | null {
  if (!packed) return null;
  const parts = packed.split(":");
  if (parts.length !== 2 || parts[0].length !== 64 || parts[1].length !== 64) {
    return null;
  }
  return { emailHash: parts[0], phoneHash: parts[1] };
}

export async function createDualOtpChallenge(params: {
  purpose: OtpPurpose;
  email: string;
  phone: string;
  emailOtp?: string;
  phoneOtp: string;
  ttlSeconds?: number;
}): Promise<{ token: string; expiresAt: Date }> {
  const ttl = params.ttlSeconds ?? 300;
  const expiresAt = new Date(Date.now() + ttl * 1000);
  const normEmail = params.email.trim().toLowerCase();
  const normPhone = params.phone.trim();

  const payload: Record<string, string> = {
    purpose: params.purpose,
    email: normEmail,
    phone: normPhone,
    phoneHash: hashOtp(`phone:${params.purpose}:${normPhone}`, params.phoneOtp),
  };

  if (params.emailOtp) {
    payload.emailHash = hashOtp(`email:${params.purpose}:${normEmail}`, params.emailOtp);
  }

  const token = await new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(expiresAt)
    .sign(getChallengeSecret());

  return { token, expiresAt };
}

export async function verifyDualOtpChallenge(params: {
  token: string;
  purpose: OtpPurpose;
  email: string;
  phone: string;
  emailOtp?: string;
  phoneOtp: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const { payload } = await jwtVerify(params.token, getChallengeSecret());

    if (payload.purpose !== params.purpose) {
      return { ok: false, error: "Invalid verification session. Please request new OTPs." };
    }

    const normEmail = params.email.trim().toLowerCase();
    const normPhone = params.phone.trim();

    if (params.purpose !== "CHANGE_PHONE") {
      if (String(payload.email || "").toLowerCase() !== normEmail) {
        return {
          ok: false,
          error: "Email address was changed after OTP was sent. Please request new OTPs.",
        };
      }
      if (!params.emailOtp || !/^\d{6}$/.test(params.emailOtp.trim())) {
        return { ok: false, error: "Please enter the valid 6-digit Email OTP." };
      }
      const expectedEmailHash = hashOtp(
        `email:${params.purpose}:${normEmail}`,
        params.emailOtp
      );
      if (!safeEqualHex(String(payload.emailHash || ""), expectedEmailHash)) {
        return {
          ok: false,
          error: "Invalid Email OTP. Please check your email code and try again.",
        };
      }
    }

    if (String(payload.phone || "") !== normPhone) {
      return {
        ok: false,
        error: "Mobile number was changed after OTP was sent. Please request a new OTP.",
      };
    }
    if (!/^\d{6}$/.test(params.phoneOtp.trim())) {
      return { ok: false, error: "Please enter the valid 6-digit Mobile OTP." };
    }
    const expectedPhoneHash = hashOtp(
      `phone:${params.purpose}:${normPhone}`,
      params.phoneOtp
    );
    if (!safeEqualHex(String(payload.phoneHash || ""), expectedPhoneHash)) {
      return {
        ok: false,
        error: "Invalid Mobile OTP. Please check your SMS code and try again.",
      };
    }

    return { ok: true };
  } catch {
    return {
      ok: false,
      error: "Verification OTPs have expired or are invalid. Please send fresh OTPs.",
    };
  }
}

export async function sendVerificationEmail(params: {
  to: string;
  otp: string;
  label?: string;
}): Promise<boolean> {
  const purposeLabel = params.label || "verification";
  const subject = `Your VidyaCore Email OTP: ${params.otp}`;
  const text = `Your VidyaCore 6-digit Email OTP for ${purposeLabel} is ${params.otp}. It is valid for 5 minutes. Do not share this code with anyone.`;
  const html = `
    <div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px;">
      <h2 style="color:#1E3A8A;margin:0 0 12px;">VidyaCore Verification Code</h2>
      <p style="color:#334155;font-size:14px;line-height:1.5;">
        Use the 6-digit Email OTP below to complete your ${purposeLabel}:
      </p>
      <div style="margin:20px 0;padding:16px;background:#eff6ff;border-radius:10px;text-align:center;font-size:28px;font-weight:700;letter-spacing:8px;color:#1E3A8A;">
        ${params.otp}
      </div>
      <p style="color:#64748b;font-size:12px;margin:0;">
        Valid for 5 minutes. Do not share this code with anyone.
      </p>
    </div>
  `;

  if (process.env.RESEND_API_KEY) {
    try {
      const from = process.env.EMAIL_FROM || "VidyaCore <onboarding@resend.dev>";
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from,
          to: [params.to],
          subject,
          text,
          html,
        }),
      });
      if (res.ok) return true;
      console.error("Resend OTP email error:", res.status);
    } catch (err) {
      console.error("Resend OTP email exception:", err);
    }
  }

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
        body: JSON.stringify({ to: params.to, subject, text, html }),
      });
      if (res.ok) return true;
      console.error("Email webhook OTP error:", res.status);
    } catch (err) {
      console.error("Email webhook OTP exception:", err);
    }
  }

  return false;
}

export async function sendVerificationSms(params: {
  to: string;
  otp: string;
  label?: string;
}): Promise<boolean> {
  const message = `Your VidyaCore ${params.label || "verification"} OTP is ${params.otp}. Valid for 5 minutes. Do not share.`;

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
        body: JSON.stringify({ to: params.to, message }),
      });
      if (res.ok) return true;
      console.error("SMS webhook OTP error:", res.status);
    } catch (err) {
      console.error("SMS webhook OTP exception:", err);
    }
  }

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
        Body: message,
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
      console.error("Twilio SMS OTP error:", res.status);
    } catch (err) {
      console.error("Twilio SMS OTP exception:", err);
    }
  }

  return false;
}
