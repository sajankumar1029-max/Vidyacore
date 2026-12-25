import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatMarks(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

export function formatPercent(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return `${Math.round(value * 10) / 10}%`;
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function formatINR(amount: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount);
}

export function shortDate(date: string | Date | null | undefined): string {
  if (!date) return "—";
  const d = typeof date === "string" ? new Date(date) : date;
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function shortDateTime(date: string | Date | null | undefined): string {
  if (!date) return "—";
  const d = typeof date === "string" ? new Date(date) : date;
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function roleLabel(role: string): string {
  const map: Record<string, string> = {
    SUPER_ADMIN: "Super Admin",
    INSTITUTE_ADMIN: "Institute Admin",
    ACADEMIC_COORDINATOR: "Coordinator",
    TEACHER: "Teacher",
    STUDENT: "Student",
    PARENT: "Parent",
  };
  return map[role] ?? role;
}

export function trackLabel(track: string): string {
  const map: Record<string, string> = {
    JEE_MAIN: "JEE Main",
    JEE_ADVANCED: "JEE Advanced",
    NEET: "NEET UG",
    CBSE: "CBSE",
    FOUNDATION: "Foundation",
    CUSTOM: "Custom",
  };
  return map[track] ?? track;
}

export function questionTypeLabel(type: string): string {
  const map: Record<string, string> = {
    SINGLE_CHOICE: "Single Correct MCQ",
    MULTIPLE_CHOICE: "Multiple Correct MCQ",
    INTEGER: "Integer Type",
    NUMERICAL: "Numerical Value",
    ASSERTION_REASON: "Assertion & Reason",
    MATCH_FOLLOWING: "Match the Following",
    PARAGRAPH: "Paragraph / Comprehension",
  };
  return map[type] ?? type;
}

export function getDashboardPathForRole(role: string): string {
  switch (role) {
    case "STUDENT":
      return "/student";
    case "TEACHER":
      return "/teacher";
    case "PARENT":
      return "/parent";
    case "SUPER_ADMIN":
    case "INSTITUTE_ADMIN":
    case "ACADEMIC_COORDINATOR":
      return "/admin";
    default:
      return "/login";
  }
}

export function csvEscape(value: unknown): string {
  const str = String(value ?? "");
  if (str.includes(",") || str.includes('"') || str.includes("\n")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}
