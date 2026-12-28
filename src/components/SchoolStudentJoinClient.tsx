"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Clock,
  GraduationCap,
  Loader2,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  Smartphone,
  User,
} from "lucide-react";
import { Button, Card, Input, Select } from "@/components/ui";
import { DualOtpVerifyPanel } from "@/components/DualOtpVerifyPanel";

interface InviteMeta {
  valid: boolean;
  schoolName?: string;
  schoolCode?: string;
  city?: string | null;
  state?: string | null;
  label?: string;
  lockedClassLevelId?: string | null;
  lockedClassName?: string | null;
  classes?: Array<{ id: string; name: string; level: number }>;
  expiresAt?: string;
  error?: string;
}

export function SchoolStudentJoinClient({ token: tokenProp }: { token?: string }) {
  const params = useParams<{ token?: string }>();
  const token = String(tokenProp || params?.token || "");

  const [checking, setChecking] = useState(true);
  const [invite, setInvite] = useState<InviteMeta | null>(null);

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [classLevelId, setClassLevelId] = useState("");
  const [medium, setMedium] = useState<"ENGLISH" | "HINDI">("ENGLISH");
  const [targetExam, setTargetExam] = useState("CBSE");
  const [guardianContact, setGuardianContact] = useState("");

  const [otpStep, setOtpStep] = useState(false);
  const [challengeToken, setChallengeToken] = useState("");
  const [emailOtp, setEmailOtp] = useState("");
  const [phoneOtp, setPhoneOtp] = useState("");
  const [maskedEmail, setMaskedEmail] = useState("");
  const [maskedPhone, setMaskedPhone] = useState("");
  const [devEmailOtp, setDevEmailOtp] = useState<string | null>(null);
  const [devPhoneOtp, setDevPhoneOtp] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [info, setInfo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submittedInfo, setSubmittedInfo] = useState<{
    schoolName: string;
    rollNumber: string;
    className: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    if (!token) {
      setInvite({ valid: false, error: "Missing school joining token." });
      setChecking(false);
      return;
    }

    fetch(`/api/school-join/${encodeURIComponent(token)}`)
      .then(async (res) => {
        const data = (await res.json()) as InviteMeta;
        if (!active) return;
        setInvite(data);
        if (data.valid) {
          if (data.lockedClassLevelId) setClassLevelId(data.lockedClassLevelId);
          else if (data.classes?.[0]) setClassLevelId(data.classes[0].id);
        }
      })
      .catch(() => {
        if (active) {
          setInvite({
            valid: false,
            error: "Unable to verify this school link right now.",
          });
        }
      })
      .finally(() => {
        if (active) setChecking(false);
      });

    return () => {
      active = false;
    };
  }, [token]);

  const sendOtps = async () => {
    setError(null);
    setInfo(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/send-verification-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          purpose: "REGISTER",
          email: email.trim(),
          phone: phone.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not send verification OTPs.");
        return;
      }
      setChallengeToken(String(data.challengeToken || ""));
      setMaskedEmail(String(data.maskedEmail || email));
      setMaskedPhone(String(data.maskedPhone || phone));
      const dEmail = data.devEmailOtp ? String(data.devEmailOtp) : null;
      const dPhone = data.devPhoneOtp ? String(data.devPhoneOtp) : null;
      setDevEmailOtp(dEmail);
      setDevPhoneOtp(dPhone);
      setEmailOtp(dEmail || "");
      setPhoneOtp(dPhone || "");
      setOtpStep(true);
      setInfo(data.message || "6-digit OTPs sent to both your Email and Mobile Number.");
    } catch {
      setError("Network error while sending OTPs.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!otpStep) {
      const digits = phone.replace(/\D/g, "");
      if (!(digits.length === 10 || (digits.length === 12 && digits.startsWith("91")))) {
        setError("Please enter a valid 10-digit Indian mobile number.");
        return;
      }
      await sendOtps();
      return;
    }

    if (!/^\d{6}$/.test(emailOtp.trim()) || !/^\d{6}$/.test(phoneOtp.trim())) {
      setError("Please enter both 6-digit OTP codes (Email OTP and Mobile OTP).");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`/api/school-join/${encodeURIComponent(token)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: fullName.trim(),
          email: email.trim(),
          phone: phone.trim(),
          password,
          classLevelId: classLevelId || null,
          medium,
          targetExam,
          guardianContact: guardianContact.trim() || undefined,
          verificationToken: challengeToken,
          emailOtp: emailOtp.trim(),
          phoneOtp: phoneOtp.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not submit your registration.");
        return;
      }
      setSubmittedInfo({
        schoolName: data.schoolName,
        rollNumber: data.rollNumber,
        className: data.className,
      });
    } catch {
      setError("Network error while submitting registration.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-teal-50/40 to-blue-50/40 px-4 py-8 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 sm:py-12">
      <div className="mx-auto max-w-xl">
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-3 inline-flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#1E3A8A] text-white shadow-md">
              <GraduationCap className="h-6 w-6" />
            </div>
            <span className="text-lg font-bold text-[var(--fg-muted)]">×</span>
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#0F5C5E] text-white shadow-md">
              <Building2 className="h-6 w-6" />
            </div>
          </div>
          <span className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-0.5 text-[11px] font-bold text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
            <ShieldCheck className="h-3.5 w-3.5" /> Official Academic Partner · आधिकारिक साझेदारी
          </span>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--fg)]">
            {invite?.schoolName
              ? `${invite.schoolName} × VidyaCore`
              : "VidyaCore Official School Portal"}
          </h1>
          <p className="mt-1 text-xs font-medium text-[var(--fg-muted)]">
            {invite?.schoolName
              ? `${invite.schoolCode}${invite.city ? ` · ${invite.city}` : ""} · Verified School & VidyaCore Student Admission Portal`
              : "Official student admission portal powered by VidyaCore"}
          </p>
        </div>

        <Card className="p-6 shadow-sm sm:p-8">
          {checking ? (
            <div className="flex flex-col items-center justify-center gap-3 py-14 text-[var(--fg-muted)]">
              <Loader2 className="h-7 w-7 animate-spin text-[#0F5C5E]" />
              <p className="text-sm font-medium">Verifying school link…</p>
            </div>
          ) : !invite?.valid ? (
            <div className="flex flex-col items-center py-10 text-center">
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-600 dark:bg-red-950/50 dark:text-red-300">
                <AlertCircle className="h-6 w-6" />
              </div>
              <h2 className="text-lg font-bold text-[var(--fg)]">Link Unavailable</h2>
              <p className="mt-2 max-w-sm text-sm text-[var(--fg-muted)]">
                {invite?.error || "This school link is invalid, expired, or has reached its limit."}
              </p>
              <Link
                href="/login"
                className="mt-6 inline-flex h-10 items-center justify-center rounded-xl bg-[#1E3A8A] px-5 text-sm font-semibold text-white hover:bg-[#1E40AF]"
              >
                Go to Sign In
              </Link>
            </div>
          ) : submittedInfo ? (
            <div className="flex flex-col items-center py-8 text-center">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-300">
                <Clock className="h-7 w-7" />
              </div>
              <h2 className="text-xl font-bold text-[var(--fg)]">
                Waiting for School Approval
              </h2>
              <p className="mt-2 max-w-md text-sm text-[var(--fg-muted)]">
                Your registration has been sent to{" "}
                <strong className="text-[var(--fg)]">{submittedInfo.schoolName}</strong>! The
                School Admin has been notified for approval.
              </p>
              <div className="mt-5 w-full rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/40 p-4 text-left text-xs space-y-1.5">
                <p>
                  <span className="text-[var(--fg-muted)]">Roll Number:</span>{" "}
                  <strong className="font-mono text-[var(--fg)]">{submittedInfo.rollNumber}</strong>
                </p>
                <p>
                  <span className="text-[var(--fg-muted)]">Class:</span>{" "}
                  <strong className="text-[var(--fg)]">{submittedInfo.className}</strong>
                </p>
                <p>
                  <span className="text-[var(--fg-muted)]">Status:</span>{" "}
                  <strong className="text-amber-700 dark:text-amber-300">Pending Admin Approval</strong>
                </p>
              </div>
              <p className="mt-4 text-xs text-[var(--fg-muted)]">
                Once approved by your school, sign in using your email, mobile number &amp; password.
              </p>
              <Link
                href="/login"
                className="mt-5 inline-flex h-10 items-center justify-center rounded-xl bg-[#1E3A8A] px-5 text-sm font-semibold text-white hover:bg-[#1E40AF]"
              >
                Go to Login Page
              </Link>
            </div>
          ) : (
            <>
              <div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-teal-200 bg-teal-50/70 px-3.5 py-2.5 text-xs text-teal-900 dark:border-teal-900/60 dark:bg-teal-950/30 dark:text-teal-200">
                <span className="flex items-center gap-2 font-semibold">
                  <Building2 className="h-4 w-4 shrink-0 text-[#0F5C5E] dark:text-teal-400" />
                  {invite.label || `Join ${invite.schoolName}`}
                </span>
                <span className="flex items-center gap-1 text-[11px] opacity-85">
                  <ShieldCheck className="h-3.5 w-3.5" /> Admin Approval Required
                </span>
              </div>

              {error && (
                <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}
              {info && (
                <div className="mb-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{info}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-3.5">
                {!otpStep ? (
                  <>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="sm:col-span-2">
                        <label className="mb-1 block text-xs font-semibold">
                          Student Full Name <span className="text-red-500">*</span>
                        </label>
                        <div className="relative">
                          <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--fg-muted)]" />
                          <Input
                            required
                            className="pl-9"
                            placeholder="e.g. Rohan Kumar"
                            value={fullName}
                            onChange={(e) => setFullName(e.target.value)}
                          />
                        </div>
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-semibold">
                          Email Address <span className="text-red-500">*</span>
                        </label>
                        <div className="relative">
                          <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--fg-muted)]" />
                          <Input
                            required
                            type="email"
                            className="pl-9"
                            placeholder="student@email.com"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                          />
                        </div>
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-semibold">
                          Mobile Number (+91) <span className="text-red-500">*</span>
                        </label>
                        <div className="relative">
                          <Phone className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--fg-muted)]" />
                          <Input
                            required
                            type="tel"
                            inputMode="numeric"
                            className="pl-9"
                            placeholder="98XXXXXXXX"
                            value={phone}
                            onChange={(e) => setPhone(e.target.value)}
                          />
                        </div>
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-semibold">
                          Class <span className="text-red-500">*</span>
                        </label>
                        {invite.lockedClassLevelId ? (
                          <Input
                            readOnly
                            value={invite.lockedClassName || "Assigned Class"}
                            className="bg-[var(--surface-muted)]/60 font-semibold"
                          />
                        ) : (
                          <Select
                            required
                            value={classLevelId}
                            onChange={(e) => setClassLevelId(e.target.value)}
                          >
                            {(invite.classes || []).map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                          </Select>
                        )}
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-semibold">Target Exam</label>
                        <Select value={targetExam} onChange={(e) => setTargetExam(e.target.value)}>
                          <option value="CBSE">CBSE / School Board</option>
                          <option value="JEE_MAIN">JEE Main</option>
                          <option value="JEE_ADVANCED">JEE Advanced</option>
                          <option value="NEET">NEET UG</option>
                        </Select>
                      </div>

                      <div className="sm:col-span-2">
                        <label className="mb-1 block text-xs font-semibold">
                          Study Medium / अध्ययन माध्यम <span className="text-red-500">*</span>
                        </label>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => setMedium("ENGLISH")}
                            className={`cursor-pointer rounded-xl border px-3 py-2 text-xs font-semibold ${
                              medium === "ENGLISH"
                                ? "border-[#1E3A8A] bg-blue-50 text-[#1E3A8A] dark:bg-blue-950/50 dark:text-blue-200"
                                : "border-[var(--border)] text-[var(--fg-muted)]"
                            }`}
                          >
                            English Medium
                          </button>
                          <button
                            type="button"
                            onClick={() => setMedium("HINDI")}
                            className={`cursor-pointer rounded-xl border px-3 py-2 text-xs font-semibold ${
                              medium === "HINDI"
                                ? "border-orange-500 bg-orange-50 text-orange-800 dark:bg-orange-950/50 dark:text-orange-200"
                                : "border-[var(--border)] text-[var(--fg-muted)]"
                            }`}
                          >
                            हिंदी माध्यम (Hindi)
                          </button>
                        </div>
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-semibold">
                          Create Password <span className="text-red-500">*</span>
                        </label>
                        <div className="relative">
                          <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--fg-muted)]" />
                          <Input
                            required
                            minLength={6}
                            type="password"
                            className="pl-9"
                            placeholder="Minimum 6 chars"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                          />
                        </div>
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-semibold">
                          Parent Mobile <span className="font-normal text-[var(--fg-muted)]">(optional)</span>
                        </label>
                        <Input
                          type="tel"
                          inputMode="numeric"
                          placeholder="Guardian phone"
                          value={guardianContact}
                          onChange={(e) => setGuardianContact(e.target.value)}
                        />
                      </div>
                    </div>
                  </>
                ) : (
                  <DualOtpVerifyPanel
                    title="Verify Email & Mobile Before Submitting"
                    subtitle="After verification, your request will be sent to the School Admin for approval."
                    emailOtp={emailOtp}
                    onEmailOtpChange={setEmailOtp}
                    phoneOtp={phoneOtp}
                    onPhoneOtpChange={setPhoneOtp}
                    maskedEmail={maskedEmail}
                    maskedPhone={maskedPhone}
                    demoEmailOtp={devEmailOtp}
                    demoPhoneOtp={devPhoneOtp}
                    resending={submitting}
                    onResend={sendOtps}
                    onBack={() => {
                      setOtpStep(false);
                      setEmailOtp("");
                      setPhoneOtp("");
                      setDevEmailOtp(null);
                      setDevPhoneOtp(null);
                      setInfo(null);
                      setError(null);
                    }}
                  />
                )}

                <Button
                  type="submit"
                  size="lg"
                  loading={submitting}
                  className="w-full bg-[#0F5C5E] hover:bg-[#0B4749]"
                >
                  {otpStep ? (
                    "Verify OTPs & Send Approval Request"
                  ) : (
                    <>
                      <Smartphone className="h-4 w-4" /> Send Email &amp; Mobile OTP
                    </>
                  )}
                </Button>
              </form>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
