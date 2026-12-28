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

/**
 * Returns allowed exam tracks for a teacher based on assigned subjects & specialization:
 *  - Physics / Chemistry teachers: BOTH JEE & NEET (+ CBSE)
 *  - Mathematics teachers (without Physics/Chem/Bio): ONLY JEE (JEE_MAIN, JEE_ADVANCED)
 *  - Biology teachers (without Physics/Chem/Maths): ONLY NEET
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

  const hasPhysChem = tokens.some((t) => isPhysOrChemName(t));
  const hasMaths = tokens.some((t) => isMathsName(t));
  const hasBio = tokens.some((t) => isBiologyName(t));

  // Physics or Chemistry teachers always get BOTH JEE and NEET
  if (hasPhysChem || (hasMaths && hasBio)) {
    return ["JEE_MAIN", "JEE_ADVANCED", "NEET", "CBSE"];
  }
  if (hasMaths && !hasBio) {
    return ["JEE_MAIN", "JEE_ADVANCED"];
  }
  if (hasBio && !hasMaths) {
    return ["NEET"];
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

