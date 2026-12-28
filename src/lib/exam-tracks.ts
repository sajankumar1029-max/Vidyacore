export function isJeeTrack(track?: string | null): boolean {
  const t = String(track || "").toUpperCase();
  return t === "JEE_MAIN" || t === "JEE_ADVANCED" || t === "JEE";
}

export function isNeetTrack(track?: string | null): boolean {
  return String(track || "").toUpperCase() === "NEET";
}

function isBiologyName(name?: string | null): boolean {
  return /\b(bio|biology|botany|zoology)\b|जीव/i.test(String(name || ""));
}

function isMathsName(name?: string | null): boolean {
  return /\b(math|maths|mathematics)\b|गणित/i.test(String(name || ""));
}

/**
 * Enforces strict JEE vs NEET subject separation:
 *  - JEE (Main / Advanced): Physics, Chemistry, Mathematics (NO Biology)
 *  - NEET UG: Physics, Chemistry, Biology (NO Mathematics)
 *  - CBSE / Foundation / Other: all subjects allowed
 */
export function isSubjectAllowedForTrack(
  subjectName?: string | null,
  track?: string | null
): boolean {
  if (!subjectName) return true;
  if (isJeeTrack(track) && isBiologyName(subjectName)) return false;
  if (isNeetTrack(track) && isMathsName(subjectName)) return false;
  return true;
}

const TRACK_ORDER: Record<string, number> = {
  physics: 0,
  chemistry: 1,
  mathematics: 2,
  maths: 2,
  biology: 3,
  botany: 3,
  zoology: 4,
};

function subjectRank(name: string): number {
  const lower = name.toLowerCase();
  for (const [k, v] of Object.entries(TRACK_ORDER)) {
    if (lower.includes(k)) return v;
  }
  return 9;
}

export function filterSubjectsForTrack<T extends { name: string }>(
  subjects: T[],
  track?: string | null
): T[] {
  return subjects
    .filter((s) => isSubjectAllowedForTrack(s.name, track))
    .sort((a, b) => subjectRank(a.name) - subjectRank(b.name));
}

export function defaultSectionsForTrack<
  S extends { id: string; name: string },
  T extends { id: string; user: { fullName: string } }
>(
  subjects: S[],
  teachers: T[],
  track: string,
  targetQuestions = 25
): Array<{
  name: string;
  subjectId: string;
  assignedTeacherId: string;
  targetQuestions: number;
  positiveMarks: number;
  negativeMarks: number;
}> {
  const allowed = filterSubjectsForTrack(subjects, track);
  const picked = allowed.slice(0, isJeeTrack(track) || isNeetTrack(track) ? 3 : 4);
  return picked.map((s, idx) => ({
    name: s.name,
    subjectId: s.id,
    assignedTeacherId: teachers[idx % Math.max(1, teachers.length)]?.id || "",
    targetQuestions,
    positiveMarks: 4,
    negativeMarks: 1,
  }));
}

export function trackRuleLabel(track?: string | null, lang: "en" | "hi" | "EN" | "HI" = "en"): string {
  const isHi = lang === "hi" || lang === "HI";
  if (isJeeTrack(track)) {
    return isHi
      ? "JEE अनुभाग: भौतिकी · रसायन · गणित (जीव विज्ञान शामिल नहीं)"
      : "JEE Subjects: Physics · Chemistry · Mathematics (No Biology)";
  }
  if (isNeetTrack(track)) {
    return isHi
      ? "NEET अनुभाग: भौतिकी · रसायन · जीव विज्ञान (गणित शामिल नहीं)"
      : "NEET Subjects: Physics · Chemistry · Biology (No Mathematics)";
  }
  return isHi
    ? "सभी विषय उपलब्ध हैं"
    : "All subjects available for this track";
}

export const ALL_EXAM_TRACK_OPTIONS: Array<{ value: string; label: string; labelHi: string }> = [
  { value: "JEE_MAIN", label: "JEE Main", labelHi: "JEE Main" },
  { value: "JEE_ADVANCED", label: "JEE Advanced", labelHi: "JEE Advanced" },
  { value: "NEET", label: "NEET UG", labelHi: "NEET UG" },
  { value: "CBSE", label: "CBSE", labelHi: "CBSE" },
];

function isPhysOrChemName(name?: string | null): boolean {
  return /\b(phy|physics|chem|chemistry)\b|भौतिक|रसायन/i.test(String(name || ""));
}

export type TeacherSectionKey = "CLASS_6_10" | "CLASS_11_12" | "JEE" | "NEET";

export interface TeacherSectionSelection {
  section: TeacherSectionKey;
  subjects: string[];
}

export const TEACHER_SECTION_CONFIG: Array<{
  key: TeacherSectionKey;
  label: string;
  labelHi: string;
  subjects: string[];
}> = [
  {
    key: "CLASS_6_10",
    label: "Class 6 to 10",
    labelHi: "कक्षा 6 से 10",
    subjects: ["Maths", "Science", "English", "Social Science"],
  },
  {
    key: "CLASS_11_12",
    label: "Class 11th & 12th",
    labelHi: "कक्षा 11वीं एवं 12वीं",
    subjects: ["Physics", "Chemistry", "Mathematics", "English", "Biology"],
  },
  {
    key: "JEE",
    label: "JEE",
    labelHi: "JEE",
    subjects: ["Maths", "Physics", "Chemistry"],
  },
  {
    key: "NEET",
    label: "NEET",
    labelHi: "NEET",
    subjects: ["Biology", "Physics", "Chemistry"],
  },
];

