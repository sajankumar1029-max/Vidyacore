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
} from "lucide-react";
import { cn, roleLabel, shortDateTime } from "@/lib/utils";

interface SessionUser {
  id: string;
  fullName: string;
  email: string;
  role: string;
  instituteName: string;
  avatarUrl?: string | null;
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

function getNavForRole(role: string): { primary: NavItem[]; shared: NavItem[] } {
  const shared: NavItem[] = [
    { label: "Live Classroom", href: "/classroom", icon: Video },
    { label: "हिंदी माध्यम (10 & 12)", href: "/hindi-medium", icon: Languages },
    { label: "PTM Meetings", href: "/meetings", icon: CalendarClock },
    { label: "All India Rankings", href: "/rankings", icon: Trophy },
    { label: "Question Bank", href: "/practice", icon: BookOpenCheck },
    { label: "Timetable & Notes", href: "/timetable", icon: CalendarDays },
  ];

  if (role === "STUDENT") {
    return {
      primary: [
        { label: "Overview", href: "/student", icon: LayoutDashboard },
        { label: "Test Series & CBT", href: "/student/tests", icon: FileCheck2 },
        { label: "Results & Analysis", href: "/student/results", icon: BarChart3 },
        { label: "Homework", href: "/student/homework", icon: ClipboardList },
      ],
      shared,
    };
  }
  if (role === "TEACHER") {
    return {
      primary: [
        { label: "Workspace", href: "/teacher", icon: LayoutDashboard },
        { label: "Digital Grading", href: "/teacher/grading", icon: PenTool },
        { label: "Create Test / HW", href: "/teacher/manage", icon: ClipboardList },
        { label: "AI Assistant", href: "/practice?tab=ai", icon: Sparkles },
      ],
      shared: shared.filter((s) => s.href !== "/practice").concat({ label: "Question Bank", href: "/practice", icon: FolderOpen }),
    };
  }
  if (role === "PARENT") {
    return {
      primary: [
        { label: "Child Progress", href: "/parent", icon: LayoutDashboard },
        { label: "PTM Meetings", href: "/meetings", icon: CalendarClock },
        { label: "Messages", href: "/parent?tab=messages", icon: MessageSquare },
      ],
      shared: [
        { label: "हिंदी माध्यम (10 & 12)", href: "/hindi-medium", icon: Languages },
        { label: "All India Rankings", href: "/rankings", icon: Trophy },
        { label: "Timetable", href: "/timetable", icon: CalendarDays },
      ],
    };
  }
  // Admin / Super Admin / Coordinator
  return {
    primary: [
      { label: "Control Panel", href: "/admin", icon: LayoutDashboard },
      { label: "Teacher Attendance", href: "/admin/teacher-attendance", icon: Clock },
      { label: "Users & Batches", href: "/admin/users", icon: Users },
      { label: "Test Approvals", href: "/admin/exams", icon: ShieldCheck },
      { label: "Digital Grading", href: "/teacher/grading", icon: PenTool },
    ],
    shared,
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

  const nav = getNavForRole(user.role);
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
                {roleLabel(user.role)}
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
              Workspace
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
              Platform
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

      <div className="border-t border-[var(--border)] p-3">
        <button
          onClick={() => setCollapsed(!collapsed)}
          className="hidden w-full items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-[var(--fg-muted)] hover:bg-[var(--surface-muted)] lg:flex"
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <><ChevronLeft className="h-4 w-4" /><span>Collapse</span></>}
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
              <p className="text-xs font-semibold text-[var(--fg)]">Session 2026–27 · Live Sync Active</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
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
                    <span className="text-sm font-semibold">Notifications</span>
                    <button
                      onClick={markAllRead}
                      className="cursor-pointer text-xs font-medium text-blue-600 hover:underline"
                    >
                      Mark all read
                    </button>
                  </div>
                  <div className="max-h-80 divide-y divide-[var(--border)] overflow-y-auto">
                    {notifications.length === 0 ? (
                      <p className="p-6 text-center text-xs text-[var(--fg-muted)]">All caught up!</p>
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

            {/* User badge */}
            <div className="ml-1 flex items-center gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] py-1 pl-1.5 pr-2">
              {user.avatarUrl ? (
                <img
                  src={user.avatarUrl}
                  alt={user.fullName}
                  className="h-7 w-7 rounded-lg object-cover border border-[var(--border)]"
                />
              ) : (
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#1E3A8A] text-[11px] font-bold text-white">
                  {initials}
                </div>
              )}
              <div className="hidden text-left md:block">
                <p className="text-xs font-semibold leading-tight text-[var(--fg)]">{user.fullName}</p>
                <p className="text-[10px] text-[var(--fg-muted)]">{roleLabel(user.role)}</p>
              </div>
              <button
                onClick={handleLogout}
                title="Sign out"
                className="ml-1 cursor-pointer rounded-lg p-1.5 text-[var(--fg-muted)] hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/50"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 sm:p-6 lg:p-8">
          {children}
        </main>
      </div>

      {/* Mandatory Profile Picture Gate for Teachers & Students */}
      {verifiedFromServer &&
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
                    Profile Photo Required
                  </h2>
                  <p className="text-xs text-[var(--fg-muted)]">
                    Mandatory for {user.role === "TEACHER" ? "all teachers" : "all enrolled students"} · अपनी प्रोफ़ाइल फ़ोटो अपलोड करें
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
                  <span>{avatarFile ? "Change Photo" : "Choose or Capture Photo"}</span>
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
                  Sign Out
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
                        setAvatarError(d.error || "Upload failed. Please try another photo.");
                        return;
                      }
                      const nextUser = { ...user, avatarUrl: d.avatarUrl };
                      setUser(nextUser);
                      try { sessionStorage.setItem("vc_user_cache", JSON.stringify(nextUser)); } catch {}
                    } catch {
                      setAvatarError("Network error while uploading photo.");
                    } finally {
                      setAvatarUploading(false);
                    }
                  }}
                  className="h-10 flex-1 cursor-pointer rounded-xl bg-[#1E3A8A] px-4 text-sm font-semibold text-white hover:bg-[#1E40AF] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {avatarUploading ? "Uploading…" : "Save Photo & Continue"}
                </button>
              </div>
            </div>
          </div>
        )}
    </div>
  );
}
