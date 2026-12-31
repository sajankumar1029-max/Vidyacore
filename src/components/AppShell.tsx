"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  FileCheck2,
  ClipboardList,
  BookOpenCheck,
  Video,
  Trophy,
  CalendarDays,
  BarChart3,
  Users,
  ShieldCheck,
  GraduationCap,
  PenTool,
  Sparkles,
  Bell,
  Moon,
  Sun,
  LogOut,
  Menu,
  X,
  ChevronLeft,
  ChevronRight,
  FolderOpen,
  MessageSquare,
  Clock,
  Languages,
  CalendarClock,
  Camera,
  Upload,
  Layers,
  UserCog,
  Smartphone,
  Building2,
} from "lucide-react";
import { cn, shortDateTime } from "@/lib/utils";
import { LanguageProvider, useLang } from "./LanguageContext";
import { localizeRole, tx } from "@/lib/i18n";
import { UILang } from "@/lib/medium";
import { DualOtpVerifyPanel } from "./DualOtpVerifyPanel";

interface SessionUser {
  id: string;
  fullName: string;
  email: string;
  role: string;
  phone?: string | null;
  state?: string | null;
  instituteName: string;
  avatarUrl?: string | null;
  medium?: string;
  emailVerified?: boolean;
  phoneVerified?: boolean;
}

interface NotificationItem {
  id: string;
  title: string;
  message: string;
  isRead: boolean;
  linkUrl?: string | null;
  createdAt: string;
}

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
}

