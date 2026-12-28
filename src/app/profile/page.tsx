"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Camera,
  CheckCircle2,
  LogOut,
  Save,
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
}

function ProfileInner() {
  const router = useRouter();
  const { lang, t } = useLang();
  const [user, setUser] = useState<ProfileUser | null>(null);
  const [loading, setLoading] = useState(true);

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [stateVal, setStateVal] = useState("");
  const [saving, setSaving] = useState(false);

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
          setPhone(
            d.user.phone
              ? String(d.user.phone).replace(/^\+91/, "").replace(/\D/g, "").slice(-10)
              : ""
          );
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

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setErr(null);
    if (!fullName.trim() || fullName.trim().length < 2) {
      setErr(t("Please enter your full name.", "कृपया अपना पूरा नाम लिखें।"));
      return;
    }
    const digits = phone.replace(/\D/g, "");
    if (digits.length !== 10) {
      setErr(
        t(
          "Please enter a valid 10-digit mobile number.",
          "कृपया सही 10 अंकों का मोबाइल नंबर लिखें।"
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
          phone: digits,
          state: stateVal.trim() || undefined,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErr(String(d.error || t("Could not update profile.", "प्रोफ़ाइल अपडेट नहीं हुई।")));
        return;
      }
      if (d.user) syncUserGlobally(d.user);
      setMsg(t("Profile & mobile number updated!", "प्रोफ़ाइल और मोबाइल नंबर अपडेट हो गए!"));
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
        title={t("Profile & Account Settings", "प्रोफ़ाइल एवं खाता सेटिंग्स")}
        description={t(
          "Edit your profile details, update your profile picture, change your mobile number, or sign out.",
          "अपनी प्रोफ़ाइल बदलें, फ़ोटो अपडेट करें, मोबाइल नंबर बदलें या लॉग आउट करें।"
        )}
        actions={
          <Button variant="danger" size="sm" onClick={handleLogout}>
            <LogOut className="h-4 w-4" /> {t("Logout", "लॉग आउट")}
          </Button>
        }
      />

      {msg && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" /> {msg}
        </div>
      )}
      {err && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
          {err}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Profile Picture Card */}
        <Card className="flex flex-col items-center p-6 text-center lg:col-span-4">
          {avatarPreview || user.avatarUrl ? (
            <img
              src={avatarPreview || user.avatarUrl || ""}
              alt={user.fullName}
              className="h-32 w-32 rounded-2xl border-2 border-[#1E3A8A] object-cover shadow-md"
            />
          ) : (
            <div className="flex h-32 w-32 items-center justify-center rounded-2xl bg-[#1E3A8A] text-3xl font-bold text-white shadow-md">
              {initials}
            </div>
          )}

          <h2 className="mt-4 text-lg font-bold text-[var(--fg)]">{user.fullName}</h2>
          <p className="text-xs text-[var(--fg-muted)]">{user.email}</p>
          <div className="mt-2 flex flex-wrap justify-center gap-1.5">
            <Badge variant="cobalt">{localizeRole(user.role, lang)}</Badge>
            <Badge variant="neutral">{user.instituteName}</Badge>
          </div>

          <div className="mt-5 flex w-full flex-col gap-2">
            <label className="inline-flex h-9 cursor-pointer items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] px-4 text-xs font-semibold text-[var(--fg)] hover:bg-slate-200 dark:hover:bg-slate-700">
              <Camera className="h-4 w-4" />
              {avatarFile
                ? t("Choose Different Photo", "दूसरी फ़ोटो चुनें")
                : t("Add / Change Profile Picture", "प्रोफ़ाइल फ़ोटो बदलें")}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0] || null;
                  setAvatarFile(f);
                  setErr(null);
                  setMsg(null);
                  if (f) setAvatarPreview(URL.createObjectURL(f));
                  e.target.value = "";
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
                <label className="mb-1.5 block text-xs font-semibold text-[var(--fg)]">
                  <Smartphone className="mr-1 inline h-3.5 w-3.5 text-[#1E3A8A] dark:text-blue-400" />
                  {t("Change Mobile Number (+91)", "मोबाइल नंबर बदलें (+91)")}{" "}
                  <span className="text-red-500">*</span>
                </label>
                <Input
                  required
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
                  placeholder="9876543210"
                  className="font-mono font-semibold"
                />
                <p className="mt-1 text-[10px] text-[var(--fg-muted)]">
                  {t(
                    "Used for OTP login and result/attendance alerts.",
                    "OTP लॉगिन और परिणाम/उपस्थिति सूचनाओं के लिए उपयोग होता है।"
                  )}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[var(--fg)]">
                  {t("Email Address (Read-only)", "ईमेल पता")}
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
              <Button type="button" variant="outline" onClick={handleLogout} className="text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30">
                <LogOut className="h-4 w-4" /> {t("Logout from Account", "खाते से लॉग आउट करें")}
              </Button>
              <Button type="submit" loading={saving}>
                <Save className="h-4 w-4" /> {t("Save Profile Changes", "प्रोफ़ाइल सहेजें")}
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
