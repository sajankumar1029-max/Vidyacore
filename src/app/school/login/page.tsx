"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Building2,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  IndianRupee,
  CalendarCheck2,
  Users,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import { Button, Input } from "@/components/ui";
import { DualOtpVerifyPanel } from "@/components/DualOtpVerifyPanel";

export default function SchoolLoginPage() {
  const [mode, setMode] = useState<"login" | "register">("login");

  // Shared credentials
  const [schoolCode, setSchoolCode] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");

  // Registration-only fields
  const [schoolName, setSchoolName] = useState("");
  const [city, setCity] = useState("");
  const [stateVal, setStateVal] = useState("Rajasthan");
  const [defaultAnnualFee, setDefaultAnnualFee] = useState("");
  const [adminName, setAdminName] = useState("");
  const [selectedClasses, setSelectedClasses] = useState<number[]>([6, 7, 8, 9, 10, 11, 12]);

  // Dual OTP state
  const [otpRequired, setOtpRequired] = useState(false);
  const [regOtpStep, setRegOtpStep] = useState(false);
  const [regChallengeToken, setRegChallengeToken] = useState("");
  const [emailOtp, setEmailOtp] = useState("");
  const [phoneOtp, setPhoneOtp] = useState("");
  const [maskedEmail, setMaskedEmail] = useState("");
  const [maskedPhone, setMaskedPhone] = useState("");
  const [devEmailOtp, setDevEmailOtp] = useState<string | null>(null);
  const [devPhoneOtp, setDevPhoneOtp] = useState<string | null>(null);

  const [loading, setLoading] = useState(false);
  const [info, setInfo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    try {
      const qs = new URLSearchParams(window.location.search);
      if (qs.get("mode") === "register") {
        setMode("register");
      }
    } catch {
      // ignore
    }
  }, []);

  const readJsonSafe = async (res: Response): Promise<Record<string, unknown>> => {
    const contentType = res.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      return (await res.json()) as Record<string, unknown>;
    }
    return { error: `Unexpected server response (${res.status}).` };
  };

  const applyOtpResponse = (data: Record<string, unknown>, isRegister: boolean) => {
    setMaskedEmail(String(data.maskedEmail || email));
    setMaskedPhone(String(data.maskedPhone || phone));
    const dEmail = data.devEmailOtp ? String(data.devEmailOtp) : null;
    const dPhone = data.devPhoneOtp ? String(data.devPhoneOtp) : null;
    setDevEmailOtp(dEmail);
    setDevPhoneOtp(dPhone);
    setEmailOtp(dEmail || "");
    setPhoneOtp(dPhone || "");
    if (isRegister) {
      setRegChallengeToken(String(data.challengeToken || ""));
      setRegOtpStep(true);
    } else {
      setOtpRequired(true);
    }
    setInfo(
      String(
        data.message ||
          "Please enter both 6-digit OTPs sent to your Email and Mobile Number."
      )
    );
  };

  const toggleClass = (lvl: number) => {
    setSelectedClasses((prev) =>
      prev.includes(lvl) ? prev.filter((x) => x !== lvl) : [...prev, lvl].sort((a, b) => a - b)
    );
  };

  const submitSchoolLogin = async (
    loginEmail: string,
    loginPass: string,
    loginPhone: string,
    loginCode: string,
    eOtp?: string,
    pOtp?: string
  ) => {
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          portal: "SCHOOL",
          schoolCode: loginCode.trim() || undefined,
          email: loginEmail.trim(),
          password: loginPass,
          phone: loginPhone.trim(),
          ...(eOtp ? { emailOtp: eOtp.trim() } : {}),
          ...(pOtp ? { phoneOtp: pOtp.trim() } : {}),
        }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok) {
        setError(String(data.error || "Unable to sign in to the School Portal."));
        return;
      }
      if (data.requiresOtp) {
        applyOtpResponse(data, false);
        return;
      }
      try {
        if (data.user) {
          sessionStorage.setItem("vc_user_cache", JSON.stringify(data.user));
        }
      } catch {}
      window.location.assign(String(data.redirectTo || "/admin/schools"));
    } catch {
      setError("Network error while signing in. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const resendLoginOtps = async () => {
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/send-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          password,
          phone: phone.trim(),
        }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok) {
        setError(String(data.error || "Could not resend OTPs."));
        return;
      }
      applyOtpResponse(data, false);
    } catch {
      setError("Network error while resending OTPs.");
    } finally {
      setLoading(false);
    }
  };

  const sendRegisterOtps = async () => {
    if (selectedClasses.length === 0) {
      setError("Please select at least one class offered by your school.");
      return;
    }
    setError(null);
    setInfo(null);
    setLoading(true);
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
      const data = await readJsonSafe(res);
      if (!res.ok) {
        setError(String(data.error || "Could not send verification OTPs."));
        return;
      }
      applyOtpResponse(data, true);
    } catch {
      setError("Network error while sending verification OTPs.");
    } finally {
      setLoading(false);
    }
  };

  const submitSchoolRegister = async () => {
    if (!/^\d{6}$/.test(emailOtp.trim()) || !/^\d{6}$/.test(phoneOtp.trim())) {
      setError("Please enter both 6-digit OTPs (Email OTP and Mobile OTP).");
      return;
    }
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const res = await fetch("/api/school/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          schoolName: schoolName.trim(),
          schoolCode: schoolCode.trim() || undefined,
          city: city.trim() || undefined,
          state: stateVal.trim() || "Rajasthan",
          defaultAnnualFee: defaultAnnualFee ? Number(defaultAnnualFee) : 0,
          classes: selectedClasses,
          adminName: adminName.trim(),
          email: email.trim(),
          phone: phone.trim(),
          password,
          verificationToken: regChallengeToken,
          emailOtp: emailOtp.trim(),
          phoneOtp: phoneOtp.trim(),
        }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok) {
        setError(String(data.error || "School registration failed."));
        return;
      }
      try {
        if (data.user) {
          sessionStorage.setItem("vc_user_cache", JSON.stringify(data.user));
        }
      } catch {}
      window.location.assign(String(data.redirectTo || "/admin/schools"));
    } catch {
      setError("Network error while registering school. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === "login") {
      if (!otpRequired) {
        await submitSchoolLogin(email, password, phone, schoolCode);
      } else {
        await submitSchoolLogin(email, password, phone, schoolCode, emailOtp, phoneOtp);
      }
    } else {
      if (!regOtpStep) {
        await sendRegisterOtps();
      } else {
        await submitSchoolRegister();
      }
    }
  };

  const switchMode = (nextMode: "login" | "register") => {
    setMode(nextMode);
    setOtpRequired(false);
    setRegOtpStep(false);
    setRegChallengeToken("");
    setEmailOtp("");
    setPhoneOtp("");
    setDevEmailOtp(null);
    setDevPhoneOtp(null);
    setError(null);
    setInfo(null);
  };

  return (
    <div className="grid min-h-screen bg-[var(--bg)] lg:grid-cols-12">
      {/* Left Branded School Panel */}
      <div className="relative hidden flex-col justify-between overflow-hidden bg-gradient-to-br from-[#0B2942] via-[#11425D] to-[#0F5C5E] p-10 text-white lg:col-span-5 lg:flex">
        <div className="relative z-10 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 backdrop-blur-sm">
            <Building2 className="h-6 w-6 text-white" />
          </div>
          <div>
            <p className="font-display text-xl font-bold tracking-tight">VidyaCore Schools</p>
            <p className="text-[11px] uppercase tracking-widest text-teal-200">
              Dedicated School &amp; Institute Portal
            </p>
          </div>
        </div>

        <div className="relative z-10 max-w-md">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-teal-100">
            <ShieldCheck className="h-3.5 w-3.5" /> Isolated School Profile Access
          </span>
          <h1 className="mt-4 font-display text-3xl font-bold leading-tight tracking-tight xl:text-4xl">
            Manage your school&apos;s students, attendance &amp; fee collection in one place.
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-teal-50/90">
            Register your school in 2 minutes to get a private institute dashboard with
            class-wise student records, daily attendance tracking, INR fee invoicing, and
            downloadable reports.
          </p>

          <div className="mt-8 grid grid-cols-1 gap-3 text-xs text-teal-50">
            {[
              { icon: Users, text: "Class-Wise Student Directory (Classes 1–12)" },
              { icon: IndianRupee, text: "Fee Collection, Class Billing & Pending Dues" },
              { icon: CalendarCheck2, text: "Daily Class Attendance (P / A / L)" },
              { icon: CheckCircle2, text: "Email & Mobile Verified · Private Data" },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.text}
                  className="flex items-center gap-2.5 rounded-xl bg-white/10 px-3.5 py-2.5 backdrop-blur-xs"
                >
                  <Icon className="h-4 w-4 shrink-0 text-emerald-300" />
                  <span>{item.text}</span>
                </div>
              );
            })}
          </div>
        </div>

        <p className="relative z-10 text-xs text-teal-100/70">
          For Principals, School Admins &amp; Institute Coordinators · VidyaCore Platform
        </p>
      </div>

      {/* Right School Auth Column */}
      <div className="flex flex-col justify-center px-6 py-8 sm:px-12 lg:col-span-7 lg:px-16">
        <div className="mx-auto w-full max-w-lg">
          <div className="mb-5 flex items-center gap-2.5 lg:hidden">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0F5C5E] text-white">
              <Building2 className="h-5 w-5" />
            </div>
            <span className="font-display text-lg font-bold text-[var(--fg)]">
              VidyaCore Schools
            </span>
          </div>

          <div className="mb-5">
            <div className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-teal-200 bg-teal-50 px-2.5 py-0.5 text-[11px] font-semibold text-teal-800 dark:border-teal-900 dark:bg-teal-950/40 dark:text-teal-200">
              <Building2 className="h-3 w-3" /> School / Institute Portal
            </div>
            <h2 className="font-display text-2xl font-bold tracking-tight text-[var(--fg)]">
              {mode === "login"
                ? otpRequired
                  ? "Verify New Device"
                  : "School / Institute Login"
                : regOtpStep
                ? "Verify Email & Mobile"
                : "Register Your School / Institute"}
            </h2>
            <p className="mt-1 text-sm text-[var(--fg-muted)]">
              {mode === "login"
                ? otpRequired
                  ? "1st login on this device — verify both Email and Mobile OTP once."
                  : "Sign in to open your school's class-wise students, attendance & fee dashboard."
                : regOtpStep
                ? "Enter both 6-digit OTP codes sent to your Email and Mobile Number."
                : "Create your school's private management profile with classes, attendance & fee tracking."}
            </p>
          </div>

          {/* Sign In / Register School Tabs */}
          <div className="mb-5 flex rounded-xl bg-[var(--surface-muted)] p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => switchMode("login")}
              className={`flex-1 cursor-pointer rounded-lg py-2 transition-colors ${
                mode === "login"
                  ? "bg-[var(--surface)] text-[var(--fg)] shadow-xs"
                  : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => switchMode("register")}
              className={`flex-1 cursor-pointer rounded-lg py-2 transition-colors ${
                mode === "register"
                  ? "bg-[var(--surface)] text-[var(--fg)] shadow-xs"
                  : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
              }`}
            >
              Register School
            </button>
          </div>

          {error && (
            <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
              {error}
            </div>
          )}
          {info && (
            <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
              {info}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode === "login" && !otpRequired && (
              <>
                <div>
                  <label className="mb-1 flex items-center justify-between text-xs font-semibold text-[var(--fg)]">
                    <span>School / Institute Code</span>
                    <span className="font-normal text-[var(--fg-muted)]">Optional</span>
                  </label>
                  <Input
                    type="text"
                    autoCapitalize="characters"
                    value={schoolCode}
                    onChange={(e) => setSchoolCode(e.target.value.toUpperCase())}
                    placeholder="e.g. DPS-KOTA or VC-MAIN"
                    className="font-mono uppercase tracking-wider"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[var(--fg)]">
                    School Admin Email <span className="text-red-500">*</span>
                  </label>
                  <Input
                    type="email"
                    required
                    autoComplete="email"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="principal@yourschool.in"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[var(--fg)]">
                    Registered Mobile Number (+91) <span className="text-red-500">*</span>
                  </label>
                  <Input
                    type="tel"
                    required
                    inputMode="numeric"
                    maxLength={13}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="9876543210 (10 digits)"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[var(--fg)]">
                    Password <span className="text-red-500">*</span>
                  </label>
                  <Input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                  />
                </div>
              </>
            )}

            {mode === "register" && !regOtpStep && (
              <>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-[var(--fg)]">
                      School / Institute Name <span className="text-red-500">*</span>
                    </label>
                    <Input
                      required
                      value={schoolName}
                      onChange={(e) => setSchoolName(e.target.value)}
                      placeholder="e.g. St. Xavier's Public School"
                    />
                  </div>
                  <div>
                    <label className="mb-1 flex items-center justify-between text-xs font-semibold text-[var(--fg)]">
                      <span>School Code</span>
                      <span className="font-normal text-[var(--fg-muted)]">Auto if blank</span>
                    </label>
                    <Input
                      value={schoolCode}
                      onChange={(e) => setSchoolCode(e.target.value.toUpperCase())}
                      placeholder="e.g. STX-JAIPUR"
                      className="font-mono uppercase"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[var(--fg)]">
                      Default Annual Fee (₹)
                    </label>
                    <Input
                      type="number"
                      min={0}
                      value={defaultAnnualFee}
                      onChange={(e) => setDefaultAnnualFee(e.target.value)}
                      placeholder="e.g. 24000"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[var(--fg)]">City</label>
                    <Input
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="e.g. Kota"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[var(--fg)]">State</label>
                    <Input
                      value={stateVal}
                      onChange={(e) => setStateVal(e.target.value)}
                      placeholder="Rajasthan"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[var(--fg)]">
                    Classes Offered <span className="text-red-500">*</span>
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((lvl) => {
                      const active = selectedClasses.includes(lvl);
                      return (
                        <button
                          key={lvl}
                          type="button"
                          onClick={() => toggleClass(lvl)}
                          className={`cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                            active
                              ? "border-[#0F5C5E] bg-teal-50 text-[#0F5C5E] dark:border-teal-500 dark:bg-teal-950/50 dark:text-teal-200"
                              : "border-[var(--border)] text-[var(--fg-muted)]"
                          }`}
                        >
                          Class {lvl}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/35 p-3">
                  <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
                    Principal / School Admin Account
                  </p>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <Input
                      required
                      placeholder="Admin / Principal Full Name *"
                      value={adminName}
                      onChange={(e) => setAdminName(e.target.value)}
                    />
                    <Input
                      required
                      type="email"
                      autoCapitalize="none"
                      autoCorrect="off"
                      placeholder="Admin Email *"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                    <Input
                      required
                      type="tel"
                      inputMode="numeric"
                      maxLength={13}
                      placeholder="Admin Mobile (+91) *"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                    />
                    <Input
                      required
                      minLength={6}
                      type="password"
                      placeholder="Create Password (min 6) *"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                  </div>
                </div>
              </>
            )}

            {mode === "login" && otpRequired && (
              <DualOtpVerifyPanel
                title="1st Login on New Device"
                subtitle="Both Email OTP and Mobile OTP are required once. Future logins on this device won't ask for OTP."
                emailOtp={emailOtp}
                onEmailOtpChange={setEmailOtp}
                phoneOtp={phoneOtp}
                onPhoneOtpChange={setPhoneOtp}
                maskedEmail={maskedEmail}
                maskedPhone={maskedPhone}
                demoEmailOtp={devEmailOtp}
                demoPhoneOtp={devPhoneOtp}
                resending={loading}
                onResend={resendLoginOtps}
                onBack={() => {
                  setOtpRequired(false);
                  setEmailOtp("");
                  setPhoneOtp("");
                  setDevEmailOtp(null);
                  setDevPhoneOtp(null);
                  setInfo(null);
                  setError(null);
                }}
              />
            )}

            {mode === "register" && regOtpStep && (
              <DualOtpVerifyPanel
                title="Verify Email & Mobile to Activate School Profile"
                subtitle="Both Email OTP and Mobile OTP are mandatory for every school admin account."
                emailOtp={emailOtp}
                onEmailOtpChange={setEmailOtp}
                phoneOtp={phoneOtp}
                onPhoneOtpChange={setPhoneOtp}
                maskedEmail={maskedEmail}
                maskedPhone={maskedPhone}
                demoEmailOtp={devEmailOtp}
                demoPhoneOtp={devPhoneOtp}
                resending={loading}
                onResend={sendRegisterOtps}
                onBack={() => {
                  setRegOtpStep(false);
                  setEmailOtp("");
                  setPhoneOtp("");
                  setDevEmailOtp(null);
                  setDevPhoneOtp(null);
                  setRegChallengeToken("");
                  setInfo(null);
                  setError(null);
                }}
              />
            )}

            <Button
              type="submit"
              loading={loading}
              size="lg"
              className="w-full bg-[#0F5C5E] hover:bg-[#0B4749]"
            >
              {mode === "login" ? (
                otpRequired ? (
                  <>
                    Verify Both OTPs &amp; Open School Profile <ArrowRight className="h-4 w-4" />
                  </>
                ) : (
                  <>
                    Sign In to School Portal <ArrowRight className="h-4 w-4" />
                  </>
                )
              ) : regOtpStep ? (
                <>
                  Verify OTPs &amp; Create School Profile <ArrowRight className="h-4 w-4" />
                </>
              ) : (
                <>
                  <Smartphone className="h-4 w-4" /> Send Email &amp; Mobile OTP
                </>
              )}
            </Button>
          </form>

          {mode === "login" && !otpRequired && (
            <div className="mt-5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/40 p-3">
              <div className="mb-2 flex items-center justify-between text-[11px]">
                <span className="font-semibold uppercase tracking-wider text-[var(--fg-muted)]">
                  Demo School Admin
                </span>
                <span className="font-mono text-[var(--fg-muted)]">Password@123</span>
              </div>
              <button
                type="button"
                disabled={loading}
                onClick={() => {
                  setEmail("admin@vidyacore.in");
                  setPassword("Password@123");
                  setPhone("9829011002");
                  submitSchoolLogin("admin@vidyacore.in", "Password@123", "9829011002", "");
                }}
                className="flex w-full cursor-pointer items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-left text-xs transition-colors hover:border-teal-500 hover:bg-teal-50/40 dark:hover:bg-teal-950/30"
              >
                <div>
                  <p className="font-bold text-[var(--fg)]">Sunita Deshmukh</p>
                  <p className="text-[11px] text-[var(--fg-muted)]">
                    admin@vidyacore.in · Institute Control &amp; School Profile
                  </p>
                </div>
                <ArrowRight className="h-4 w-4 shrink-0 text-teal-600" />
              </button>
            </div>
          )}

          <div className="mt-5 border-t border-[var(--border)] pt-4 text-center">
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1E3A8A] hover:underline dark:text-blue-400"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Student, Teacher &amp; Parent Login
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