function getNavForRole(role: string, lang: UILang): { primary: NavItem[]; shared: NavItem[] } {
  const profileNav: NavItem = {
    label: tx(lang, "Profile", "प्रोफ़ाइल"),
    href: "/profile",
    icon: UserCog,
  };

  const sharedBase: NavItem[] = [
    { label: tx(lang, "Live Classroom", "लाइव कक्षाएँ"), href: "/classroom", icon: Video },
    { label: tx(lang, "PTM Meetings", "शिक्षक-अभिभावक बैठक"), href: "/meetings", icon: CalendarClock },
    { label: tx(lang, "All India Rankings", "अखिल भारतीय रैंकिंग"), href: "/rankings", icon: Trophy },
    { label: tx(lang, "Question Bank", "प्रश्न बैंक"), href: "/practice", icon: BookOpenCheck },
    { label: tx(lang, "Timetable & Notes", "समय-सारिणी एवं नोट्स"), href: "/timetable", icon: CalendarDays },
    profileNav,
  ];

  // Show Hindi Medium Portal link for Hindi students, Teachers, Admins, and Parents (not English-only students)
  const sharedWithHindi: NavItem[] =
    role === "STUDENT" && lang === "EN"
      ? sharedBase
      : [
          sharedBase[0],
          { label: tx(lang, "Hindi Medium (10 & 12)", "हिंदी माध्यम (10 एवं 12)"), href: "/hindi-medium", icon: Languages },
          ...sharedBase.slice(1),
        ];

  if (role === "STUDENT") {
    return {
      primary: [
        { label: tx(lang, "Overview", "मुख्य पृष्ठ"), href: "/student", icon: LayoutDashboard },
        { label: tx(lang, "Test Series & CBT", "टेस्ट सीरीज़ व परीक्षा"), href: "/student/tests", icon: FileCheck2 },
        { label: tx(lang, "Results & Analysis", "परिणाम एवं विश्लेषण"), href: "/student/results", icon: BarChart3 },
        { label: tx(lang, "Homework", "गृहकार्य"), href: "/student/homework", icon: ClipboardList },
      ],
      shared: sharedWithHindi,
    };
  }
  if (role === "TEACHER") {
    return {
      primary: [
        { label: tx(lang, "Workspace", "कार्यस्थल"), href: "/teacher", icon: LayoutDashboard },
        { label: tx(lang, "Question Library", "प्रश्न लाइब्रेरी"), href: "/teacher/library", icon: FolderOpen },
        { label: tx(lang, "Combined Papers", "संयुक्त प्रश्न-पत्र"), href: "/teacher/combined-tests", icon: Layers },
        { label: tx(lang, "Digital Grading", "उत्तर-पुस्तिका जाँच"), href: "/teacher/grading", icon: PenTool },
        { label: tx(lang, "Create Test / HW", "टेस्ट / गृहकार्य बनाएँ"), href: "/teacher/manage", icon: ClipboardList },
        { label: tx(lang, "AI Assistant", "AI सहायक"), href: "/practice?tab=ai", icon: Sparkles },
      ],
      shared: sharedWithHindi
        .filter((s) => s.href !== "/practice" && s.href !== "/profile")
        .concat([
          { label: tx(lang, "Question Bank", "प्रश्न बैंक"), href: "/practice", icon: BookOpenCheck },
          profileNav,
        ]),
    };
  }
  if (role === "PARENT") {
    return {
      primary: [
        { label: tx(lang, "Child Progress", "विद्यार्थी प्रगति"), href: "/parent", icon: LayoutDashboard },
        { label: tx(lang, "PTM Meetings", "शिक्षक-अभिभावक बैठक"), href: "/meetings", icon: CalendarClock },
        { label: tx(lang, "Messages", "संदेश"), href: "/parent?tab=messages", icon: MessageSquare },
      ],
      shared: [
        { label: tx(lang, "Hindi Medium (10 & 12)", "हिंदी माध्यम (10 एवं 12)"), href: "/hindi-medium", icon: Languages },
        { label: tx(lang, "All India Rankings", "अखिल भारतीय रैंकिंग"), href: "/rankings", icon: Trophy },
        { label: tx(lang, "Timetable", "समय-सारिणी"), href: "/timetable", icon: CalendarDays },
        profileNav,
      ],
    };
  }
  // Admin / Super Admin / Admin (Ops)
  return {
    primary: [
      { label: tx(lang, "Control Panel", "नियंत्रण कक्ष"), href: "/admin", icon: LayoutDashboard },
      { label: tx(lang, "School Monitor", "स्कूल मॉनिटर"), href: "/admin/monitor", icon: BarChart3 },
      { label: tx(lang, "Schools & Fees", "स्कूल एवं शुल्क"), href: "/admin/schools", icon: Building2 },
      { label: tx(lang, "Test Approvals", "टेस्ट अनुमोदन"), href: "/admin/exams", icon: ShieldCheck },
      { label: tx(lang, "Teacher Attendance", "शिक्षक उपस्थिति"), href: "/admin/teacher-attendance", icon: Clock },
      { label: tx(lang, "Users & Batches", "उपयोगकर्ता एवं बैच"), href: "/admin/users", icon: Users },
      { label: tx(lang, "Question Library", "प्रश्न लाइब्रेरी"), href: "/teacher/library", icon: FolderOpen },
      { label: tx(lang, "Combined Papers", "संयुक्त प्रश्न-पत्र"), href: "/teacher/combined-tests", icon: Layers },
      { label: tx(lang, "Digital Grading", "उत्तर-पुस्तिका जाँच"), href: "/teacher/grading", icon: PenTool },
    ],
    shared: sharedWithHindi,
  };
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [verifiedFromServer, setVerifiedFromServer] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [dark, setDark] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);

  const loadNotifs = useCallback(async () => {
    try {
      const res = await fetch("/api/notifications");
      if (res.ok) {
        const d = await res.json();
        setNotifications(d.notifications || []);
        setUnreadCount(d.unreadCount || 0);
      }
    } catch {
      // silent
    }
  }, []);

  useEffect(() => {
    const savedTheme = localStorage.getItem("vc-theme");
    if (savedTheme === "dark") {
      document.documentElement.classList.add("dark");
      setDark(true);
    }
    try {
      const cached = sessionStorage.getItem("vc_user_cache");
      if (cached) {
        const parsed = JSON.parse(cached) as SessionUser;
        if (parsed?.id && parsed?.role) {
          setUser(parsed);
        }
      }
    } catch {
      // ignore invalid cache
    }
    fetch("/api/auth/me")
      .then(async (res) => {
        if (!res.ok) {
          try { sessionStorage.removeItem("vc_user_cache"); } catch {}
          router.replace("/login");
          return;
        }
        const d = await res.json();
        setUser(d.user);
        setVerifiedFromServer(true);
        try { sessionStorage.setItem("vc_user_cache", JSON.stringify(d.user)); } catch {}
      })
      .catch(() => {
        try { sessionStorage.removeItem("vc_user_cache"); } catch {}
        router.replace("/login");
      });
    loadNotifs();
    const onUserUpdated = (e: Event) => {
      const next = (e as CustomEvent<SessionUser>).detail;
      if (next?.id && next?.role) {
        setUser(next);
      }
    };
    window.addEventListener("vc-user-updated", onUserUpdated);
    return () => window.removeEventListener("vc-user-updated", onUserUpdated);
  }, [router, loadNotifs]);

  const toggleTheme = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    localStorage.setItem("vc-theme", next ? "dark" : "light");
  };

  const handleLogout = async () => {
    try { sessionStorage.removeItem("vc_user_cache"); } catch {}
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
  };

  const markAllRead = async () => {
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markAll: true }),
    });
    loadNotifs();
  };

  if (!user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)]">
        <div className="flex items-center gap-3 text-sm font-medium text-[var(--fg-muted)]">
          <GraduationCap className="h-6 w-6 animate-pulse text-[#1E3A8A] dark:text-blue-400" />
          Loading VidyaCore…
        </div>
      </div>
    );
  }

  const isStudent = user.role === "STUDENT";
  const initialLang: UILang | undefined = isStudent
    ? String(user.medium || "ENGLISH").toUpperCase() === "HINDI"
      ? "HI"
      : "EN"
    : undefined;

  return (
    <LanguageProvider initialLang={initialLang} locked={isStudent}>
      <AppShellInner
        user={user}
        setUser={setUser}
        verifiedFromServer={verifiedFromServer}
        pathname={pathname}
        router={router}
        collapsed={collapsed}
        setCollapsed={setCollapsed}
        mobileOpen={mobileOpen}
        setMobileOpen={setMobileOpen}
        dark={dark}
        toggleTheme={toggleTheme}
        notifOpen={notifOpen}
        setNotifOpen={setNotifOpen}
        notifications={notifications}
        unreadCount={unreadCount}
        loadNotifs={loadNotifs}
        markAllRead={markAllRead}
        handleLogout={handleLogout}
        avatarFile={avatarFile}
        setAvatarFile={setAvatarFile}
        avatarPreview={avatarPreview}
        setAvatarPreview={setAvatarPreview}
        avatarUploading={avatarUploading}
        setAvatarUploading={setAvatarUploading}
        avatarError={avatarError}
        setAvatarError={setAvatarError}
      >
        {children}
      </AppShellInner>
    </LanguageProvider>
  );
}

