import { UILang } from "./medium";

export function localizeRole(role: string, lang: UILang): string {
  if (lang !== "HI") {
    const en: Record<string, string> = {
      SUPER_ADMIN: "Super Admin",
      INSTITUTE_ADMIN: "Institute Admin",
      ACADEMIC_COORDINATOR: "Coordinator",
      TEACHER: "Teacher",
      STUDENT: "Student",
      PARENT: "Parent",
    };
    return en[role] ?? role;
  }
  const hi: Record<string, string> = {
    SUPER_ADMIN: "सुपर एडमिन",
    INSTITUTE_ADMIN: "संस्थान एडमिन",
    ACADEMIC_COORDINATOR: "अकादमिक समन्वयक",
    TEACHER: "शिक्षक",
    STUDENT: "विद्यार्थी",
    PARENT: "अभिभावक",
  };
  return hi[role] ?? role;
}

export function localizeTrack(track: string, lang: UILang): string {
  if (lang !== "HI") {
    const en: Record<string, string> = {
      JEE_MAIN: "JEE Main",
      JEE_ADVANCED: "JEE Advanced",
      NEET: "NEET UG",
      CBSE: "CBSE",
      FOUNDATION: "Foundation",
      CUSTOM: "Custom",
    };
    return en[track] ?? track;
  }
  const hi: Record<string, string> = {
    JEE_MAIN: "जेईई मेन",
    JEE_ADVANCED: "जेईई एडवांस्ड",
    NEET: "नीट यूजी",
    CBSE: "सीबीएसई बोर्ड",
    FOUNDATION: "फाउंडेशन",
    CUSTOM: "कस्टम",
  };
  return hi[track] ?? track;
}

export function localizeQuestionType(type: string, lang: UILang): string {
  if (lang !== "HI") {
    const en: Record<string, string> = {
      SINGLE_CHOICE: "Single Correct MCQ",
      MULTIPLE_CHOICE: "Multiple Correct MCQ",
      INTEGER: "Integer Type",
      NUMERICAL: "Numerical Value",
      ASSERTION_REASON: "Assertion & Reason",
      MATCH_FOLLOWING: "Match the Following",
      PARAGRAPH: "Paragraph / Comprehension",
    };
    return en[type] ?? type;
  }
  const hi: Record<string, string> = {
    SINGLE_CHOICE: "एकल सही विकल्प (MCQ)",
    MULTIPLE_CHOICE: "बहु-सही विकल्प (MCQ)",
    INTEGER: "पूर्णांक प्रकार",
    NUMERICAL: "संख्यात्मक मान",
    ASSERTION_REASON: "अभिकथन एवं कारण",
    MATCH_FOLLOWING: "सुमेलित कीजिए",
    PARAGRAPH: "गद्यांश आधारित प्रश्न",
  };
  return hi[type] ?? type;
}

export function localizeDifficulty(diff: string, lang: UILang): string {
  if (lang !== "HI") {
    return diff === "EASY" ? "Easy" : diff === "MEDIUM" ? "Medium" : diff === "HARD" ? "Hard" : diff;
  }
  return diff === "EASY" ? "आसान" : diff === "MEDIUM" ? "मध्यम" : diff === "HARD" ? "कठिन" : diff;
}

export function localizeStatus(status: string, lang: UILang): string {
  if (lang !== "HI") return status.replace(/_/g, " ");
  const hi: Record<string, string> = {
    PENDING: "लंबित",
    SUBMITTED: "जमा किया गया",
    LATE: "देरी से जमा",
    RESUBMIT_REQUESTED: "पुनः जमा करें",
    EVALUATED: "जाँचा गया",
    SCHEDULED: "निर्धारित",
    LIVE: "लाइव",
    ENDED: "समाप्त",
    COMPLETED: "पूर्ण",
    CANCELLED: "रद्द",
    DRAFT: "ड्राफ्ट",
    PENDING_APPROVAL: "अनुमोदन लंबित",
    PUBLISHED: "प्रकाशित",
    APPROVED: "स्वीकृत",
    OPEN: "खुला",
    READY: "तैयार",
    HIGH: "उच्च",
    MEDIUM: "मध्यम",
    LOW: "कम",
    IN_PROGRESS: "जारी है",
    AUTO_SUBMITTED: "स्वतः जमा",
  };
  return hi[status] ?? status.replace(/_/g, " ");
}

export function localizeDay(dayIdx: number, lang: UILang): string {
  const en = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const hi = ["रविवार", "सोमवार", "मंगलवार", "बुधवार", "गुरुवार", "शुक्रवार", "शनिवार"];
  return (lang === "HI" ? hi : en)[dayIdx] ?? "";
}

export function localizeMediumBadge(medium: string | null | undefined, lang: UILang): string {
  const m = String(medium || "ENGLISH").toUpperCase();
  if (m === "HINDI") return lang === "HI" ? "हिंदी माध्यम" : "Hindi Medium";
  if (m === "BILINGUAL") return lang === "HI" ? "द्विभाषी (हिंदी/EN)" : "Bilingual (HI/EN)";
  return lang === "HI" ? "अंग्रेज़ी माध्यम" : "English Medium";
}

export function tx(lang: UILang, en: string, hi: string): string {
  return lang === "HI" ? hi : en;
}
