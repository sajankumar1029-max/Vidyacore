import { AuthUser } from "./auth";

export type MediumType = "ENGLISH" | "HINDI" | "BILINGUAL";
export type UILang = "EN" | "HI";

export function normalizeMedium(value?: string | null): MediumType {
  const upper = String(value || "").toUpperCase();
  if (upper === "HINDI") return "HINDI";
  if (upper === "BILINGUAL") return "BILINGUAL";
  return "ENGLISH";
}

export function mediumToLang(medium?: string | null): UILang {
  return String(medium || "").toUpperCase() === "HINDI" ? "HI" : "EN";
}

/**
 * Returns a Prisma string filter so Hindi-medium students receive ONLY Hindi/Bilingual content
 * and English-medium students receive ONLY English/Bilingual content.
 * Teachers, Admins, and Parents see all mediums unless they explicitly pass a filter.
 */
export function mediumFilterForUser(
  user: Pick<AuthUser, "role" | "medium">,
  requestedMedium?: string | null
): { in: string[] } | string | undefined {
  if (user.role === "STUDENT") {
    return user.medium === "HINDI"
      ? { in: ["HINDI", "BILINGUAL"] }
      : { in: ["ENGLISH", "BILINGUAL"] };
  }
  if (requestedMedium && requestedMedium !== "ALL") {
    const m = normalizeMedium(requestedMedium);
    if (m === "HINDI") return { in: ["HINDI", "BILINGUAL"] };
    if (m === "ENGLISH") return { in: ["ENGLISH", "BILINGUAL"] };
    return "BILINGUAL";
  }
  return undefined;
}

export function isMediumAllowedForStudent(
  studentMedium: string | null | undefined,
  contentMedium: string | null | undefined
): boolean {
  const sm = String(studentMedium || "ENGLISH").toUpperCase();
  const cm = String(contentMedium || "ENGLISH").toUpperCase();
  if (cm === "BILINGUAL") return true;
  return sm === cm;
}