function AppShellInner({
  user,
  setUser,
  verifiedFromServer,
  pathname,
  router,
  collapsed,
  setCollapsed,
  mobileOpen,
  setMobileOpen,
  dark,
  toggleTheme,
  notifOpen,
  setNotifOpen,
  notifications,
  unreadCount,
  loadNotifs,
  markAllRead,
  handleLogout,
  avatarFile,
  setAvatarFile,
  avatarPreview,
  setAvatarPreview,
  avatarUploading,
  setAvatarUploading,
  avatarError,
  setAvatarError,
  children,
}: {
  user: SessionUser;
  setUser: (u: SessionUser) => void;
  verifiedFromServer: boolean;
  pathname: string;
  router: ReturnType<typeof useRouter>;
  collapsed: boolean;
  setCollapsed: (v: boolean) => void;
  mobileOpen: boolean;
  setMobileOpen: (v: boolean) => void;
  dark: boolean;
  toggleTheme: () => void;
  notifOpen: boolean;
  setNotifOpen: (v: boolean) => void;
  notifications: NotificationItem[];
  unreadCount: number;
  loadNotifs: () => void;
  markAllRead: () => void;
  handleLogout: () => void;
  avatarFile: File | null;
  setAvatarFile: (f: File | null) => void;
  avatarPreview: string | null;
  setAvatarPreview: (s: string | null) => void;
  avatarUploading: boolean;
  setAvatarUploading: (v: boolean) => void;
  avatarError: string | null;
  setAvatarError: (s: string | null) => void;
  children: React.ReactNode;
}) {
  const { lang, lockedByMedium, toggleLang, t } = useLang();
  const [profileOpen, setProfileOpen] = useState(false);
  const nav = getNavForRole(user.role, lang);
  const initials = user.fullName
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const NavContent = () => (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center justify-between border-b border-[var(--border)] px-4">
        <Link href="/" className="flex items-center gap-2.5 overflow-hidden">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#1E3A8A] text-white shadow-sm">
            <GraduationCap className="h-5 w-5" />
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <p className="truncate font-display text-base font-bold leading-none text-[var(--fg)]">
                VidyaCore
              </p>
              <p className="mt-0.5 truncate text-[10px] font-medium uppercase tracking-wider text-[var(--fg-muted)]">
                {localizeRole(user.role, lang)}
              </p>
            </div>
          )}
        </Link>
        <button
          onClick={() => setMobileOpen(false)}
          className="rounded-lg p-1 text-[var(--fg-muted)] hover:bg-[var(--surface-muted)] lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-4">
        <div>
          {!collapsed && (
            <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-widest text-[var(--fg-muted)]">
              {t("Workspace", "कार्यस्थल")}
            </p>
          )}
          <div className="space-y-1">
            {nav.primary.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href || (item.href !== "/" && pathname.startsWith(item.href.split("?")[0]) && item.href.split("?")[0].length > 8);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={cn(
                    "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors",
                    active
                      ? "bg-[#1E3A8A] text-white shadow-sm dark:bg-blue-600"
                      : "text-[var(--fg-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--fg)]"
                  )}
                >
                  <Icon className="h-4.5 w-4.5 shrink-0" />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </Link>
              );
            })}
          </div>
        </div>

        <div>
          {!collapsed && (
            <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-widest text-[var(--fg-muted)]">
              {t("Platform", "प्लेटफ़ॉर्म")}
            </p>
          )}
          <div className="space-y-1">
            {nav.shared.map((item) => {
              const Icon = item.icon;
              const active = pathname.startsWith(item.href.split("?")[0]);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={cn(
                    "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors",
                    active
                      ? "bg-blue-50 text-[#1E3A8A] dark:bg-blue-950/60 dark:text-blue-300"
                      : "text-[var(--fg-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--fg)]"
                  )}
                >
                  <Icon className="h-4.5 w-4.5 shrink-0" />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </Link>
              );
            })}
          </div>
        </div>
      </nav>

      <div className="space-y-1.5 border-t border-[var(--border)] p-3">
        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-red-200/70 bg-red-50/40 px-3 py-2 text-xs font-semibold text-red-700 transition-colors hover:bg-red-100 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300 dark:hover:bg-red-950/60"
        >
          <LogOut className="h-4 w-4 shrink-0" />
          {!collapsed && <span>{t("Logout", "लॉग आउट")}</span>}
        </button>
        <button
          onClick={() => setCollapsed(!collapsed)}
          className="hidden w-full items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-[var(--fg-muted)] hover:bg-[var(--surface-muted)] lg:flex"
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <><ChevronLeft className="h-4 w-4" /><span>{t("Collapse", "छोटा करें")}</span></>}
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[var(--bg)]">
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          "no-print hidden shrink-0 border-r border-[var(--border)] bg-[var(--surface)] transition-all duration-200 lg:sticky lg:top-0 lg:block lg:h-screen",
          collapsed ? "lg:w-[72px]" : "lg:w-[250px]"
        )}
      >
        <NavContent />
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs" onClick={() => setMobileOpen(false)} />
          <aside className="relative z-10 h-full w-64 border-r border-[var(--border)] bg-[var(--surface)] shadow-xl">
            <NavContent />
          </aside>
        </div>
      )}

      {/* Main area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-[var(--border)] bg-[var(--surface)]/90 px-4 backdrop-blur-md lg:px-6">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileOpen(true)}
              className="rounded-xl p-2 text-[var(--fg-muted)] hover:bg-[var(--surface-muted)] lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="hidden sm:block">
              <p className="text-xs font-medium text-[var(--fg-muted)]">{user.instituteName}</p>
              <p className="text-xs font-semibold text-[var(--fg)]">
                {t("Session 2026–27 · Live Sync Active", "सत्र 2026–27 · लाइव सिंक सक्रिय")}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Medium badge for students OR Language toggle for Teachers/Admins/Parents */}
            {lockedByMedium ? (
              <span className="hidden items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--fg)] sm:inline-flex">
                <Languages className="h-3.5 w-3.5 text-[#1E3A8A] dark:text-blue-400" />
                {lang === "HI" ? "हिंदी माध्यम" : "English Medium"}
              </span>
            ) : (
              <button
                onClick={toggleLang}
                className="flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-semibold text-[var(--fg)] hover:bg-[var(--surface-muted)]"
                title={lang === "HI" ? "Switch to English" : "हिंदी में देखें"}
              >
                <Languages className="h-3.5 w-3.5" />
                {lang === "HI" ? "EN" : "हिंदी"}
              </button>
            )}

            {/* Theme toggle */}
            <button
              onClick={toggleTheme}
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--fg-muted)] hover:text-[var(--fg)]"
              aria-label="Toggle dark mode"
            >
              {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {/* Notifications */}
            <div className="relative">
              <button
                onClick={() => {
                  setNotifOpen(!notifOpen);
                  if (!notifOpen) loadNotifs();
                }}
                className="relative flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--fg-muted)] hover:text-[var(--fg)]"
                aria-label="Notifications"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
                    {unreadCount}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-xl sm:w-96">
                  <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
                    <span className="text-sm font-semibold">{t("Notifications", "सूचनाएँ")}</span>
                    <button
                      onClick={markAllRead}
                      className="cursor-pointer text-xs font-medium text-blue-600 hover:underline"
                    >
                      {t("Mark all read", "सभी पढ़ा मानें")}
                    </button>
                  </div>
                  <div className="max-h-80 divide-y divide-[var(--border)] overflow-y-auto">
                    {notifications.length === 0 ? (
                      <p className="p-6 text-center text-xs text-[var(--fg-muted)]">{t("All caught up!", "कोई नई सूचना नहीं!")}</p>
                    ) : (
                      notifications.map((n) => (
                        <div
                          key={n.id}
                          onClick={() => {
                            setNotifOpen(false);
                            if (n.linkUrl) router.push(n.linkUrl);
                          }}
                          className={cn(
                            "cursor-pointer px-4 py-3 transition-colors hover:bg-[var(--surface-muted)]",
                            !n.isRead && "bg-blue-50/50 dark:bg-blue-950/25"
                          )}
                        >
                          <p className="text-xs font-semibold text-[var(--fg)]">{n.title}</p>
                          <p className="mt-0.5 text-xs text-[var(--fg-muted)]">{n.message}</p>
                          <p className="mt-1 text-[10px] text-slate-400">{shortDateTime(n.createdAt)}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* User Profile menu & Logout */}
            <div className="relative ml-1 flex items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] py-1 pl-1.5 pr-1.5">
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((v) => !v);
                  setNotifOpen(false);
                }}
                className="flex cursor-pointer items-center gap-2 rounded-lg pr-1.5 text-left transition-colors hover:bg-[var(--surface-muted)]"
                title={t("Open Profile Menu", "प्रोफ़ाइल मेनू खोलें")}
              >
                {user.avatarUrl ? (
                  <img
                    src={user.avatarUrl}
                    alt={user.fullName}
                    className="h-7 w-7 rounded-lg border border-[var(--border)] object-cover"
                  />
                ) : (
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#1E3A8A] text-[11px] font-bold text-white">
                    {initials}
                  </div>
                )}
                <div className="hidden text-left md:block">
                  <p className="text-xs font-semibold leading-tight text-[var(--fg)]">{user.fullName}</p>
                  <p className="text-[10px] text-[var(--fg-muted)]">{localizeRole(user.role, lang)}</p>
                </div>
              </button>
              <button
                type="button"
                onClick={handleLogout}
                title={t("Logout", "लॉग आउट")}
                className="cursor-pointer rounded-lg p-1.5 text-[var(--fg-muted)] hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/50"
              >
                <LogOut className="h-4 w-4" />
              </button>

              {profileOpen && (
                <div className="absolute right-0 top-12 z-50 w-64 overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-2 shadow-xl">
                  <div className="border-b border-[var(--border)] px-3 py-2.5">
                    <p className="truncate text-xs font-bold text-[var(--fg)]">{user.fullName}</p>
                    <p className="truncate text-[11px] text-[var(--fg-muted)]">{user.email}</p>
                    {user.phone && (
                      <p className="mt-0.5 font-mono text-[10px] text-[var(--fg-muted)]">{user.phone}</p>
                    )}
                  </div>
                  <div className="mt-1 space-y-0.5 text-xs font-medium">
                    <Link
                      href="/profile"
                      onClick={() => setProfileOpen(false)}
                      className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-[var(--fg)] hover:bg-[var(--surface-muted)]"
                    >
                      <UserCog className="h-4 w-4 text-[#1E3A8A] dark:text-blue-400" />
                      {t("Edit Profile", "प्रोफ़ाइल संपादित करें")}
                    </Link>
                    <Link
                      href="/profile"
                      onClick={() => setProfileOpen(false)}
                      className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-[var(--fg)] hover:bg-[var(--surface-muted)]"
                    >
                      <Camera className="h-4 w-4 text-[#1E3A8A] dark:text-blue-400" />
                      {t("Change Profile Picture", "प्रोफ़ाइल फ़ोटो बदलें")}
                    </Link>
                    <Link
                      href="/profile"
                      onClick={() => setProfileOpen(false)}
                      className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-[var(--fg)] hover:bg-[var(--surface-muted)]"
                    >
                      <Smartphone className="h-4 w-4 text-[#1E3A8A] dark:text-blue-400" />
                      {t("Change Mobile Number", "मोबाइल नंबर बदलें")}
                    </Link>
                    <div className="my-1 border-t border-[var(--border)]" />
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        handleLogout();
                      }}
                      className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-left font-semibold text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                    >
                      <LogOut className="h-4 w-4" />
                      {t("Logout", "लॉग आउट")}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 sm:p-6 lg:p-8">
          {children}
        </main>
      </div>

      {/* Mandatory Email & Mobile Verification Gate for EVERY section & EVERY role */}
      {verifiedFromServer && (!user.emailVerified || !user.phoneVerified) && (
        <ContactVerificationGate
          user={user}
          onVerified={(nextUser) => {
            setUser(nextUser);
            try {
              sessionStorage.setItem("vc_user_cache", JSON.stringify(nextUser));
              window.dispatchEvent(new CustomEvent("vc-user-updated", { detail: nextUser }));
            } catch {}
          }}
          onLogout={handleLogout}
        />
      )}

      {/* Mandatory Profile Picture Gate for Teachers & Students (after contact verification) */}
      {verifiedFromServer &&
        user.emailVerified &&
        user.phoneVerified &&
        (user.role === "STUDENT" || user.role === "TEACHER") &&
        !user.avatarUrl && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/75 p-4 backdrop-blur-sm">
            <div className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-2xl">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-[#1E3A8A] dark:bg-blue-950/60 dark:text-blue-300">
                  <Camera className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-display text-lg font-bold text-[var(--fg)]">
                    {t("Profile Photo Required", "प्रोफ़ाइल फ़ोटो अनिवार्य है")}
                  </h2>
                  <p className="text-xs text-[var(--fg-muted)]">
                    {user.role === "TEACHER"
                      ? t("Mandatory for all teachers", "सभी शिक्षकों के लिए अनिवार्य")
                      : t("Mandatory for all enrolled students", "सभी नामांकित विद्यार्थियों के लिए अनिवार्य")}
                  </p>
                </div>
              </div>

              <div className="mt-5 flex flex-col items-center">
                {avatarPreview ? (
                  <img
                    src={avatarPreview}
                    alt="Preview"
                    className="h-32 w-32 rounded-2xl border-2 border-[#1E3A8A] object-cover shadow-md"
                  />
                ) : (
                  <div className="flex h-32 w-32 flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[var(--border)] bg-[var(--surface-muted)]/60 text-[var(--fg-muted)]">
                    <Upload className="h-7 w-7" />
                    <span className="mt-1.5 text-[11px] font-medium">JPG / PNG / WEBP</span>
                  </div>
                )}

                <label className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] px-4 py-2 text-xs font-semibold text-[var(--fg)] hover:bg-slate-200 dark:hover:bg-slate-700">
                  <Camera className="h-4 w-4" />
                  <span>
                    {avatarFile
                      ? t("Change Photo", "फ़ोटो बदलें")
                      : t("Choose or Capture Photo", "फ़ोटो चुनें या खींचें")}
                  </span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    capture="user"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0] || null;
                      setAvatarFile(f);
                      setAvatarError(null);
                      if (f) {
                        const url = URL.createObjectURL(f);
                        setAvatarPreview(url);
                      }
                    }}
                  />
                </label>
              </div>

              {avatarError && (
                <p className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:bg-red-950/40 dark:text-red-300">
                  {avatarError}
                </p>
              )}

              <div className="mt-5 flex gap-2">
                <button
                  type="button"
                  onClick={handleLogout}
                  className="h-10 cursor-pointer rounded-xl border border-[var(--border)] px-4 text-xs font-semibold text-[var(--fg-muted)] hover:bg-[var(--surface-muted)]"
                >
                  {t("Sign Out", "लॉग आउट")}
                </button>
                <button
                  type="button"
                  disabled={!avatarFile || avatarUploading}
                  onClick={async () => {
                    if (!avatarFile) return;
                    setAvatarUploading(true);
                    setAvatarError(null);
                    try {
                      const fd = new FormData();
                      fd.append("file", avatarFile);
                      const res = await fetch("/api/profile/avatar", { method: "POST", body: fd });
                      const d = await res.json();
                      if (!res.ok) {
                        setAvatarError(d.error || t("Upload failed. Please try another photo.", "अपलोड विफल। कृपया दूसरी फ़ोटो चुनें।"));
                        return;
                      }
                      const nextUser = { ...user, avatarUrl: d.avatarUrl };
                      setUser(nextUser);
                      try { sessionStorage.setItem("vc_user_cache", JSON.stringify(nextUser)); } catch {}
                    } catch {
                      setAvatarError(t("Network error while uploading photo.", "फ़ोटो अपलोड करते समय नेटवर्क त्रुटि।"));
                    } finally {
                      setAvatarUploading(false);
                    }
                  }}
                  className="h-10 flex-1 cursor-pointer rounded-xl bg-[#1E3A8A] px-4 text-sm font-semibold text-white hover:bg-[#1E40AF] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {avatarUploading ? t("Uploading…", "अपलोड हो रहा है…") : t("Save Photo & Continue", "फ़ोटो सहेजें और आगे बढ़ें")}
                </button>
              </div>
            </div>
          </div>
        )}
    </div>
  );
}

