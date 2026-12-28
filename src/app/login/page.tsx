"use client";

import React, { useState } from "react";
import {
  GraduationCap,
  ShieldCheck,
  BookOpen,
  Users,
  UserCheck,
  ArrowRight,
  CheckCircle2,
  KeyRound,
  Smartphone,
  Plus,
  Trash2,
} from "lucide-react";
import { Button, Input } from "@/components/ui";
import {
  TeacherTrackSubjectPicker,
  TeachingSectionsMap,
} from "@/components/TeacherTrackSubjectPicker";

const DEMO_ROLES = [
  {
    label: "Student",
    name: "Aarav Sharma",
    email: "aarav@vidyacore.in",
    phone: "9829012345",
    desc: "JEE-2027 Alpha · Student Portal",
    icon: BookOpen,
    color: "hover:border-blue-500 hover:bg-blue-50/50 dark:hover:bg-blue-950/30",
  },
  {
    label: "Teacher",
    name: "Dr. Rajesh Verma",
    email: "physics@vidyacore.in",
    phone: "9829022001",
    desc: "Physics Faculty · Grading & Tests",
    icon: UserCheck,
    color: "hover:border-teal-500 hover:bg-teal-50/50 dark:hover:bg-teal-950/30",
  },
  {
    label: "Admin",
    name: "Sunita Deshmukh",
    email: "admin@vidyacore.in",
    phone: "9829011002",
    desc: "Institute Control · AIR & Reports",
    icon: ShieldCheck,
    color: "hover:border-amber-500 hover:bg-amber-50/50 dark:hover:bg-amber-950/30",
  },
  {
    label: "Parent",
    name: "Manoj Sharma",
    email: "parent.sharma@vidyacore.in",
    phone: "9829033001",
    desc: "Linked to Aarav & Diya Sharma",
    icon: Users,
    color: "hover:border-emerald-500 hover:bg-emerald-50/50 dark:hover:bg-emerald-950/30",
  },
];

