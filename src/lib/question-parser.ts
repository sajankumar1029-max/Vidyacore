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
      const isAsciiShort = /^[a-z]+$/.test(w) && w.length <= 4;
      if (isAsciiShort) {
        if (new RegExp(`\\b${w}\\b`).test(lower)) score += 1;
      } else if (lower.includes(w)) {
        score += 1;
      }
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

/**
 * Splits multi-question text extracted from PDF, Word (.docx), or TXT files
 * into individual structured questions supporting both English and Hindi numbering
 * (e.g., "Q1.", "Q.2)", "1.", "Question 3:", "प्रश्न 1:").
 */
export function splitBulkQuestionText(
  rawText: string,
  fileName?: string
): ParsedDraftQuestion[] {
  const normalized = rawText.replace(/\r/g, "").replace(/\u00A0/g, " ").trim();
  if (!normalized) return [];

  // Split right before lines starting with a question marker
  const chunks = normalized
    .split(/\n(?=\s*(?:Q(?:uestion)?\s*\.?\s*\d+[\).:\s]+|प्रश्न\s*\.?\s*\d+[\).:\s]+|\d{1,3}[\).]\s+[^\s]))/gi)
    .map((c) => c.trim())
    .filter((c) => c.length >= 8);

  // If no numbered markers found, fall back to double-newline paragraph blocks
  const blocks =
    chunks.length >= 2
      ? chunks
      : normalized
          .split(/\n{2,}/)
          .map((c) => c.trim())
          .filter((c) => c.length >= 12);

  // If a single block holds one question, parse it directly
  const finalBlocks = blocks.length > 0 ? blocks : [normalized];

  // Skip short header/title-only blocks like "Physics Mock Test 2027"
  const meaningful = finalBlocks.filter((b) => {
    const hasOpt = /(?:^|\n|\s)\(?[A-Da-d][\).:]\s+/.test(b);
    const hasQMark = b.includes("?");
    const hasPrompt = b.length >= 25;
    return hasOpt || hasQMark || hasPrompt;
  });

  const targetBlocks = (meaningful.length > 0 ? meaningful : [normalized]).slice(0, 50);

  return targetBlocks.map((block, idx) => {
    const parsed = parseRawQuestionText(block, `Question ${idx + 1}`);
    return {
      ...parsed,
      fileName: fileName ? `${fileName}#Q${idx + 1}` : `Q${idx + 1}`,
    };
  });
}

/**
 * Helper to parse spreadsheet rows (from .xlsx/.xls/.csv) into ParsedDraftQuestion items.
 */
export function parseSpreadsheetRows(
  rows: Array<Record<string, unknown>>,
  fileName?: string
): ParsedDraftQuestion[] {
  const out: ParsedDraftQuestion[] = [];
  for (let i = 0; i < rows.length && out.length < 100; i++) {
    const r = rows[i];
    const get = (...keys: string[]) => {
      for (const k of keys) {
        const matchKey = Object.keys(r).find((rk) => rk.trim().toLowerCase() === k.toLowerCase());
        if (matchKey && r[matchKey] !== undefined && r[matchKey] !== null && String(r[matchKey]).trim() !== "") {
          return String(r[matchKey]).trim();
        }
      }
      return "";
    };

    const prompt = get("prompt", "question", "text", "q", "प्रश्न");
    if (!prompt) continue;

    const medium = detectMediumFromText(prompt + " " + get("optionA", "a"));
    const subjectHint = get("subject", "विषय") || detectSubjectFromText(prompt);
    const rawType = get("type", "qtype").toUpperCase();
    const type: ParsedQuestionType = (
      ["SINGLE_CHOICE", "MULTIPLE_CHOICE", "INTEGER", "NUMERICAL", "ASSERTION_REASON", "MATCH_FOLLOWING", "PARAGRAPH"].includes(rawType)
        ? rawType
        : detectTypeFromText(prompt)
    ) as ParsedQuestionType;

    const rawDiff = get("difficulty", "level").toUpperCase();
    const difficulty: ParsedDifficulty = (
      ["EASY", "MEDIUM", "HARD"].includes(rawDiff) ? rawDiff : detectDifficultyFromText(prompt)
    ) as ParsedDifficulty;

    const ans = get("correct", "answer", "ans", "उत्तर").toUpperCase();
    const isNumeric = type === "INTEGER" || type === "NUMERICAL";
    const numericalAnswer = isNumeric && !Number.isNaN(Number(ans)) && ans !== "" ? Number(ans) : null;

    const optA = get("optionA", "option_a", "a");
    const optB = get("optionB", "option_b", "b");
    const optC = get("optionC", "option_c", "c");
    const optD = get("optionD", "option_d", "d");

    const options = isNumeric
      ? []
      : [
          { label: "A", text: optA || (medium === "HINDI" ? "विकल्प A" : "Option A") },
          { label: "B", text: optB || (medium === "HINDI" ? "विकल्प B" : "Option B") },
          { label: "C", text: optC || (medium === "HINDI" ? "विकल्प C" : "Option C") },
          { label: "D", text: optD || (medium === "HINDI" ? "विकल्प D" : "Option D") },
        ].map((o, idx) => ({
          ...o,
          isCorrect: ans ? ans.split(/[,;\s]+/).includes(o.label) : idx === 0,
        }));

    out.push({
      prompt,
      type,
      difficulty,
      subjectHint,
      medium,
      options,
      numericalAnswer,
      solutionText: get("solution", "explanation", "हल"),
      fileName: fileName ? `${fileName}#R${i + 1}` : `R${i + 1}`,
    });
  }
  return out;
}