export type TeacherMedium = "ENGLISH" | "HINDI" | "BOTH";

export const TEACHER_MEDIUM_OPTIONS: Array<{
  value: TeacherMedium;
  label: string;
  labelShort: string;
}> = [
  { value: "ENGLISH", label: "English Medium", labelShort: "English" },
  { value: "HINDI", label: "हिंदी माध्यम (Hindi)", labelShort: "Hindi" },
  { value: "BOTH", label: "Both (English & Hindi)", labelShort: "Both (EN & HI)" },
];

export function teacherMediumLabel(medium?: string | null): string {
  const m = String(medium || "").toUpperCase();
  if (m === "HINDI") return "Hindi";
  if (m === "BOTH" || m === "BILINGUAL") return "Both (English & Hindi)";
  return "English";
}

export function formatTeachingSpecialization(
  selections: Record<string, string[]> | TeacherSectionSelection[],
  teachingMedium?: TeacherMedium | null
): string {
  const entries: Array<{ key: string; subjects: string[] }> = Array.isArray(selections)
    ? selections.map((s) => ({ key: s.section, subjects: s.subjects }))
    : Object.entries(selections).map(([key, subjects]) => ({ key, subjects }));

  const parts: string[] = [];
  for (const cfg of TEACHER_SECTION_CONFIG) {
    const found = entries.find((e) => e.key === cfg.key);
    if (!found || found.subjects.length === 0) continue;
    const valid = found.subjects.filter((s) => cfg.subjects.includes(s));
    if (valid.length > 0) {
      parts.push(`${cfg.label}: ${valid.join(", ")}`);
    }
  }
  if (parts.length === 0) return "";
  if (teachingMedium) {
    return `Medium: ${teacherMediumLabel(teachingMedium)} | ${parts.join(" | ")}`;
  }
  return parts.join(" | ");
}

/**
 * Returns allowed exam tracks for a teacher based on assigned subjects & specialization:
 *  - Physics / Chemistry teachers: BOTH JEE & NEET (+ CBSE)
 *  - Mathematics teachers (without Physics/Chem/Bio): ONLY JEE (plus CBSE if Class 6–10 / 11–12 selected)
 *  - Biology teachers (without Physics/Chem/Maths): ONLY NEET (plus CBSE if Class 11–12 selected)
 *  - Class 6–10 / 11–12 non-PCM/B (English, Social Science, Science) only: CBSE
 */
export function allowedTracksForTeacher(
  subjectNames: string[],
  specialization?: string | null
): string[] {
  const tokens = [
    ...subjectNames,
    ...(specialization ? [specialization] : []),
  ].filter(Boolean);

  if (tokens.length === 0) {
    return ["JEE_MAIN", "JEE_ADVANCED", "NEET", "CBSE"];
  }

  const specStr = String(specialization || "");
  const hasTaggedSections =
    /Class 6 to 10:|Class 11th & 12th:|JEE:|NEET:/i.test(specStr);
  const hasCbseTag = /Class 6 to 10:|Class 11th & 12th:/i.test(specStr);

  const hasPhysChem = tokens.some((t) => isPhysOrChemName(t));
  const hasMaths = tokens.some((t) => isMathsName(t));
  const hasBio = tokens.some((t) => isBiologyName(t));

  // Physics or Chemistry teachers always get BOTH JEE and NEET
  if (hasPhysChem || (hasMaths && hasBio)) {
    return ["JEE_MAIN", "JEE_ADVANCED", "NEET", "CBSE"];
  }
  if (hasMaths && !hasBio) {
    return hasCbseTag
      ? ["JEE_MAIN", "JEE_ADVANCED", "CBSE"]
      : ["JEE_MAIN", "JEE_ADVANCED"];
  }
  if (hasBio && !hasMaths) {
    return hasCbseTag ? ["NEET", "CBSE"] : ["NEET"];
  }
  if (hasTaggedSections && hasCbseTag) {
    return ["CBSE"];
  }
  return ["JEE_MAIN", "JEE_ADVANCED", "NEET", "CBSE"];
}

export function allowedTracksForUser(
  role: string,
  subjectNames: string[],
  specialization?: string | null
): string[] {
  if (role === "SUPER_ADMIN" || role === "INSTITUTE_ADMIN" || role === "ACADEMIC_COORDINATOR") {
    return ["JEE_MAIN", "JEE_ADVANCED", "NEET", "CBSE"];
  }
  return allowedTracksForTeacher(subjectNames, specialization);
}

export function isTrackAllowedForTeacher(
  track: string,
  subjectNames: string[],
  specialization?: string | null
): boolean {
  const allowed = allowedTracksForTeacher(subjectNames, specialization);
  if (track.startsWith("CBSE") && allowed.includes("CBSE")) return true;
  return allowed.includes(track);
}


