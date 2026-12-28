export type ParsedQuestionType =
  | "SINGLE_CHOICE"
  | "MULTIPLE_CHOICE"
  | "INTEGER"
  | "NUMERICAL"
  | "ASSERTION_REASON"
  | "MATCH_FOLLOWING"
  | "PARAGRAPH";

export type ParsedDifficulty = "EASY" | "MEDIUM" | "HARD";

export interface ParsedDraftQuestion {
  imageUrl?: string;
  fileName?: string;
  prompt: string;
  type: ParsedQuestionType;
  difficulty: ParsedDifficulty;
  subjectHint: string;
  medium: "ENGLISH" | "HINDI";
  options: Array<{ label: string; text: string; isCorrect: boolean }>;
  numericalAnswer: number | null;
  solutionText: string;
}

const SUBJECT_KEYWORDS: Array<{ subject: string; words: string[] }> = [
  {
    subject: "Physics",
    words: [
      "phy", "force", "velocity", "acceleration", "mass", "newton", "momentum", "torque",
      "inertia", "energy", "voltage", "current", "resistor", "capacitor", "magnetic",
      "electric", "gauss", "ohm", "lens", "mirror", "wave", "photon", "quantum",
      "kinematics", "thermodynamics", "friction", "gravity", "circuit", "ray",
      "भौतिक", "बल", "वेग", "त्वरण", "द्रव्यमान", "जड़त्व", "विद्युत", "धारा", "विभवांतर",
      "प्रतिरोध", "चुंबक", "ऊर्जा", "प्रकाश", "तरंग", "गाउस", "ओम", "ऊष्मा",
    ],
  },
  {
    subject: "Chemistry",
    words: [
      "chem", "mole", "molarity", "acid", "base", "ph", "enthalpy", "entropy", "atom",
      "orbital", "electron", "bond", "alkene", "alkane", "benzene", "reaction", "ion",
      "oxid", "reduc", "electrochem", "catalyst", "periodic", "solution", "buffer",
      "रसायन", "मोल", "अम्ल", "क्षार", "परमाणु", "अभिक्रिया", "ऑक्सीकरण", "अपचयन",
      "विलयन", "आयन", "बंध", "कार्बनिक", "गैस",
    ],
  },
  {
    subject: "Mathematics",
    words: [
      "math", "integral", "derivative", "matrix", "determinant", "vector", "triangle",
      "circle", "parabola", "ellipse", "quadratic", "polynomial", "limit", "sin", "cos",
      "tan", "log", "probability", "permutation", "combination", "sequence", "series",
      "गणित", "समाकलन", "अवकलन", "आव्यूह", "सारणिक", "सदिश", "त्रिभुज", "वृत्त",
      "द्विघात", "समीकरण", "प्रायिकता", "त्रिकोणमिति", "मूल",
    ],
  },
  {
    subject: "Biology",
    words: [
      "bio", "cell", "dna", "rna", "gene", "mitosis", "meiosis", "enzyme", "plant",
      "human", "blood", "heart", "brain", "hormone", "photosynthesis", "respiration",
      "chromosome", "protein", "virus", "bacteria", "ecology", "evolution", "nephron",
      "जीव", "कोशिका", "रक्त", "हृदय", "पौधे", "प्रकाश संश्लेषण", "श्वसन", "हार्मोन",
      "एंजाइम", "गुणसूत्र", "प्रोटीन",
    ],
  },
];

const DEVANAGARI_RE = /[\u0900-\u097F]/;

export function detectMediumFromText(text: string): "ENGLISH" | "HINDI" {
  return DEVANAGARI_RE.test(text) ? "HINDI" : "ENGLISH";
}

