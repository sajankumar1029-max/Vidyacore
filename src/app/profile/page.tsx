"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Camera,
  CheckCircle2,
  LogOut,
  Mail,
  Save,
  ShieldCheck,
  Smartphone,
  Upload,
  User as UserIcon,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useLang } from "@/components/LanguageContext";
import { Badge, Button, Card, Input, LoadingState, PageHeader } from "@/components/ui";
import { localizeRole } from "@/lib/i18n";

interface ProfileUser {
  id: string;
  fullName: string;
  email: string;
  role: string;
  phone?: string | null;
  state?: string | null;
  avatarUrl?: string | null;
  instituteName: string;
  medium?: string;
  emailVerified?: boolean;
  phoneVerified?: boolean;
}

function ProfileInner() {
  const router = useRouter();
  const { lang, t } = useLang();
  const [user, setUser] = useState<ProfileUser | null>(null);
  const [loading, setLoading] = useState(true);

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [originalPhoneDigits, setOriginalPhoneDigits] = useState("");
  const [stateVal, setStateVal] = useState("");
  const [saving, setSaving] = useState(false);

  // Mobile change OTP verification state
  const [phoneOtpStep, setPhoneOtpStep] = useState(false);
  const [phoneChallengeToken, setPhoneChallengeToken] = useState("");
  const [phoneOtp, setPhoneOtp] = useState("");
  const [maskedPhone, setMaskedPhone] = useState("");
  const [devPhoneOtp, setDevPhoneOtp] = useState<string | null>(null);
  const [sendingOtp, setSendingOtp] = useState(false);

  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((d) => {
        if (d.user) {
          setUser(d.user);
          setFullName(d.user.fullName || "");
          const digits = d.user.phone
            ? String(d.user.phone).replace(/^\+91/, "").replace(/\D/g, "").slice(-10)
            : "";
          setPhone(digits);
          setOriginalPhoneDigits(digits);
          setStateVal(d.user.state || "");
        }
      })
      .finally(() => setLoading(false));
  }, []);

  const syncUserGlobally = (next: ProfileUser) => {
    setUser(next);
    try {
      sessionStorage.setItem("vc_user_cache", JSON.stringify(next));
      window.dispatchEvent(new CustomEvent("vc-user-updated", { detail: next }));
    } catch {}
  };

  const phoneDigits = phone.replace(/\D/g, "");
  const phoneChanged = phoneDigits !== originalPhoneDigits;

  const sendPhoneChangeOtp = async () => {
    setMsg(null);
    setErr(null);
    if (phoneDigits.length !== 10) {
      setErr(
        t(
          "Please enter a valid 10-digit mobile number.",
          "कृपया सही 10 अंकों का मोबाइल नंबर लिखें।"
        )
      );
      return;
    }
    setSendingOtp(true);
    try {
      const res = await fetch("/api/auth/send-verification-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          purpose: "CHANGE_PHONE",
          phone: phoneDigits,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErr(String(d.error || t("Could not send mobile OTP.", "मोबाइल OTP नहीं भेजा जा सका।")));
        return;
      }
      setPhoneChallengeToken(String(d.challengeToken || ""));
      setMaskedPhone(String(d.maskedPhone || phoneDigits));
      const dOtp = d.devPhoneOtp ? String(d.devPhoneOtp) : null;
      setDevPhoneOtp(dOtp);
      setPhoneOtp(dOtp || "");
      setPhoneOtpStep(true);
      setMsg(
        String(
          d.message ||
            t(
              `6-digit OTP sent to ${d.maskedPhone}.`,
              `6 अंकों का OTP ${d.maskedPhone} पर भेजा गया है।`
            )
        )
      );
    } catch {
      setErr(t("Network error while sending OTP.", "OTP भेजते समय नेटवर्क त्रुटि।"));
    } finally {
      setSendingOtp(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setErr(null);
    if (!fullName.trim() || fullName.trim().length < 2) {
      setErr(t("Please enter your full name.", "कृपया अपना पूरा नाम लिखें।"));
      return;
    }
    if (phoneDigits.length !== 10) {
      setErr(
        t(
          "Please enter a valid 10-digit mobile number.",
          "कृपया सही 10 अंकों का मोबाइल नंबर लिखें।"
        )
      );
      return;
    }

    if (phoneChanged && !phoneOtpStep) {
      await sendPhoneChangeOtp();
      return;
    }

    if (phoneChanged && !/^\d{6}$/.test(phoneOtp.trim())) {
      setErr(
        t(
          "Please enter the 6-digit Mobile OTP to verify your new number.",
          "नया नंबर सत्यापित करने के लिए 6 अंकों का मोबाइल OTP दर्ज करें।"
        )
      );
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: fullName.trim(),
          phone: phoneDigits,
          ...(phoneChanged
            ? { phoneVerificationToken: phoneChallengeToken, phoneOtp: phoneOtp.trim() }
            : {}),
          state: stateVal.trim() || undefined,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErr(String(d.error || t("Could not update profile.", "प्रोफ़ाइल अपडेट नहीं हुई।")));
        return;
      }
      if (d.user) {
        syncUserGlobally(d.user);
        const savedDigits = d.user.phone
          ? String(d.user.phone).replace(/^\+91/, "").replace(/\D/g, "").slice(-10)
          : phoneDigits;
        setOriginalPhoneDigits(savedDigits);
        setPhone(savedDigits);
      }
      setPhoneOtpStep(false);
      setPhoneChallengeToken("");
      setPhoneOtp("");
      setDevPhoneOtp(null);
      setMsg(
        phoneChanged
          ? t(
              "Mobile number verified & profile updated! This device is trusted for your new number.",
              "मोबाइल नंबर सत्यापित हो गया और प्रोफ़ाइल अपडेट हो गई!"
            )
          : t("Profile updated!", "प्रोफ़ाइल अपडेट हो गई!")
      );
    } catch {
      setErr(t("Network error while saving profile.", "सहेजते समय नेटवर्क त्रुटि।"));
    } finally {
      setSaving(false);
    }
  };

  const handleUploadPhoto = async () => {
    if (!avatarFile || !user) return;
    setUploading(true);
    setMsg(null);
    setErr(null);
    try {
      const fd = new FormData();
      fd.append("file", avatarFile);
      const res = await fetch("/api/profile/avatar", { method: "POST", body: fd });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.avatarUrl) {
        setErr(String(d.error || t("Photo upload failed.", "फ़ोटो अपलोड विफल रहा।")));
        return;
      }
      syncUserGlobally({ ...user, avatarUrl: d.avatarUrl });
      setAvatarFile(null);
      setAvatarPreview(null);
      setMsg(t("Profile picture updated!", "प्रोफ़ाइल फ़ोटो अपडेट हो गई!"));
    } catch {
      setErr(t("Network error while uploading photo.", "फ़ोटो अपलोड में नेटवर्क त्रुटि।"));
    } finally {
      setUploading(false);
    }
  };

  const handleLogout = async () => {
    try {
      sessionStorage.removeItem("vc_user_cache");
    } catch {}
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
  };

  if (loading || !user) {
    return <LoadingState label={t("Loading profile…", "प्रोफ़ाइल लोड हो रही है…")} />;
  }

  const initials = user.fullName
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <>
      <PageHeader
        title={t("My Profile", "मेरी प्रोफ़ाइल")}
        description={t(
          "Edit your profile details, upload your profile picture, verify & update your mobile number, or sign out.",
          "अपनी प्रोफ़ाइल बदलें, फ़ोटो अपलोड करें, मोबाइल नंबर सत्यापित कर बदलें या लॉग आउट करें।"
        )}
      />

      {msg && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" /> {msg}
        </div>
      )}
      {err && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          {err}
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Profile Picture Card */}
        <Card className="p-6 lg:col-span-4">
          <div className="flex flex-col items-center gap-4 text-center">
            <div className="relative">
              {avatarPreview || user.avatarUrl ? (
                <img
                  src={avatarPreview || user.avatarUrl || ""}
                  alt={user.fullName}
                  className="h-28 w-28 rounded-2xl border-2 border-[#1E3A8A] object-cover shadow-md"
                />
              ) : (
                <div className="flex h-28 w-28 items-center justify-center rounded-2xl bg-[#1E3A8A] text-3xl font-bold text-white shadow-md">
                  {initials}
                </div>
              )}
            </div>

            <div>
              <p className="font-display text-lg font-bold text-[var(--fg)]">{user.fullName}</p>
              <div className="mt-1 flex flex-wrap items-center justify-center gap-1.5">
                <Badge variant="cobalt">{localizeRole(user.role, lang)}</Badge>
                {user.emailVerified && user.phoneVerified && (
                  <Badge variant="emerald">
                    <ShieldCheck className="h-3 w-3" /> {t("Verified", "सत्यापित")}
                  </Badge>
                )}
              </div>
              <p className="mt-1.5 text-xs text-[var(--fg-muted)]">{user.instituteName}</p>
            </div>

            <label className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] px-4 py-2.5 text-xs font-semibold text-[var(--fg)] transition-colors hover:bg-slate-200 dark:hover:bg-slate-700">
              <Camera className="h-4 w-4" />
              <span>
                {avatarFile
                  ? t("Change Selected Photo", "चुनी गई फ़ोटो बदलें")
                  : t("Upload Profile Picture", "प्रोफ़ाइल फ़ोटो अपलोड करें")}
              </span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0] || null;
                  setAvatarFile(f);
                  setErr(null);
                  setMsg(null);
                  if (f) {
                    setAvatarPreview(URL.createObjectURL(f));
                  }
                }}
              />
            </label>

            {avatarFile && (
              <Button type="button" loading={uploading} onClick={handleUploadPhoto} className="w-full">
                <Upload className="h-4 w-4" /> {t("Save Profile Picture", "फ़ोटो सहेजें")}
              </Button>
            )}
            <p className="text-[11px] text-[var(--fg-muted)]">
              {t("JPG, PNG or WEBP · Max 5 MB", "JPG, PNG या WEBP · अधिकतम 5 MB")}
            </p>
          </div>
        </Card>

        {/* Edit Profile Form */}
        <Card className="p-6 lg:col-span-8">
          <div className="mb-4 flex items-center gap-2">
            <UserIcon className="h-4.5 w-4.5 text-[#1E3A8A] dark:text-blue-400" />
            <h2 className="text-base font-bold text-[var(--fg)]">
              {t("Edit Profile", "प्रोफ़ाइल संपादित करें")}
            </h2>
          </div>

          <form onSubmit={handleSaveProfile} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[var(--fg)]">
                  {t("Full Name", "पूरा नाम")} <span className="text-red-500">*</span>
                </label>
                <Input
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Your full name"
                />
              </div>

              <div>
                <label className="mb-1.5 flex items-center justify-between text-xs font-semibold text-[var(--fg)]">
                  <span>
                    <Smartphone className="mr-1 inline h-3.5 w-3.5 text-[#1E3A8A] dark:text-blue-400" />
                    {t("Change Mobile Number (+91)", "मोबाइल नंबर बदलें (+91)")}{" "}
                    <span className="text-red-500">*</span>
                  </span>
                  {!phoneChanged && user.phoneVerified && (
                    <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 className="h-3 w-3" /> {t("Verified", "सत्यापित")}
                    </span>
                  )}
                </label>
                <Input
                  required
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  value={phone}
                  onChange={(e) => {
                    const next = e.target.value.replace(/\D/g, "").slice(0, 10);
                    setPhone(next);
                    setPhoneOtpStep(false);
                    setPhoneOtp("");
                    setPhoneChallengeToken("");
                  }}
                  placeholder="9876543210"
                  className="font-mono font-semibold"
                />
                <p className="mt-1 text-[10px] text-[var(--fg-muted)]">
                  {phoneChanged
                    ? t(
                        "OTP verification is required to save a new mobile number.",
                        "नया मोबाइल नंबर सहेजने के लिए OTP सत्यापन अनिवार्य है।"
                      )
                    : t(
                        "Used for new-device OTP verification and result/attendance alerts.",
                        "नए डिवाइस OTP सत्यापन और परिणाम/उपस्थिति सूचनाओं के लिए उपयोग होता है।"
                      )}
                </p>
              </div>
            </div>

            {phoneChanged && phoneOtpStep && (
              <div className="space-y-2 rounded-xl border border-blue-200 bg-blue-50/60 p-3.5 dark:border-blue-900/60 dark:bg-blue-950/25">
                <p className="text-xs font-bold text-[#1E3A8A] dark:text-blue-200">
                  {t(
                    `Verify New Mobile Number (${maskedPhone})`,
                    `नया मोबाइल नंबर सत्यापित करें (${maskedPhone})`
                  )}
                  {devPhoneOtp ? ` · Demo OTP: ${devPhoneOtp}` : ""}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    type="text"
                    required
                    inputMode="numeric"
                    maxLength={6}
                    value={phoneOtp}
                    onChange={(e) => setPhoneOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    placeholder="000000"
                    className="max-w-[180px] bg-white text-center font-mono text-lg font-bold tracking-[0.35em] dark:bg-slate-900"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    loading={sendingOtp}
                    onClick={sendPhoneChangeOtp}
                  >
                    {t("Resend OTP", "OTP फिर भेजें")}
                  </Button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 flex items-center justify-between text-xs font-semibold text-[var(--fg)]">
                  <span>
                    <Mail className="mr-1 inline h-3.5 w-3.5 text-[#1E3A8A] dark:text-blue-400" />
                    {t("Email Address (Read-only)", "ईमेल पता")}
                  </span>
                  {user.emailVerified && (
                    <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 className="h-3 w-3" /> {t("Verified", "सत्यापित")}
                    </span>
                  )}
                </label>
                <Input value={user.email} disabled className="opacity-70" />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[var(--fg)]">
                  {t("State", "राज्य")}
                </label>
                <Input
                  value={stateVal}
                  onChange={(e) => setStateVal(e.target.value)}
                  placeholder="e.g. Rajasthan"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-4">
              <Button
                type="button"
                variant="outline"
                onClick={handleLogout}
                className="text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30"
              >
                <LogOut className="h-4 w-4" /> {t("Logout from Account", "खाते से लॉग आउट करें")}
              </Button>
              <Button type="submit" loading={saving || sendingOtp}>
                <Save className="h-4 w-4" />{" "}
                {phoneChanged && !phoneOtpStep
                  ? t("Send OTP to Verify New Number", "नया नंबर सत्यापित करने के लिए OTP भेजें")
                  : phoneChanged && phoneOtpStep
                  ? t("Verify OTP & Save Profile", "OTP सत्यापित करें और सहेजें")
                  : t("Save Profile Changes", "प्रोफ़ाइल सहेजें")}
              </Button>
            </div>
          </form>
        </Card>
      </div>
    </>
  );
}

export default function ProfilePage() {
  return (
    <AppShell>
      <ProfileInner />
    </AppShell>
  );
}