export default function LoginPage() {
  const [mode, setMode] = useState<"login" | "register" | "forgot">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [fullName, setFullName] = useState("");
  const [role, setRole] = useState<"STUDENT" | "TEACHER" | "PARENT">("STUDENT");
  const [targetExam, setTargetExam] = useState("JEE_MAIN");
  const [medium, setMedium] = useState<"ENGLISH" | "HINDI">("ENGLISH");
  const [teachingSections, setTeachingSections] = useState<TeachingSectionsMap>({});
  const [childRows, setChildRows] = useState<
    Array<{
      studentName: string;
      studentId: string;
      relationship: string;
      verifying?: boolean;
      verifiedLabel?: string | null;
      verifyError?: string | null;
    }>
  >([{ studentName: "", studentId: "", relationship: "Parent" }]);
  const [resetToken, setResetToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [info, setInfo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const readJsonSafe = async (res: Response): Promise<Record<string, unknown>> => {
    const contentType = res.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      return (await res.json()) as Record<string, unknown>;
    }
    const text = await res.text().catch(() => "");
    return {
      error: text
        ? `Server returned an unexpected error (${res.status}). Check /api/health.`
        : `Request failed with status ${res.status}.`,
    };
  };

  const requestOtp = async (loginEmail: string, loginPass: string, loginPhone: string) => {
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/send-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: loginEmail.trim(),
          password: loginPass,
          phone: loginPhone.trim(),
        }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok) {
        setError(String(data.error || "Could not send OTP."));
        return;
      }
      setOtpSent(true);
      if (data.devOtp) {
        setOtp(String(data.devOtp));
        setInfo(`OTP sent to ${data.maskedPhone}. Demo OTP code: ${data.devOtp} (configure SMS_WEBHOOK_URL for live SMS).`);
      } else {
        setInfo(String(data.message || `6-digit OTP sent to ${data.maskedPhone}.`));
      }
    } catch {
      setError("Network error while sending OTP. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const verifyOtpAndLogin = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          email: email.trim(),
          password,
          phone: phone.trim(),
          otp: otp.trim(),
        }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok) {
        setError(String(data.error || "OTP verification failed."));
        return;
      }
      try {
        if (data.user) {
          sessionStorage.setItem("vc_user_cache", JSON.stringify(data.user));
        }
      } catch {}
      window.location.assign(String(data.redirectTo || "/student"));
    } catch {
      setError("Network error while verifying OTP. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const verifyChildRow = async (idx: number) => {
    const row = childRows[idx];
    if (!row || !row.studentName.trim() || !row.studentId.trim()) {
      setChildRows((prev) =>
        prev.map((r, i) =>
          i === idx
            ? { ...r, verifyError: "Enter both Student Name and Student ID / Roll Number.", verifiedLabel: null }
            : r
        )
      );
      return;
    }
    setChildRows((prev) =>
      prev.map((r, i) => (i === idx ? { ...r, verifying: true, verifyError: null, verifiedLabel: null } : r))
    );
    try {
      const res = await fetch("/api/auth/verify-student", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentName: row.studentName.trim(),
          studentId: row.studentId.trim(),
        }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok || !data.verified) {
        setChildRows((prev) =>
          prev.map((r, i) =>
            i === idx
              ? {
                  ...r,
                  verifying: false,
                  verifiedLabel: null,
                  verifyError: String(data.error || "Could not verify student."),
                }
              : r
          )
        );
        return;
      }
      const st = data.student as { fullName: string; rollNumber: string; batchName: string };
      setChildRows((prev) =>
        prev.map((r, i) =>
          i === idx
            ? {
                ...r,
                verifying: false,
                verifyError: null,
                verifiedLabel: `Verified: ${st.fullName} (${st.rollNumber} · ${st.batchName})`,
              }
            : r
        )
      );
    } catch {
      setChildRows((prev) =>
        prev.map((r, i) =>
          i === idx
            ? { ...r, verifying: false, verifyError: "Network error while verifying." }
            : r
        )
      );
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === "login") {
      if (!otpSent) {
        await requestOtp(email, password, phone);
      } else {
        await verifyOtpAndLogin();
      }
    } else if (mode === "register") {
      if (role === "TEACHER") {
        const hasAny = Object.values(teachingSections).some(
          (arr) => Array.isArray(arr) && arr.length > 0
        );
        if (!hasAny) {
          setError("Please select at least one class/exam section and one subject.");
          return;
        }
      }
      if (role === "PARENT") {
        const filled = childRows.filter((r) => r.studentName.trim() || r.studentId.trim());
        if (filled.length === 0) {
          setError("Please enter your child's Name and Student ID / Roll Number to link their account.");
          return;
        }
        for (let i = 0; i < filled.length; i++) {
          if (!filled[i].studentName.trim() || !filled[i].studentId.trim()) {
            setError(`Child #${i + 1}: Enter both Student Name and Student ID / Roll Number.`);
            return;
          }
        }
      }
      setError(null);
      setInfo(null);
      setLoading(true);
      try {
        const res = await fetch("/api/auth/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({
            fullName: fullName.trim(),
            email: email.trim(),
            password,
            phone: phone.trim(),
            role,
            targetExam,
            medium,
            ...(role === "TEACHER" ? { teachingSections } : {}),
            ...(role === "PARENT"
              ? {
                  children: childRows
                    .filter((r) => r.studentName.trim() && r.studentId.trim())
                    .map((r) => ({
                      studentName: r.studentName.trim(),
                      studentId: r.studentId.trim(),
                      relationship: r.relationship || "Parent",
                    })),
                }
              : {}),
          }),
        });
        const data = await readJsonSafe(res);
        if (!res.ok) {
          setError(String(data.error || "Registration failed"));
          return;
        }
        try {
          if (data.user) {
            sessionStorage.setItem("vc_user_cache", JSON.stringify(data.user));
          }
        } catch {}
        window.location.assign(String(data.redirectTo || "/student"));
      } catch {
        setError("Network error while creating account. Please try again.");
      } finally {
        setLoading(false);
      }
    } else {
      setError(null);
      setInfo(null);
      setLoading(true);
      try {
        if (!resetToken) {
          const res = await fetch("/api/auth/forgot-password", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: email.trim() }),
          });
          const data = await readJsonSafe(res);
          if (!res.ok) setError(String(data.error || "Could not generate reset code."));
          else if (data.devResetToken) {
            setResetToken(String(data.devResetToken));
            setInfo(`Reset code generated: ${data.devResetToken}. Enter a new password below.`);
          } else {
            setInfo(String(data.message || "If an account exists, a reset code was queued."));
          }
        } else {
          const res = await fetch("/api/auth/reset-password", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: email.trim(), resetToken, newPassword }),
          });
          const data = await readJsonSafe(res);
          if (!res.ok) setError(String(data.error || "Failed to reset password."));
          else {
            setInfo(String(data.message || "Password updated."));
            setMode("login");
            setResetToken("");
            setNewPassword("");
          }
        }
      } catch {
        setError("Network error while resetting password. Please try again.");
      } finally {
        setLoading(false);
      }
    }
  };

  return (
    <div className="grid min-h-screen bg-[var(--bg)] lg:grid-cols-12">
      {/* Left Hero Visual */}
      <div className="relative hidden flex-col justify-between overflow-hidden bg-[#0F2354] p-10 text-white lg:col-span-6 lg:flex">
        <img
          src="/images/hero-campus.jpg"
          alt="Modern Indian digital learning campus"
          className="absolute inset-0 h-full w-full object-cover opacity-35"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0A1638] via-[#0F2354]/70 to-[#0F2354]/50" />

        <div className="relative z-10 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 backdrop-blur-sm">
            <GraduationCap className="h-6 w-6 text-white" />
          </div>
          <div>
            <p className="font-display text-xl font-bold tracking-tight">VidyaCore</p>
            <p className="text-[11px] uppercase tracking-widest text-blue-200">
              Unified Academic Operating System
            </p>
          </div>
        </div>

        <div className="relative z-10 max-w-lg">
          <h1 className="font-display text-4xl font-bold leading-tight tracking-tight">
            One platform for teaching, CBT testing, digital grading &amp; rank mastery.
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-blue-100/90">
            Built for coaching institutes preparing students for JEE Main, JEE Advanced,
            NEET UG, and CBSE Classes 6–12 (English &amp; हिंदी माध्यम). Real-time sync across
            Student, Teacher, Admin, and Parent portals.
          </p>
          <div className="mt-8 grid grid-cols-2 gap-3 text-xs text-blue-100">
            {[
              "Mobile OTP Secured Login",
              "English & हिंदी माध्यम (10/12)",
              "Teacher Attendance Tracking",
              "Parent-Teacher Meetings",
            ].map((item) => (
              <div key={item} className="flex items-center gap-2 rounded-xl bg-white/10 px-3 py-2.5 backdrop-blur-xs">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-300" />
                <span>{item}</span>
              </div>
            ))}
          </div>
        </div>

        <p className="relative z-10 text-xs text-blue-200/70">
          Supabase PostgreSQL · Prisma ORM · Role-Based Access Control · Session 2026–27
        </p>
      </div>

      {/* Right Auth Column */}
      <div className="flex flex-col justify-center px-6 py-10 sm:px-12 lg:col-span-6 lg:px-16">
        <div className="mx-auto w-full max-w-md">
          <div className="mb-6 flex items-center gap-2.5 lg:hidden">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#1E3A8A] text-white">
              <GraduationCap className="h-5 w-5" />
            </div>
            <span className="font-display text-xl font-bold text-[var(--fg)]">VidyaCore</span>
          </div>

          <div className="mb-6">
            <h2 className="font-display text-2xl font-bold tracking-tight text-[var(--fg)]">
              {mode === "login"
                ? otpSent
                  ? "Verify Mobile OTP"
                  : "Sign in to your portal"
                : mode === "register"
                ? "Create an account"
                : "Reset password"}
            </h2>
            <p className="mt-1 text-sm text-[var(--fg-muted)]">
              {mode === "login"
                ? otpSent
                  ? "Enter the 6-digit verification code sent to your mobile number."
                  : "Email, password, and 10-digit mobile number (OTP verified) are required."
                : mode === "register"
                ? "Enroll as a student, teacher, or parent."
                : "Generate a one-time reset code to update your password."}
            </p>
          </div>

          {/* Mode tabs */}
          <div className="mb-5 flex rounded-xl bg-[var(--surface-muted)] p-1 text-xs font-semibold">
            {(["login", "register", "forgot"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setMode(m);
                  setOtpSent(false);
                  setOtp("");
                  setError(null);
                  setInfo(null);
                }}
                className={`flex-1 cursor-pointer rounded-lg py-2 capitalize transition-colors ${
                  mode === m
                    ? "bg-[var(--surface)] text-[var(--fg)] shadow-xs"
                    : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
                }`}
              >
                {m === "forgot" ? "Reset" : m === "register" ? "Register" : "Sign In"}
              </button>
            ))}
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

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "register" && (
              <>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[var(--fg)]">Full Name</label>
                  <Input required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="e.g. Priya Verma" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className={role === "STUDENT" ? "" : "col-span-2"}>
                    <label className="mb-1.5 block text-xs font-semibold text-[var(--fg)]">Role</label>
                    <select
                      value={role}
                      onChange={(e) => setRole(e.target.value as "STUDENT" | "TEACHER" | "PARENT")}
                      className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm"
                    >
                      <option value="STUDENT">Student</option>
                      <option value="TEACHER">Teacher</option>
                      <option value="PARENT">Parent</option>
                    </select>
                  </div>
                  {role === "STUDENT" && (
                    <>
                      <div>
                        <label className="mb-1.5 block text-xs font-semibold text-[var(--fg)]">Target Exam</label>
                        <select
                          value={targetExam}
                          onChange={(e) => setTargetExam(e.target.value)}
                          className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm"
                        >
                          <option value="JEE_MAIN">JEE Main</option>
                          <option value="JEE_ADVANCED">JEE Advanced</option>
                          <option value="NEET">NEET UG</option>
                          <option value="CBSE">CBSE 6–12</option>
                        </select>
                      </div>
                      <div className="col-span-2">
                        <label className="mb-1.5 block text-xs font-semibold text-[var(--fg)]">
                          Study Medium / अध्ययन माध्यम <span className="text-red-500">*</span>
                        </label>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => setMedium("ENGLISH")}
                            className={`cursor-pointer rounded-xl border px-3 py-2 text-xs font-semibold transition-all ${
                              medium === "ENGLISH"
                                ? "border-[#1E3A8A] bg-blue-50 text-[#1E3A8A] dark:border-blue-500 dark:bg-blue-950/50 dark:text-blue-200"
                                : "border-[var(--border)] text-[var(--fg-muted)]"
                            }`}
                          >
                            English Medium
                          </button>
                          <button
                            type="button"
                            onClick={() => setMedium("HINDI")}
                            className={`cursor-pointer rounded-xl border px-3 py-2 text-xs font-semibold transition-all ${
                              medium === "HINDI"
                                ? "border-orange-500 bg-orange-50 text-orange-800 dark:border-orange-500 dark:bg-orange-950/50 dark:text-orange-200"
                                : "border-[var(--border)] text-[var(--fg-muted)]"
                            }`}
                          >
                            हिंदी माध्यम (Hindi)
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                  {role === "TEACHER" && (
                    <div className="col-span-2">
                      <TeacherTrackSubjectPicker
                        value={teachingSections}
                        onChange={setTeachingSections}
                      />
                    </div>
                  )}
                  {role === "PARENT" && (
                    <div className="col-span-2 space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/35 p-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <label className="block text-xs font-semibold text-[var(--fg)]">
                            Verify Child / Student Account(s) <span className="text-red-500">*</span>
                          </label>
                          <p className="mt-0.5 text-[11px] text-[var(--fg-muted)]">
                            Enter your child&apos;s exact Name and Student ID / Roll Number (shown on their dashboard). You can add more than one child.
                          </p>
                        </div>
                      </div>

                      <div className="space-y-2.5">
                        {childRows.map((row, idx) => (
                          <div
                            key={idx}
                            className={`space-y-2 rounded-lg border p-2.5 ${
                              row.verifiedLabel
                                ? "border-emerald-300 bg-emerald-50/50 dark:border-emerald-800 dark:bg-emerald-950/20"
                                : row.verifyError
                                ? "border-red-300 bg-red-50/30 dark:border-red-900 dark:bg-red-950/15"
                                : "border-[var(--border)] bg-[var(--surface)]"
                            }`}
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-[11px] font-bold text-[var(--fg-muted)]">
                                Child #{idx + 1}
                              </span>
                              {childRows.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setChildRows((prev) => prev.filter((_, i) => i !== idx))
                                  }
                                  className="cursor-pointer rounded p-1 text-red-500 hover:bg-red-50"
                                  title="Remove child"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                              <Input
                                value={row.studentName}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setChildRows((prev) =>
                                    prev.map((r, i) =>
                                      i === idx
                                        ? { ...r, studentName: val, verifiedLabel: null, verifyError: null }
                                        : r
                                    )
                                  );
                                }}
                                placeholder="Student Name (e.g. Aarav Sharma)"
                                className="h-9 bg-[var(--surface)] text-xs"
                                required
                              />
                              <Input
                                value={row.studentId}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setChildRows((prev) =>
                                    prev.map((r, i) =>
                                      i === idx
                                        ? { ...r, studentId: val, verifiedLabel: null, verifyError: null }
                                        : r
                                    )
                                  );
                                }}
                                placeholder="Student ID (e.g. VC27-1001)"
                                className="h-9 bg-[var(--surface)] font-mono text-xs"
                                required
                              />
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <select
                                value={row.relationship}
                                onChange={(e) =>
                                  setChildRows((prev) =>
                                    prev.map((r, i) =>
                                      i === idx ? { ...r, relationship: e.target.value } : r
                                    )
                                  )
                                }
                                className="h-8 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-[11px] font-medium"
                              >
                                <option value="Parent">Parent</option>
                                <option value="Father">Father</option>
                                <option value="Mother">Mother</option>
                                <option value="Guardian">Guardian</option>
                              </select>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={row.verifying}
                                onClick={() => verifyChildRow(idx)}
                                className="h-8 text-[11px]"
                              >
                                {row.verifying ? "Verifying…" : row.verifiedLabel ? "Re-verify" : "Verify Child"}
                              </Button>
                            </div>
                            {row.verifiedLabel && (
                              <p className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" /> {row.verifiedLabel}
                              </p>
                            )}
                            {row.verifyError && (
                              <p className="text-[11px] font-semibold text-red-600 dark:text-red-400">
                                {row.verifyError}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>

                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          setChildRows((prev) => [
                            ...prev,
                            { studentName: "", studentId: "", relationship: "Parent" },
                          ])
                        }
                        className="w-full text-xs"
                      >
                        <Plus className="h-3.5 w-3.5" /> Add Another Child
                      </Button>
                    </div>
                  )}
                </div>
              </>
            )}

            {!(mode === "login" && otpSent) && (
              <>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[var(--fg)]">Email Address</label>
                  <Input
                    type="email"
                    required
                    autoComplete="email"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@vidyacore.in"
                  />
                </div>

                {mode !== "forgot" && (
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-[var(--fg)]">
                      Mobile Number (+91) <span className="text-red-500">*</span>
                    </label>
                    <div className="relative">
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
                  </div>
                )}

                {mode !== "forgot" && (
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-[var(--fg)]">Password</label>
                    <Input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                    />
                  </div>
                )}
              </>
            )}

            {mode === "login" && otpSent && (
              <div className="space-y-3">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[var(--fg)]">
                    6-Digit OTP Verification Code <span className="text-red-500">*</span>
                  </label>
                  <Input
                    type="text"
                    required
                    inputMode="numeric"
                    maxLength={6}
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    placeholder="000000"
                    className="text-center font-mono text-xl font-bold tracking-[0.4em]"
                  />
                </div>
                <div className="flex items-center justify-between text-xs">
                  <button
                    type="button"
                    onClick={() => { setOtpSent(false); setOtp(""); setInfo(null); }}
                    className="cursor-pointer font-medium text-[var(--fg-muted)] hover:underline"
                  >
                    ← Change details
                  </button>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => requestOtp(email, password, phone)}
                    className="cursor-pointer font-semibold text-blue-600 hover:underline"
                  >
                    Resend OTP
                  </button>
                </div>
              </div>
            )}

            {mode === "forgot" && resetToken && (
              <>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[var(--fg)]">Reset Code</label>
                  <Input value={resetToken} onChange={(e) => setResetToken(e.target.value)} />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[var(--fg)]">New Password</label>
                  <Input type="password" required value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="Minimum 6 characters" />
                </div>
              </>
            )}

            <Button type="submit" loading={loading} size="lg" className="w-full">
              {mode === "login" ? (
                otpSent ? (
                  <>Verify OTP &amp; Sign In <ArrowRight className="h-4 w-4" /></>
                ) : (
                  <><Smartphone className="h-4 w-4" /> Send OTP to Mobile</>
                )
              ) : mode === "register" ? (
                "Create Account"
              ) : resetToken ? (
                <><KeyRound className="h-4 w-4" /> Update Password</>
              ) : (
                "Generate Reset Code"
              )}
            </Button>
          </form>

          {mode === "login" && !otpSent && (
            <div className="mt-8 border-t border-[var(--border)] pt-6">
              <div className="mb-3 flex items-center justify-between">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--fg-muted)]">
                  Quick Access · Seeded Accounts
                </p>
                <span className="font-mono text-[10px] text-[var(--fg-muted)]">Password@123</span>
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {DEMO_ROLES.map((d) => {
                  const Icon = d.icon;
                  return (
                    <button
                      key={d.email}
                      type="button"
                      disabled={loading}
                      onClick={() => {
                        setEmail(d.email);
                        setPassword("Password@123");
                        setPhone(d.phone);
                        requestOtp(d.email, "Password@123", d.phone);
                      }}
                      className={`group flex cursor-pointer items-start gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 text-left transition-all ${d.color}`}
                    >
                      <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--surface-muted)] text-[var(--fg)]">
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[var(--fg)]">{d.label}</p>
                        <p className="truncate text-[11px] font-medium text-[var(--fg-muted)]">{d.name}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
