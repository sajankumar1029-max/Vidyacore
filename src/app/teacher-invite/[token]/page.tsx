"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  GraduationCap,
  Loader2,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  Smartphone,
  User,
} from "lucide-react";
import { Button, Card, Input } from "@/components/ui";
import {
  TeacherTrackSubjectPicker,
  TeachingSectionsMap,
} from "@/components/TeacherTrackSubjectPicker";
import { DualOtpVerifyPanel } from "@/components/DualOtpVerifyPanel";
import type { TeacherMedium } from "@/lib/exam-tracks";

interface InviteMeta {
  valid: boolean;
  status?: string;
  instituteName?: string;
  label?: string;
  prefillEmail?: string | null;
  expiresAt?: string;
  singleUse?: boolean;
  error?: string;
}

export default function TeacherInvitePage() {
  const params = useParams<{ token: string }>();
  const router = useRouter();
  const token = String(params?.token || "");

  const [checking, setChecking] = useState(true);
  const [invite, setInvite] = useState<InviteMeta | null>(null);

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [qualification, setQualification] = useState("");
  const [experienceYrs, setExperienceYrs] = useState("");
  const [teachingMedium, setTeachingMedium] = useState<TeacherMedium>("ENGLISH");
  const [teachingSections, setTeachingSections] = useState<TeachingSectionsMap>({});

  // Mandatory Email + Mobile OTP state
  const [otpStep, setOtpStep] = useState(false);
  const [challengeToken, setChallengeToken] = useState("");
  const [emailOtp, setEmailOtp] = useState("");
  const [phoneOtp, setPhoneOtp] = useState("");
  const [maskedEmail, setMaskedEmail] = useState("");
  const [maskedPhone, setMaskedPhone] = useState("");
  const [devEmailOtp, setDevEmailOtp] = useState<string | null>(null);
  const [devPhoneOtp, setDevPhoneOtp] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successName, setSuccessName] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!token) {
      setInvite({ valid: false, error: "Missing invite token." });
      setChecking(false);
      return;
    }

    fetch(`/api/teacher-invite/${encodeURIComponent(token)}`)
      .then(async (res) => {
        const data = (await res.json()) as InviteMeta;
        if (!active) return;
        setInvite(data);
        if (data.valid && data.prefillEmail) {
          setEmail(data.prefillEmail);
        }
      })
      .catch(() => {
        if (active) {
          setInvite({
            valid: false,
            error: "Unable to verify this invite link right now. Please try again.",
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

  const sendVerificationOtps = async () => {
    setError(null);
    setInfo(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/send-verification-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          purpose: "TEACHER_INVITE",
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
      setError("Network error while sending verification OTPs. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!otpStep) {
      const hasAnySubject = Object.values(teachingSections).some(
        (arr) => Array.isArray(arr) && arr.length > 0
      );
      if (!hasAnySubject) {
        setError("Please select at least one class/exam section and subject you teach.");
        return;
      }

      const digits = phone.replace(/\D/g, "");
      if (!(digits.length === 10 || (digits.length === 12 && digits.startsWith("91")))) {
        setError("Please enter a valid 10-digit Indian mobile number.");
        return;
      }

      await sendVerificationOtps();
      return;
    }

    if (!/^\d{6}$/.test(emailOtp.trim()) || !/^\d{6}$/.test(phoneOtp.trim())) {
      setError("Please enter both 6-digit OTP codes (Email OTP and Mobile OTP).");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`/api/teacher-invite/${encodeURIComponent(token)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: fullName.trim(),
          email: email.trim(),
          phone: phone.trim(),
          verificationToken: challengeToken,
          emailOtp: emailOtp.trim(),
          phoneOtp: phoneOtp.trim(),
          password,
          teachingMedium,
          teachingSections,
          qualification: qualification.trim() || undefined,
          experienceYrs: experienceYrs ? Number(experienceYrs) : 0,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not complete registration. Please check your details.");
        setSubmitting(false);
        return;
      }

      try {
        if (data.user) {
          sessionStorage.setItem("vc_user_cache", JSON.stringify(data.user));
        }
      } catch {}

      setSuccessName(data.user?.fullName || fullName);
      setTimeout(() => {
        router.push(data.redirectTo || "/teacher");
      }, 900);
    } catch {
      setError("Network error while saving your profile. Please try again.");
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50/40 to-teal-50/30 px-4 py-8 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 sm:py-12">
      <div className="mx-auto max-w-2xl">
        {/* Brand Header */}
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#1E3A8A] text-white shadow-md">
            <GraduationCap className="h-6 w-6" />
          </div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--fg)] sm:text-3xl">
            VidyaCore Faculty Onboarding
          </h1>
          <p className="mt-1 text-sm text-[var(--fg-muted)]">
            शिक्षक जुड़ने का सीधा आमंत्रण लिंक · Direct Teacher Joining Link
          </p>
        </div>

        <Card className="p-6 shadow-sm sm:p-8">
          {checking ? (
            <div className="flex flex-col items-center justify-center gap-3 py-14 text-[var(--fg-muted)]">
              <Loader2 className="h-7 w-7 animate-spin text-[#1E3A8A]" />
              <p className="text-sm font-medium">Verifying your invite link…</p>
            </div>
          ) : !invite?.valid ? (
            <div className="flex flex-col items-center py-10 text-center">
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-600 dark:bg-red-950/50 dark:text-red-300">
                <AlertCircle className="h-6 w-6" />
              </div>
              <h2 className="text-lg font-bold text-[var(--fg)]">Invite Link Unavailable</h2>
              <p className="mt-2 max-w-md text-sm text-[var(--fg-muted)]">
                {invite?.error || "This invite link is invalid, expired, or already used."}
              </p>
              <Link
                href="/login"
                className="mt-6 inline-flex h-10 items-center justify-center rounded-xl bg-[#1E3A8A] px-5 text-sm font-semibold text-white hover:bg-[#1E40AF]"
              >
                Go to Sign In
              </Link>
            </div>
          ) : successName ? (
            <div className="flex flex-col items-center py-12 text-center">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-300">
                <CheckCircle2 className="h-7 w-7" />
              </div>
              <h2 className="text-xl font-bold text-[var(--fg)]">
                Welcome, {successName}!
              </h2>
              <p className="mt-2 text-sm text-[var(--fg-muted)]">
                Your email &amp; mobile are verified and your teacher account is active at{" "}
                <strong className="text-[var(--fg)]">{invite.instituteName}</strong>. Opening your
                Teacher Dashboard…
              </p>
              <Loader2 className="mt-5 h-5 w-5 animate-spin text-emerald-600" />
            </div>
          ) : (
            <>
              <div className="mb-6 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200">
                <div className="flex items-center gap-2 font-semibold">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span>
                    Verified Invite · {invite.instituteName}
                    {invite.label ? ` — ${invite.label}` : ""}
                  </span>
                </div>
                {invite.expiresAt && (
                  <span className="text-[11px] opacity-80">
                    Valid until{" "}
                    {new Date(invite.expiresAt).toLocaleDateString("en-IN", {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    })}
                  </span>
                )}
              </div>

              {error && (
                <div className="mb-5 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {info && (
                <div className="mb-5 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{info}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                {!otpStep ? (
                  <>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-[var(--fg)]">
                          Full Name <span className="text-red-500">*</span>
                        </label>
                        <div className="relative">
                          <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--fg-muted)]" />
                          <Input
                            required
                            className="pl-9"
                            placeholder="e.g. Dr. Rajesh Sharma"
                            value={fullName}
                            onChange={(e) => setFullName(e.target.value)}
                          />
                        </div>
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-semibold text-[var(--fg)]">
                          Email Address <span className="text-red-500">*</span>
                        </label>
                        <div className="relative">
                          <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--fg-muted)]" />
                          <Input
                            required
                            type="email"
                            readOnly={Boolean(invite.prefillEmail)}
                            className={`pl-9 ${invite.prefillEmail ? "bg-[var(--surface-muted)]/60" : ""}`}
                            placeholder="teacher@institute.in"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                          />
                        </div>
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-semibold text-[var(--fg)]">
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
                        <label className="mb-1 block text-xs font-semibold text-[var(--fg)]">
                          Create Password <span className="text-red-500">*</span>
                        </label>
                        <div className="relative">
                          <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--fg-muted)]" />
                          <Input
                            required
                            minLength={6}
                            type="password"
                            className="pl-9"
                            placeholder="Minimum 6 characters"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                          />
                        </div>
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-semibold text-[var(--fg)]">
                          Qualification <span className="font-normal text-[var(--fg-muted)]">(optional)</span>
                        </label>
                        <Input
                          placeholder="e.g. M.Sc. Physics / B.Tech IIT"
                          value={qualification}
                          onChange={(e) => setQualification(e.target.value)}
                        />
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-semibold text-[var(--fg)]">
                          Experience (Years) <span className="font-normal text-[var(--fg-muted)]">(optional)</span>
                        </label>
                        <Input
                          type="number"
                          min={0}
                          max={60}
                          inputMode="numeric"
                          placeholder="e.g. 5"
                          value={experienceYrs}
                          onChange={(e) => setExperienceYrs(e.target.value)}
                        />
                      </div>
                    </div>

                    <TeacherTrackSubjectPicker
                      value={teachingSections}
                      onChange={setTeachingSections}
                      medium={teachingMedium}
                      onMediumChange={setTeachingMedium}
                    />
                  </>
                ) : (
                  <DualOtpVerifyPanel
                    title="Verify Email & Mobile to Activate Faculty Account"
                    subtitle="Both Email OTP and Mobile OTP are required once. This device will be trusted for future logins."
                    emailOtp={emailOtp}
                    onEmailOtpChange={setEmailOtp}
                    phoneOtp={phoneOtp}
                    onPhoneOtpChange={setPhoneOtp}
                    maskedEmail={maskedEmail}
                    maskedPhone={maskedPhone}
                    demoEmailOtp={devEmailOtp}
                    demoPhoneOtp={devPhoneOtp}
                    resending={submitting}
                    onResend={sendVerificationOtps}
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

                <Button type="submit" size="lg" className="w-full" loading={submitting}>
                  {otpStep ? (
                    "Verify OTPs & Join as Faculty"
                  ) : (
                    <>
                      <Smartphone className="h-4 w-4" /> Send Email &amp; Mobile OTP
                    </>
                  )}
                </Button>

                <p className="text-center text-xs text-[var(--fg-muted)]">
                  Already have an account?{" "}
                  <Link href="/login" className="font-semibold text-[#1E3A8A] hover:underline dark:text-blue-400">
                    Sign in here
                  </Link>
                </p>
              </form>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
