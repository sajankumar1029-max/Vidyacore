"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  GraduationCap,
  ShieldCheck,
  Users,
  ArrowRight,
  CheckCircle2,
  Smartphone,
  Plus,
  Trash2,
  Building2,
} from "lucide-react";
import { Button, Input } from "@/components/ui";
import { DualOtpVerifyPanel } from "@/components/DualOtpVerifyPanel";
import {
  TeacherTrackSubjectPicker,
  TeachingSectionsMap,
} from "@/components/TeacherTrackSubjectPicker";
import { TeacherMedium } from "@/lib/exam-tracks";

interface PublicSchool {
  id: string;
  name: string;
  code: string;
  city: string | null;
  state: string | null;
}

export default function LoginPage() {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [otpRequired, setOtpRequired] = useState(false);
  const [regOtpStep, setRegOtpStep] = useState(false);
  const [emailOtp, setEmailOtp] = useState("");
  const [phoneOtp, setPhoneOtp] = useState("");
  const [maskedEmail, setMaskedEmail] = useState("");
  const [maskedPhone, setMaskedPhone] = useState("");
  const [devEmailOtp, setDevEmailOtp] = useState<string | null>(null);
  const [devPhoneOtp, setDevPhoneOtp] = useState<string | null>(null);
  const [regChallengeToken, setRegChallengeToken] = useState("");
  const [fullName, setFullName] = useState("");
  const [role, setRole] = useState<"STUDENT" | "TEACHER" | "PARENT">("STUDENT");
  const [targetExam, setTargetExam] = useState("JEE_MAIN");
  const [medium, setMedium] = useState<"ENGLISH" | "HINDI">("ENGLISH");
  // Student school/institute selection
  const [publicSchools, setPublicSchools] = useState<PublicSchool[]>([]);
  const [selectedSchoolId, setSelectedSchoolId] = useState("");
  const [customSchoolName, setCustomSchoolName] = useState("");
  // Teacher registration fields
  const [teachingSections, setTeachingSections] = useState<TeachingSectionsMap>({});
  const [teachingMedium, setTeachingMedium] = useState<TeacherMedium>("ENGLISH");
  const [qualification, setQualification] = useState("");
  const [experienceYrs, setExperienceYrs] = useState("");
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
  const [info, setInfo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetch("/api/schools/public")
      .then((r) => (r.ok ? r.json() : { schools: [] }))
      .then((d) => {
        const list = Array.isArray(d.schools) ? (d.schools as PublicSchool[]) : [];
        setPublicSchools(list);
        if (list.length === 0) setSelectedSchoolId("__OTHER__");
      })
      .catch(() => setSelectedSchoolId("__OTHER__"));
  }, []);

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
          `6-digit OTPs sent to ${data.maskedEmail || "your email"} and ${data.maskedPhone || "your mobile"}.`
      )
    );
  };

  const resendLoginOtps = async (loginEmail: string, loginPass: string, loginPhone: string) => {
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
        setError(String(data.error || "Could not send OTPs."));
        return;
      }
      applyOtpResponse(data, false);
    } catch {
      setError("Network error while sending OTPs. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const submitLogin = async (
    loginEmail: string,
    loginPass: string,
    loginPhone: string,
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
          email: loginEmail.trim(),
          password: loginPass,
          phone: loginPhone.trim(),
          ...(eOtp ? { emailOtp: eOtp.trim() } : {}),
          ...(pOtp ? { phoneOtp: pOtp.trim() } : {}),
        }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok) {
        setError(String(data.error || "Sign in failed. Please check your details."));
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
      window.location.assign(String(data.redirectTo || "/student"));
    } catch {
      setError("Network error while signing in. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const sendRegisterOtps = async () => {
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
      setError("Network error while sending verification OTPs. Please try again.");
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
      if (!otpRequired) {
        await submitLogin(email, password, phone);
      } else {
        await submitLogin(email, password, phone, emailOtp, phoneOtp);
      }
    } else if (mode === "register") {
      if (!regOtpStep) {
        if (role === "STUDENT") {
          const pickedSchool = selectedSchoolId && selectedSchoolId !== "__OTHER__";
          if (!pickedSchool && customSchoolName.trim().length < 2) {
            setError("Please select or enter your School / Institute Name.");
            return;
          }
        }
        if (role === "TEACHER") {
          const hasAnySubject = Object.values(teachingSections).some(
            (arr) => Array.isArray(arr) && arr.length > 0
          );
          if (!hasAnySubject) {
            setError("Please select at least one class/exam section and subject you teach.");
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
        await sendRegisterOtps();
        return;
      }

      if (!/^\d{6}$/.test(emailOtp.trim()) || !/^\d{6}$/.test(phoneOtp.trim())) {
        setError("Please enter both 6-digit OTPs (Email OTP and Mobile OTP).");
        return;
      }

      setError(null);
      setInfo(null);
      setLoading(true);
      try {
        const pickedSchoolObj = publicSchools.find((s) => s.id === selectedSchoolId);
        const res = await fetch("/api/auth/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({
            fullName: fullName.trim(),
            email: email.trim(),
            password,
            phone: phone.trim(),
            verificationToken: regChallengeToken,
            emailOtp: emailOtp.trim(),
            phoneOtp: phoneOtp.trim(),
            role,
            targetExam,
            medium,
            ...(role === "STUDENT"
              ? {
                  instituteId: selectedSchoolId && selectedSchoolId !== "__OTHER__" ? selectedSchoolId : undefined,
                  schoolName:
                    selectedSchoolId && selectedSchoolId !== "__OTHER__"
                      ? pickedSchoolObj?.name || undefined
                      : customSchoolName.trim(),
                }
              : {}),
            ...(role === "TEACHER"
              ? {
                  teachingSections,
                  teachingMedium,
                  qualification: qualification.trim() || undefined,
                  experienceYrs: experienceYrs ? Number(experienceYrs) : 0,
                }
              : {}),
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
        if (data.pendingApproval) {
          setRegOtpStep(false);
          setRegChallengeToken("");
          setEmailOtp("");
          setPhoneOtp("");
          setDevEmailOtp(null);
          setDevPhoneOtp(null);
          setMode("login");
          setInfo(
            String(
              data.message ||
                "Your Teacher registration has been submitted and is awaiting Super Admin approval."
            )
          );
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
              "Email & Mobile Verified Accounts",
              "OTP Only on 1st Login (New Device)",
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
                ? otpRequired
                  ? "Verify New Device"
                  : "Sign in to your portal"
                : regOtpStep
                ? "Verify Email & Mobile"
                : "Create an account"}
            </h2>
            <p className="mt-1 text-sm text-[var(--fg-muted)]">
              {mode === "login"
                ? otpRequired
                  ? "1st login on this device — verify both Email and Mobile OTP once."
                  : "Sign in directly with email, mobile number & password. OTP is asked only on a new device."
                : regOtpStep
                ? "Enter both 6-digit OTP codes sent to your Email and Mobile Number."
                : "Enroll as a student, teacher (Super Admin approval required), or parent."}
            </p>
          </div>

          {/* Mode tabs */}
          <div className="mb-5 flex rounded-xl bg-[var(--surface-muted)] p-1 text-xs font-semibold">
            {(["login", "register"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setMode(m);
                  setOtpRequired(false);
                  setRegOtpStep(false);
                  setEmailOtp("");
                  setPhoneOtp("");
                  setDevEmailOtp(null);
                  setDevPhoneOtp(null);
                  setRegChallengeToken("");
                  setError(null);
                  setInfo(null);
                }}
                className={`flex-1 cursor-pointer rounded-lg py-2 capitalize transition-colors ${
                  mode === m
                    ? "bg-[var(--surface)] text-[var(--fg)] shadow-xs"
                    : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
                }`}
              >
                {m === "register" ? "Register" : "Sign In"}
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
            {mode === "register" && !regOtpStep && (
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
                      <option value="TEACHER">Teacher (Requires Super Admin Approval)</option>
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
                      <div className="col-span-2 space-y-2">
                        <label className="block text-xs font-semibold text-[var(--fg)]">
                          School / Institute Name <span className="text-red-500">*</span>
                        </label>
                        {publicSchools.length > 0 && (
                          <select
                            required
                            value={selectedSchoolId}
                            onChange={(e) => {
                              setSelectedSchoolId(e.target.value);
                              if (e.target.value !== "__OTHER__") {
                                setCustomSchoolName("");
                              }
                            }}
                            className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm"
                          >
                            <option value="">Select your school / institute…</option>
                            {publicSchools.map((sc) => (
                              <option key={sc.id} value={sc.id}>
                                {sc.name}
                                {sc.city ? ` (${sc.city})` : ""}
                              </option>
                            ))}
                            <option value="__OTHER__">Other / My school is not listed</option>
                          </select>
                        )}
                        {(publicSchools.length === 0 || selectedSchoolId === "__OTHER__") && (
                          <Input
                            required
                            value={customSchoolName}
                            onChange={(e) => setCustomSchoolName(e.target.value)}
                            placeholder="Enter your School / Institute Name"
                          />
                        )}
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
                    <div className="col-span-2 space-y-3 rounded-xl border border-amber-200 bg-amber-50/40 p-3 dark:border-amber-900/60 dark:bg-amber-950/20">
                      <p className="flex items-start gap-1.5 text-[11px] font-medium text-amber-800 dark:text-amber-200">
                        <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>
                          Your account will be activated after <strong>Super Admin approval</strong>. Select the classes, subjects, and medium you teach below.
                        </span>
                      </p>
                      <TeacherTrackSubjectPicker
                        compact
                        value={teachingSections}
                        onChange={setTeachingSections}
                        medium={teachingMedium}
                        onMediumChange={setTeachingMedium}
                      />
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <Input
                          value={qualification}
                          onChange={(e) => setQualification(e.target.value)}
                          placeholder="Qualification (e.g. M.Sc. Physics)"
                          className="h-9 bg-[var(--surface)] text-xs"
                        />
                        <Input
                          type="number"
                          min={0}
                          max={60}
                          value={experienceYrs}
                          onChange={(e) => setExperienceYrs(e.target.value)}
                          placeholder="Experience (years, optional)"
                          className="h-9 bg-[var(--surface)] text-xs"
                        />
                      </div>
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

            {!(mode === "login" && otpRequired) && !(mode === "register" && regOtpStep) && (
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
                    placeholder="you@example.com"
                  />
                </div>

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
                onResend={() => resendLoginOtps(email, password, phone)}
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
                title="Verify Email & Mobile to Activate Account"
                subtitle="Both Email OTP and Mobile OTP are mandatory for every account."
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

            <Button type="submit" loading={loading} size="lg" className="w-full">
              {mode === "login" ? (
                otpRequired ? (
                  <>Verify Both OTPs &amp; Sign In <ArrowRight className="h-4 w-4" /></>
                ) : (
                  <>Sign In <ArrowRight className="h-4 w-4" /></>
                )
              ) : regOtpStep ? (
                <>Verify OTPs &amp; Create Account <ArrowRight className="h-4 w-4" /></>
              ) : (
                <><Smartphone className="h-4 w-4" /> Send Email &amp; Mobile OTP</>
              )}
            </Button>
          </form>

          {/* Dedicated School / Institute Login & Registration Option */}
          <div className="mt-6 space-y-2 border-t border-[var(--border)] pt-5">
            <Link
              href="/school/login"
              className="flex items-center justify-between gap-3 rounded-xl border border-teal-200 bg-teal-50/70 px-4 py-3 text-left transition-colors hover:border-teal-400 hover:bg-teal-50 dark:border-teal-900/60 dark:bg-teal-950/30 dark:hover:bg-teal-950/50"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#0F5C5E] text-white">
                  <Building2 className="h-4.5 w-4.5" />
                </div>
                <div>
                  <p className="text-xs font-bold text-teal-950 dark:text-teal-100">
                    School / Institute Login
                  </p>
                  <p className="text-[11px] text-teal-800/80 dark:text-teal-300/80">
                    Class-wise students, attendance &amp; fee collection portal
                  </p>
                </div>
              </div>
              <ArrowRight className="h-4 w-4 shrink-0 text-teal-700 dark:text-teal-300" />
            </Link>
            <p className="text-center text-[11px] text-[var(--fg-muted)]">
              New school or coaching institute?{" "}
              <Link
                href="/school/login?mode=register"
                className="font-semibold text-[#0F5C5E] hover:underline dark:text-teal-400"
              >
                Register your school →
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