export function detectSubjectFromText(text: string): string {
  const lower = text.toLowerCase();
  let best = "General";
  let bestScore = 0;
  for (const entry of SUBJECT_KEYWORDS) {
    let score = 0;
    for (const w of entry.words) {
      if (lower.includes(w)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      best = entry.subject;
    }
  }
  return best;
}

export function detectTypeFromText(text: string): ParsedQuestionType {
  const lower = text.toLowerCase();
  if (lower.includes("assertion") && lower.includes("reason")) return "ASSERTION_REASON";
  if (lower.includes("अभिकथन") && lower.includes("कारण")) return "ASSERTION_REASON";
  if (lower.includes("match the following") || lower.includes("column i") || lower.includes("सुमेलित")) return "MATCH_FOLLOWING";
  if (lower.includes("passage") || lower.includes("comprehension") || lower.includes("गद्यांश")) return "PARAGRAPH";
  if (lower.includes("more than one") || lower.includes("multiple correct") || lower.includes("एक से अधिक")) return "MULTIPLE_CHOICE";
  if (lower.includes("integer") || lower.includes("पूर्णांक")) return "INTEGER";
  if (lower.includes("numerical") || lower.includes("decimal") || lower.includes("संख्यात्मक")) return "NUMERICAL";
  return "SINGLE_CHOICE";
}

export function detectDifficultyFromText(text: string): ParsedDifficulty {
  const lower = text.toLowerCase();
  if (lower.includes("hard") || lower.includes("advanced") || lower.includes("कठिन") || lower.includes("iit")) return "HARD";
  if (lower.includes("easy") || lower.includes("basic") || lower.includes("आसान") || lower.includes("simple")) return "EASY";
  if (text.length > 260) return "HARD";
  if (text.length > 0 && text.length < 95) return "EASY";
  return "MEDIUM";
}

/**
 * Parses raw text (from OCR or pasted question) into structured prompt + options + answer.
 */
export function parseRawQuestionText(
  rawText: string,
  fallbackLabel = "Screenshot Question"
): ParsedDraftQuestion {
  const cleaned = rawText.replace(/\r/g, "").trim();
  const medium = detectMediumFromText(cleaned);
  const subjectHint = detectSubjectFromText(cleaned);
  const type = detectTypeFromText(cleaned);
  const difficulty = detectDifficultyFromText(cleaned);

  // Extract optional answer line like "Ans: B" or "Answer: (C)" or "उत्तर: B"
  let correctLabel = "A";
  let numericalAnswer: number | null = null;
  const ansMatch = cleaned.match(/(?:ans(?:wer)?|correct|उत्तर)\s*[:=\-]?\s*\(?([A-Da-d0-9.\-]+)\)?/i);
  if (ansMatch) {
    const val = ansMatch[1].toUpperCase();
    if (/^[ABCD]$/.test(val)) {
      correctLabel = val;
    } else if (!Number.isNaN(Number(val))) {
      numericalAnswer = Number(val);
    }
  }

  // Strip answer line from prompt/options parsing
  const withoutAns = cleaned.replace(/(?:ans(?:wer)?|correct|उत्तर)\s*[:=\-]?.*$/im, "").trim();

  // Extract MCQ options like "(A) text", "A. text", "a) text"
  const optRegex = /(?:^|\n|\s)\(?([A-Da-d])[\).:]\s+([^\n(]+)/g;
  const foundOpts: Record<string, string> = {};
  let firstOptIndex = -1;
  let m: RegExpExecArray | null;
  while ((m = optRegex.exec(withoutAns)) !== null) {
    const lbl = m[1].toUpperCase();
    if (!foundOpts[lbl]) {
      foundOpts[lbl] = m[2].trim();
      if (firstOptIndex === -1) firstOptIndex = m.index;
    }
  }

  const promptText = (firstOptIndex > 0 ? withoutAns.slice(0, firstOptIndex) : withoutAns)
    .replace(/^(?:Q(?:uestion)?\s*\.?\s*\d+[\).:\s]*|प्रश्न\s*\d+[\).:\s]*)/i, "")
    .trim();

  const isNumeric = type === "INTEGER" || type === "NUMERICAL";
  const options = isNumeric
    ? []
    : ["A", "B", "C", "D"].map((label) => ({
        label,
        text: foundOpts[label] || (medium === "HINDI" ? `विकल्प ${label}` : `Option ${label}`),
        isCorrect: label === correctLabel,
      }));

  return {
    prompt: promptText || fallbackLabel,
    type,
    difficulty,
    subjectHint,
    medium,
    options,
    numericalAnswer,
    solutionText: "",
  };
}

const SUBJECT_ORDER: Record<string, number> = {
  physics: 0,
  chemistry: 1,
  mathematics: 2,
  maths: 2,
  biology: 3,
  general: 4,
};

const TYPE_ORDER: Record<string, number> = {
  SINGLE_CHOICE: 0,
  MULTIPLE_CHOICE: 1,
  ASSERTION_REASON: 2,
  MATCH_FOLLOWING: 3,
  PARAGRAPH: 4,
  INTEGER: 5,
  NUMERICAL: 6,
};

const DIFF_ORDER: Record<string, number> = {
  EASY: 0,
  MEDIUM: 1,
  HARD: 2,
};

/**
 * Automatically arranges questions in authentic competitive exam order:
 * 1) Subject (Physics -> Chemistry -> Mathematics -> Biology)
 * 2) Question Type (Single MCQ -> Multiple MCQ -> Assertion-Reason -> Match -> Paragraph -> Integer -> Numerical)
 * 3) Difficulty (Easy -> Medium -> Hard)
 */
export function sortQuestionsForExam<
  T extends {
    subjectName?: string | null;
    subjectHint?: string | null;
    type?: string | null;
    difficulty?: string | null;
    fileName?: string | null;
  }
>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const sA = String(a.subjectName || a.subjectHint || "general").toLowerCase();
    const sB = String(b.subjectName || b.subjectHint || "general").toLowerCase();
    const subjRank = (s: string) => {
      for (const [k, v] of Object.entries(SUBJECT_ORDER)) {
        if (s.includes(k)) return v;
      }
      return 9;
    };
    const sd = subjRank(sA) - subjRank(sB);
    if (sd !== 0) return sd;

    const td = (TYPE_ORDER[String(a.type || "SINGLE_CHOICE")] ?? 9) - (TYPE_ORDER[String(b.type || "SINGLE_CHOICE")] ?? 9);
    if (td !== 0) return td;

    const dd = (DIFF_ORDER[String(a.difficulty || "MEDIUM")] ?? 1) - (DIFF_ORDER[String(b.difficulty || "MEDIUM")] ?? 1);
    if (dd !== 0) return dd;

    return String(a.fileName || "").localeCompare(String(b.fileName || ""), undefined, { numeric: true });
  });
}