function ContactVerificationGate({
  user,
  onVerified,
  onLogout,
}: {
  user: SessionUser;
  onVerified: (nextUser: SessionUser) => void;
  onLogout: () => void;
}) {
  const { t } = useLang();
  const initialDigits = user.phone
    ? String(user.phone).replace(/^\+91/, "").replace(/\D/g, "").slice(-10)
    : "";
  const [phone, setPhone] = useState(initialDigits);
  const [otpStep, setOtpStep] = useState(false);
  const [challengeToken, setChallengeToken] = useState("");
  const [emailOtp, setEmailOtp] = useState("");
  const [phoneOtp, setPhoneOtp] = useState("");
  const [maskedEmail, setMaskedEmail] = useState("");
  const [maskedPhone, setMaskedPhone] = useState("");
  const [devEmailOtp, setDevEmailOtp] = useState<string | null>(null);
  const [devPhoneOtp, setDevPhoneOtp] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const sendOtps = async () => {
    setErr(null);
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
    setBusy(true);
    try {
      const res = await fetch("/api/auth/send-verification-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ purpose: "VERIFY_CONTACTS", phone: digits }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErr(String(d.error || t("Could not send OTPs.", "OTP नहीं भेजे जा सके।")));
        return;
      }
      setChallengeToken(String(d.challengeToken || ""));
      setMaskedEmail(String(d.maskedEmail || user.email));
      setMaskedPhone(String(d.maskedPhone || digits));
      const dEmail = d.devEmailOtp ? String(d.devEmailOtp) : null;
      const dPhone = d.devPhoneOtp ? String(d.devPhoneOtp) : null;
      setDevEmailOtp(dEmail);
      setDevPhoneOtp(dPhone);
      setEmailOtp(dEmail || "");
      setPhoneOtp(dPhone || "");
      setOtpStep(true);
    } catch {
      setErr(t("Network error while sending OTPs.", "OTP भेजते समय नेटवर्क त्रुटि।"));
    } finally {
      setBusy(false);
    }
  };

  const confirmOtps = async () => {
    setErr(null);
    const digits = phone.replace(/\D/g, "");
    if (!/^\d{6}$/.test(emailOtp.trim()) || !/^\d{6}$/.test(phoneOtp.trim())) {
      setErr(
        t(
          "Please enter both 6-digit OTPs (Email and Mobile).",
          "कृपया ईमेल और मोबाइल दोनों 6 अंकों के OTP दर्ज करें।"
        )
      );
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/auth/verify-contacts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone: digits,
          challengeToken,
          emailOtp: emailOtp.trim(),
          phoneOtp: phoneOtp.trim(),
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.user) {
        setErr(String(d.error || t("Verification failed.", "सत्यापन विफल रहा।")));
        return;
      }
      onVerified(d.user as SessionUser);
    } catch {
      setErr(t("Network error while verifying.", "सत्यापन के दौरान नेटवर्क त्रुटि।"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-900/80 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-2xl">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-[#1E3A8A] dark:bg-blue-950/60 dark:text-blue-300">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-display text-lg font-bold text-[var(--fg)]">
              {t("Email & Mobile Verification Required", "ईमेल और मोबाइल सत्यापन अनिवार्य है")}
            </h2>
            <p className="text-xs text-[var(--fg-muted)]">
              {t(
                "One-time verification for all accounts & this device.",
                "सभी खातों और इस डिवाइस के लिए एक बार का सत्यापन।"
              )}
            </p>
          </div>
        </div>

        <div className="mt-4 space-y-3">
          {!otpStep ? (
            <>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[var(--fg)]">
                  {t("Email Address", "ईमेल पता")}
                </label>
                <input
                  readOnly
                  value={user.email}
                  className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/60 px-3 text-sm text-[var(--fg)] opacity-80"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[var(--fg)]">
                  {t("Mobile Number (+91)", "मोबाइल नंबर (+91)")}{" "}
                  <span className="text-red-500">*</span>
                </label>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
                  placeholder="9876543210"
                  className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 font-mono text-sm font-semibold text-[var(--fg)]"
                />
              </div>
            </>
          ) : (
            <DualOtpVerifyPanel
              emailOtp={emailOtp}
              onEmailOtpChange={setEmailOtp}
              phoneOtp={phoneOtp}
              onPhoneOtpChange={setPhoneOtp}
              maskedEmail={maskedEmail}
              maskedPhone={maskedPhone}
              demoEmailOtp={devEmailOtp}
              demoPhoneOtp={devPhoneOtp}
              resending={busy}
              onResend={sendOtps}
              onBack={() => {
                setOtpStep(false);
                setEmailOtp("");
                setPhoneOtp("");
                setDevEmailOtp(null);
                setDevPhoneOtp(null);
                setErr(null);
              }}
            />
          )}

          {err && (
            <p className="rounded-xl bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:bg-red-950/40 dark:text-red-300">
              {err}
            </p>
          )}

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={onLogout}
              className="h-10 cursor-pointer rounded-xl border border-[var(--border)] px-4 text-xs font-semibold text-[var(--fg-muted)] hover:bg-[var(--surface-muted)]"
            >
              {t("Sign Out", "लॉग आउट")}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={otpStep ? confirmOtps : sendOtps}
              className="h-10 flex-1 cursor-pointer rounded-xl bg-[#1E3A8A] px-4 text-sm font-semibold text-white hover:bg-[#1E40AF] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy
                ? t("Please wait…", "कृपया प्रतीक्षा करें…")
                : otpStep
                ? t("Verify Both OTPs & Continue", "दोनों OTP सत्यापित करें")
                : t("Send Email & Mobile OTP", "ईमेल और मोबाइल OTP भेजें")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
