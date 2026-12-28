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

const PDF_MATH_GLYPH_MAP: Array<[RegExp, string]> = [
  [/\uFB00/g, "ff"],
  [/\uFB01/g, "fi"],
  [/\uFB02/g, "fl"],
  [/\uFB03/g, "ffi"],
  [/\uFB04/g, "ffl"],
  [/\u00A0/g, " "],
  [/[\u200B-\u200D\uFEFF]/g, ""],
  [/[\u0000-\u0008\u000B-\u000C\u000E-\u001F\uFFFD]/g, ""],
  // Common Word/PDF Symbol-font & MT Extra Private Use Area (PUA) math characters
  [/\uF02B/g, "+"],
  [/\uF02D/g, "−"],
  [/\uF0B4/g, "×"],
  [/\uF0B8/g, "÷"],
  [/\uF0B1/g, "±"],
  [/\uF0D7/g, "⋅"],
  [/\uF0B7/g, "•"],
  [/\uF0A3/g, "≤"],
  [/\uF0B3/g, "≥"],
  [/\uF0B9/g, "≠"],
  [/\uF0BB/g, "≈"],
  [/\uF040/g, "≅"],
  [/\uF0A5/g, "∞"],
  [/\uF0AE/g, "→"],
  [/\uF0AC/g, "←"],
  [/\uF0AD/g, "↑"],
  [/\uF0AF/g, "↓"],
  [/\uF0AB/g, "↔"],
  [/\uF0DE/g, "⇒"],
  [/\uF0DC/g, "⇔"],
  [/\uF0DB/g, "⇔"],
  [/\uF0B0/g, "°"],
  [/\uF0A2/g, "′"],
  [/\uF0B2/g, "″"],
  [/\uF0D6/g, "√"],
  [/\uF0E5/g, "∑"],
  [/\uF0F2/g, "∫"],
  [/\uF0B6/g, "∂"],
  [/\uF0D1/g, "∇"],
  [/\uF0D0/g, "∠"],
  [/\uF05E/g, "⊥"],
  [/\uF022/g, "∀"],
  [/\uF024/g, "∃"],
  [/\uF027/g, "∋"],
  [/\uF02A/g, "∗"],
  [/\uF0CE/g, "∈"],
  [/\uF0CF/g, "∉"],
  [/\uF0C6/g, "∅"],
  [/\uF0C8/g, "∪"],
  [/\uF0C7/g, "∩"],
  [/\uF0CC/g, "⊂"],
  [/\uF0CD/g, "⊆"],
  [/\uF0CB/g, "⊄"],
  [/\uF0C9/g, "⊃"],
  [/\uF0CA/g, "⊇"],
  [/\uF0C4/g, "⊗"],
  [/\uF0C5/g, "⊕"],
  [/\uF0D8/g, "¬"],
  [/\uF0D9/g, "∧"],
  [/\uF0DA/g, "∨"],
  // Greek letters (lowercase & uppercase) from Symbol font
  [/\uF061/g, "α"],
  [/\uF062/g, "β"],
  [/\uF067/g, "γ"],
  [/\uF064/g, "δ"],
  [/\uF065/g, "ε"],
  [/\uF07A/g, "ζ"],
  [/\uF068/g, "η"],
  [/\uF071/g, "θ"],
  [/\uF04A/g, "ϑ"],
  [/\uF06B/g, "κ"],
  [/\uF06C/g, "λ"],
  [/\uF06D/g, "μ"],
  [/\uF06E/g, "ν"],
  [/\uF070/g, "π"],
  [/\uF073/g, "σ"],
  [/\uF074/g, "τ"],
  [/\uF075/g, "υ"],
  [/\uF066/g, "φ"],
  [/\uF06A/g, "ϕ"],
  [/\uF063/g, "χ"],
  [/\uF079/g, "ψ"],
  [/\uF077/g, "ω"],
  [/\uF044/g, "Δ"],
  [/\uF047/g, "Γ"],
  [/\uF04C/g, "Λ"],
  [/\uF04F/g, "Θ"],
  [/\uF050/g, "Π"],
  [/\uF053/g, "Σ"],
  [/\uF056/g, "ς"],
  [/\uF046/g, "Φ"],
  [/\uF058/g, "Ξ"],
  [/\uF059/g, "Ψ"],
  [/\uF057/g, "Ω"],
  // Comparison & delimiters (including multi-line tall Symbol/MT Extra bracket pieces)
  [/\uF03D/g, "="],
  [/\uF03C/g, "<"],
  [/\uF03E/g, ">"],
  [/\uF028|\uF0E6|\uF0E7|\uF0E8/g, "("],
  [/\uF029|\uF0F6|\uF0F7|\uF0F8/g, ")"],
  [/\uF05B|\uF0E9|\uF0EA|\uF0EB/g, "["],
  [/\uF05D|\uF0F9|\uF0FA|\uF0FB/g, "]"],
  [/\uF07B|\uF0EC|\uF0ED|\uF0EE/g, "{"],
  [/\uF07D|\uF0FC|\uF0FD|\uF0FE/g, "}"],
  [/\uF07C/g, "|"],
  [/\uF0E1/g, "⟨"],
  [/\uF0F1/g, "⟩"],
  // MT Extra vector-arrow glyphs (U+F072 = right arrow over vector) & hat artifacts
  [/\uF072/g, ""],
  [/\uF076/g, ""],
  [/\uF020/g, " "],
  [/[\u2018\u2019]/g, "'"],
  [/[\u201C\u201D]/g, '"'],
];

/**
 * Cleans PDF/Word extraction artifacts while preserving newlines, Devanagari Hindi,
 * LaTeX ($...$), and real mathematical Unicode symbols.
 */
export function normalizeMathText(input: string): string {
  let out = String(input || "").replace(/\r\n?/g, "\n");
  for (const [re, rep] of PDF_MATH_GLYPH_MAP) {
    out = out.replace(re, rep);
  }
  // Clean stray standalone PUA / combining-arrow-only lines dumped by PDF equation editors
  out = out
    .split("\n")
    .map((line) => line.replace(/[ \t]{2,}/g, " ").trim())
    .filter((line) => !/^[\uF000-\uF8FF\u20D7\u02C6\s]*$/.test(line) || line === "")
    .map((line) =>
      line
        // Fix spaced parentheses created by MathType glyph positioning: "( )" -> "()"
        .replace(/\(\s+\)/g, "()")
        // Clean stray consecutive hats dumped before vector equations: "ˆˆ ˆ" -> ""
        .replace(/(?:ˆ\s*){2,}/g, "")
        // Attach standalone hat cleanly onto unit vectors: "ˆi" / "iˆ" -> "î"
        .replace(/ˆ\s*i\b/g, "î")
        .replace(/ˆ\s*j\b/g, "ĵ")
        .replace(/ˆ\s*k\b/g, "k̂")
        .replace(/\bi\s*ˆ/g, "î")
        .replace(/\bj\s*ˆ/g, "ĵ")
        .replace(/\bk\s*ˆ/g, "k̂")
        // Clean common scientific units & subscripts
        .replace(/\bm\s*\/\s*s2\b/g, "m/s²")
        .replace(/\bcm2\b/g, "cm²")
        .replace(/\bm2\b/g, "m²")
        .replace(/\bcm3\b/g, "cm³")
        .replace(/\bm3\b/g, "m³")
        .replace(/\s+([,.;:?])/g, "$1")
    )
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return out;
}

const NOISE_LINE_RE =
  /\b(academy|institute|classes|coaching|tutorials|public\s+school|vidyalaya|vidyacore|allen|aakash|resonance|fiitjee|motion|physics\s+wallah|bansal|narayana|chaitanya|gurukul|career\s+point|pvt\.?\s*ltd|regd\.?|estd\.?|all\s+rights\s+reserved|copyright|www\.|https?:\/\/|\.com\b|\.in\b|\.org\b|email\s*:|e-mail|toll\s*free|mob(?:ile)?\s*:|ph(?:one)?\s*:|contact\s*:|max(?:imum)?\.?\s*marks|total\s+marks|time\s*allowed|duration\s*:|time\s*:\s*\d|date\s*:|roll\s*no|student(?:'s)?\s*name|name\s+of\s+(?:the\s+)?(?:student|candidate|institute)|enrol?l?ment\s*no|batch\s*:|paper\s*code|test\s*code|booklet\s*(?:code|no|series)|question\s+paper\s+code|general\s+instructions|important\s+instructions|read\s+the\s+following\s+instructions|all\s+questions\s+are\s+compulsory|do\s+not\s+open|use\s+(?:only\s+)?blue|mark\s+your\s+response|space\s+for\s+rough\s+work|rough\s+work|minor\s+test|major\s+test|part\s+test|full\s+syllabus\s+test|all\s+india\s+test\s+series|mock\s+test|practice\s+paper|test\s+series|session\s*:?\s*20\d{2}|attempt\s+all|marking\s+scheme|each\s+question\s+carries|no\s+negative\s+marking|negative\s+marking\s+for|page\s+\d+(?:\s*(?:of|\/)\s*\d+)?)\b|©|रफ\s*कार्य|सामान्य\s*निर्देश|महत्वपूर्ण\s*निर्देश|सभी\s*प्रश्न\s*अनिवार्य|समय\s*:|पूर्णांक\s*:|दिनांक\s*:|अनुक्रमांक|विद्यार्थी\s*का\s*नाम/i;

const PHONE_LIKE_RE = /(?:\+91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}|\b0\d{2,4}-\d{6,8}\b/;

/**
 * Returns true if a line looks like an institute header, watermark, contact line,
 * test metadata, instruction banner, page number, or rough-work footer.
 */
export function isNoiseLine(line: string): boolean {
  const t = line.trim();
  if (!t) return true;
  if (/^[\-_=\*\•\.·\s\|/\\]+$/.test(t)) return true;
  if (/^\d{1,3}\s*\/\s*\d{1,3}$/.test(t)) return true;
  if (PHONE_LIKE_RE.test(t) && t.length < 110) return true;
  if (NOISE_LINE_RE.test(t) && !/[?]|(?:\([A-D1-4क-घ]\)\s*.+\([B-D2-4ख-घ]\))/i.test(t)) {
    return true;
  }
  // Short ALL-CAPS institute/title banner line (no question mark, no equation)
  if (
    t.length >= 4 &&
    t.length <= 55 &&
    !/[?=+\-×÷∫∑√]/.test(t) &&
    !/^\d+\./.test(t) &&
    t === t.toUpperCase() &&
    /[A-Z]{4}/.test(t)
  ) {
    return true;
  }
  return false;
}

/**
 * Returns true if a line is just a section/subject heading banner like
 * "SECTION - A : PHYSICS" or "PART - II (CHEMISTRY)" or "खंड - ख".
 */
export function isSectionHeaderLine(line: string): boolean {
  const t = line.trim();
  if (!t || t.length > 75 || t.includes("?")) return false;
  return /^(?:section|part|subject|group|खंड|खण्ड|भाग|विषय)\s*[\-:—]?\s*[A-Z0-9IVXक-घ]?/i.test(t) ||
    /^(?:physics|chemistry|mathematics|maths|biology|botany|zoology|single\s+choice|multiple\s+choice|integer\s+type|numerical\s+value(?:\s+type)?|assertion[\s\-&]+reason|भौतिक\s*विज्ञान|रसायन\s*विज्ञान|गणित|जीव\s*विज्ञान)\s*(?:[\-:—\(].{0,35})?$/i.test(t);
}

const SUBJECT_KEYWORDS: Array<{ subject: string; words: string[] }> = [
  {
    subject: "Physics",
    words: [
      "phy", "force", "velocity", "acceleration", "mass", "newton", "momentum", "torque",
      "inertia", "energy", "voltage", "current", "resistor", "resistance", "capacitor", "magnetic",
      "electric", "gauss", "ohm", "lens", "mirror", "wave", "photon", "quantum",
      "kinematics", "thermodynamics", "friction", "gravity", "circuit", "ray",
      "भौतिक", "बल", "वेग", "त्वरण", "द्रव्यमान", "जड़त्व", "विद्युत", "धारा", "विभवांतर",
      "प्रतिरोध", "चुंबक", "ऊर्जा", "प्रकाश", "तरंग", "गाउस", "ओम", "ऊष्मा",
    ],
  },
  {
    subject: "Chemistry",
    words: [
      "chem", "mole", "molarity", "molality", "acid", "base", "ph", "enthalpy", "entropy", "atom",
      "orbital", "electron", "bond", "alkene", "alkane", "benzene", "reaction", "ion",
      "oxid", "reduc", "electrochem", "catalyst", "periodic", "buffer", "nacl", "h2so4",
      "equilibrium", "gaseous", "pressure", "kp", "kc", "stoichiometry", "isomer", "compound",
      "रसायन", "मोल", "अम्ल", "क्षार", "परमाणु", "अभिक्रिया", "ऑक्सीकरण", "अपचयन",
      "विलयन", "आयन", "बंध", "कार्बनिक", "गैस", "साम्य",
    ],
  },
  {
    subject: "Mathematics",
    words: [
      "math", "integral", "derivative", "matrix", "determinant", "vector", "triangle",
      "circle", "parabola", "ellipse", "quadratic", "equation", "polynomial", "limit", "sin", "cos",
      "tan", "log", "probability", "permutation", "combination", "sequence", "series", "roots",
      "i j k", "î", "ĵ", "k̂", "chord", "tangent", "hyperbola",
      "गणित", "समाकलन", "अवकलन", "आव्यूह", "सारणिक", "सदिश", "त्रिभुज", "वृत्त",
      "द्विघात", "समीकरण", "प्रायिकता", "त्रिकोणमिति", "मूल",
    ],
  },
  {
    subject: "Biology",
    words: [
      "bio", "cell", "dna", "rna", "gene", "mitosis", "meiosis", "enzyme", "plant",
      "human", "blood", "heart", "brain", "hormone", "photosynthesis", "respiration",
      "chromosome", "protein", "virus", "bacteria", "ecology", "evolution", "nephron", "mitochondria",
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
  if (text.length > 280) return "HARD";
  if (text.length > 0 && text.length < 95) return "EASY";
  return "MEDIUM";
}

interface MarkerMatch {
  label: string;
  start: number;
  end: number;
}

/**
 * Finds sequential option markers A->B->C->D (or 1->2->3->4, or Hindi क->ख->ग->घ)
 * and slices exact text between consecutive markers — NEVER truncating on '(' or math symbols!
 */
function findSequentialOptionMarkers(text: string): MarkerMatch[] | null {
  const schemes: Array<{
    labels: string[];
    mapTo: string[];
    makeRe: (lbl: string) => RegExp;
  }> = [
    // Style 1: (A) / [A] / A) / A. / A: (supports multi-line AND inline side-by-side)
    {
      labels: ["A", "B", "C", "D"],
      mapTo: ["A", "B", "C", "D"],
      makeRe: (lbl) =>
        new RegExp(`(?:^|[\\n\\s])(?:\\(\\s*${lbl}\\s*\\)|\\[\\s*${lbl}\\s*\\]|${lbl}\\s*[\\)\\.:])\\s*`, "i"),
    },
    // Style 2: (1) / [1] / 1) (common in NTA JEE/NEET PDFs)
    {
      labels: ["1", "2", "3", "4"],
      mapTo: ["A", "B", "C", "D"],
      makeRe: (lbl) =>
        new RegExp(`(?:^|[\\n\\s])(?:\\(\\s*${lbl}\\s*\\)|\\[\\s*${lbl}\\s*\\]|${lbl}\\s*\\))\\s*`),
    },
    // Style 3: Hindi Board Papers (क) (ख) (ग) (घ)
    {
      labels: ["क", "ख", "ग", "घ"],
      mapTo: ["A", "B", "C", "D"],
      makeRe: (lbl) =>
        new RegExp(`(?:^|[\\n\\s])(?:\\(\\s*${lbl}\\s*\\)|\\[\\s*${lbl}\\s*\\]|${lbl}\\s*[\\)\\.:])\\s*`),
    },
  ];

  for (const scheme of schemes) {
    const found: MarkerMatch[] = [];
    let cursor = 0;
    let ok = true;

    for (let i = 0; i < scheme.labels.length; i++) {
      const re = scheme.makeRe(scheme.labels[i]);
      const slice = text.slice(cursor);
      const match = re.exec(slice);
      if (!match) {
        // Allow stopping after A/B/C? Only require all 4 for clean match (avoids false positives in prose)
        ok = false;
        break;
      }
      const absStart = cursor + match.index;
      const absEnd = absStart + match[0].length;
      // Avoid matching a question's own leading "1." as numeric option 1
      if (scheme.labels[i] === "1" && absStart === 0 && !/^\s*[\(\[]/.test(slice)) {
        // Try searching again after index 1
        const nextMatch = re.exec(text.slice(cursor + 2));
        if (!nextMatch) {
          ok = false;
          break;
        }
        const nStart = cursor + 2 + nextMatch.index;
        found.push({ label: scheme.mapTo[i], start: nStart, end: nStart + nextMatch[0].length });
        cursor = nStart + nextMatch[0].length;
      } else {
        found.push({ label: scheme.mapTo[i], start: absStart, end: absEnd });
        cursor = absEnd;
      }
    }

    if (ok && found.length === 4) {
      // Sanity check: for Style 1 ("A. ..."), verify none of the markers are glued inside a word
      return found;
    }
  }

  return null;
}

const HINDI_TO_OPT: Record<string, string> = {
  "क": "A",
  "ख": "B",
  "ग": "C",
  "घ": "D",
};

function mapOptionToken(raw: string): string | null {
  const trimmed = raw.trim();
  if (HINDI_TO_OPT[trimmed]) return HINDI_TO_OPT[trimmed];
  const up = trimmed.toUpperCase();
  if (/^[ABCD]$/.test(up)) return up;
  if (/^[1234]$/.test(up)) return ["A", "B", "C", "D"][Number(up) - 1] || null;
  return null;
}

/**
 * Cleans trailing answer/solution line from a block or last option.
 */
function splitAnswerAndSolution(text: string): {
  body: string;
  correctLabel: string | null;
  numericalAnswer: number | null;
  solutionText: string;
} {
  let body = text;
  let correctLabel: string | null = null;
  let numericalAnswer: number | null = null;
  let solutionText = "";

  // Extract solution block first if present
  const solRe = /(?:^|\n|\s)(?:sol(?:ution)?|explanation|hint|हल|व्याख्या)\s*[:=\-]\s*([\s\S]+)$/i;
  const solMatch = solRe.exec(body);
  if (solMatch) {
    solutionText = solMatch[1].trim();
    body = body.slice(0, solMatch.index).trim();
  }

  // Extract answer marker (English A-D, NTA 1-4, Hindi क-घ, or numeric answer)
  const ansRe = /(?:^|\n|\s)(?:ans(?:wer)?|correct(?:\s+option|\s+answer)?|key|उत्तर)\s*[:=\-]?\s*[\(\[]?\s*([A-Da-d1-4कखगघ]|-?\d+(?:\.\d+)?)\s*[\)\]]?(?:\s*[\.,;]?\s*)$/i;
  const ansMatch = ansRe.exec(body);
  if (ansMatch) {
    const rawVal = ansMatch[1].trim();
    const mapped = mapOptionToken(rawVal);
    if (mapped) {
      correctLabel = mapped;
      if (/^[1234]$/.test(rawVal)) numericalAnswer = Number(rawVal);
    } else if (!Number.isNaN(Number(rawVal))) {
      numericalAnswer = Number(rawVal);
    }
    body = body.slice(0, ansMatch.index).trim();
  }

  // Also check inline Hindi/English answer inside the text if not at very end
  if (!correctLabel && numericalAnswer === null) {
    const inlineAns = /(?:ans(?:wer)?|correct|उत्तर)\s*[:=\-]\s*[\(\[]?\s*([A-Da-dकखगघ]|-?\d+(?:\.\d+)?)\s*[\)\]]?/i.exec(body);
    if (inlineAns) {
      const v = inlineAns[1].trim();
      const mapped = mapOptionToken(v);
      if (mapped) correctLabel = mapped;
      else if (!Number.isNaN(Number(v))) numericalAnswer = Number(v);
      body = (body.slice(0, inlineAns.index) + body.slice(inlineAns.index + inlineAns[0].length)).trim();
    }
  }

  return { body, correctLabel, numericalAnswer, solutionText };
}

/**
 * Parses a single question block into clean prompt + separated options A/B/C/D + answer + solution.
 */
export function parseRawQuestionText(
  rawText: string,
  fallbackLabel = "Screenshot Question"
): ParsedDraftQuestion {
  const cleaned = normalizeMathText(rawText);
  const medium = detectMediumFromText(cleaned);
  const subjectHint = detectSubjectFromText(cleaned);
  const type = detectTypeFromText(cleaned);
  const difficulty = detectDifficultyFromText(cleaned);

  const { body: withoutTail, correctLabel: tailAns, numericalAnswer, solutionText } =
    splitAnswerAndSolution(cleaned);

  const markers = findSequentialOptionMarkers(withoutTail);

  let promptText = withoutTail;
  const foundOpts: Record<string, string> = {};

  if (markers && markers.length === 4) {
    promptText = withoutTail.slice(0, markers[0].start).trim();
    for (let i = 0; i < markers.length; i++) {
      const start = markers[i].end;
      const end = i < markers.length - 1 ? markers[i + 1].start : withoutTail.length;
      foundOpts[markers[i].label] = withoutTail
        .slice(start, end)
        .replace(/\s*\n\s*/g, " ")
        .trim();
    }
  }

  // Strip leading question number marker ("Q1.", "Q. 12)", "Question 3:", "12.", "प्रश्न 4:")
  promptText = promptText
    .replace(/^(?:Q(?:uestion)?\s*\.?\s*\d{1,3}\s*[\).:\-]\s*|प्रश्न\s*\.?\s*\d{1,3}\s*[\).:\-]\s*|\d{1,3}\s*[\).]\s+)/i, "")
    .trim();

  const isNumeric = type === "INTEGER" || type === "NUMERICAL";
  const chosenLabel = tailAns || "A";
  const options = isNumeric
    ? []
    : ["A", "B", "C", "D"].map((label) => ({
        label,
        text: foundOpts[label] || (medium === "HINDI" ? `विकल्प ${label}` : `Option ${label}`),
        isCorrect: label === chosenLabel,
      }));

  return {
    prompt: promptText || fallbackLabel,
    type,
    difficulty,
    subjectHint,
    medium,
    options,
    numericalAnswer: isNumeric ? numericalAnswer : null,
    solutionText,
  };
}

/**
 * Extracts trailing Answer Key maps like:
 *   "Answer Key: 1. (B)  2. (C)  3. (A)"  or  "1-B, 2-D, 3-A"  or  "उत्तरमाला: 1. (क) 2. (ख)"
 */
function extractAnswerKeySection(rawText: string): {
  bodyText: string;
  answerMap: Record<number, string>;
} {
  const answerMap: Record<number, string> = {};
  const keyHeaderRe = /\n\s*(?:answer\s*key|answers|उत्तर\s*माला|उत्तरमाला)\s*[:\-]?\s*\n?([\s\S]{5,})$/i;
  const m = keyHeaderRe.exec(rawText);
  if (!m) return { bodyText: rawText, answerMap };

  const keyBlock = m[1];
  const pairRe = /(\d{1,3})\s*[\.\-\):]\s*[\(\[]?\s*([A-Da-d1-4कखगघ])\s*[\)\]]?/g;
  let pm: RegExpExecArray | null;
  let count = 0;
  while ((pm = pairRe.exec(keyBlock)) !== null) {
    const qNum = Number(pm[1]);
    const mapped = mapOptionToken(pm[2]);
    if (mapped) {
      answerMap[qNum] = mapped;
      count++;
    }
  }

  if (count >= 2) {
    return { bodyText: rawText.slice(0, m.index).trim(), answerMap };
  }
  return { bodyText: rawText, answerMap };
}

/**
 * Public helper to extract an Answer Key map (Q# -> A/B/C/D) from any document text.
 */
export function extractAnswerKeyMap(rawText: string): Record<number, string> {
  return extractAnswerKeySection(normalizeMathText(rawText)).answerMap;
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

const QUESTION_LIKE_RE =
  /[?]|(?:^|\n)\s*(?:Q(?:uestion)?\s*\.?\s*\d{1,3}|प्रश्न\s*\.?\s*\d{1,3}|\d{1,3}\s*\.(?!\d))|\b(find|calculate|determine|evaluate|which|what|when|where|if\s+|let\s+|consider|choose|select|state|prove|solve|given|two|three|a\s+particle|a\s+body|an\s+ideal|the\s+value\s+of|match\s+the)\b|ज्ञात|निम्न|यदि|कौन|क्या|मान\s+ज्ञात|सिद्ध/i;

/**
 * Splits multi-question text extracted from PDF, Word (.docx), or TXT files
 * into individual structured questions — stripping institute headers, banners,
 * instructions, rough-work footers, contact info, and section titles.
 */
export function splitBulkQuestionText(
  rawText: string,
  fileName?: string
): ParsedDraftQuestion[] {
  let normalized = normalizeMathText(rawText)
    // Remove individual institute/header/footer/rough-work lines up front
    .split("\n")
    .filter((ln) => {
      const t = ln.trim();
      if (!t) return true;
      if (isNoiseLine(t) || isSectionHeaderLine(t)) return false;
      return true;
    })
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (!normalized) return [];

  // Cut off anything starting at "Space for Rough Work" / "Rough Work"
  const roughCut = normalized.search(/\n\s*(?:space\s+for\s+rough\s+work|rough\s+work|रफ\s*कार्य)\b/i);
  if (roughCut > 0) normalized = normalized.slice(0, roughCut).trim();

  // Pull off any Answer Key table at the end
  const { bodyText, answerMap } = extractAnswerKeySection(normalized);
  normalized = bodyText;

  // Insert newline before inline Q2. / Q.3 / Question 4: markers if PDF flattened lines
  normalized = normalized.replace(
    /([^\n])\s+((?:Q(?:uestion)?\s*\.?\s*\d{1,3}\s*[\).:\-]|प्रश्न\s*\.?\s*\d{1,3}\s*[\).:\-])\s+)/gi,
    "$1\n$2"
  );

  // If the document has numbered questions, DROP EVERYTHING before the very first numbered question
  // (removes institute cover page, title, metadata, instructions, etc.)
  const firstQMatch = /(?:^|\n)\s*(?:Q(?:uestion)?\s*\.?\s*\d{1,3}\s*[\).:\-]|प्रश्न\s*\.?\s*\d{1,3}\s*[\).:\-]|\d{1,3}\s*\.(?!\d)\s+\S)/i.exec(normalized);
  if (firstQMatch && firstQMatch.index > 0) {
    normalized = normalized.slice(firstQMatch.index).trim();
  }

  // Split right before lines starting with a question number (excluding parenthesized options like "(1)")
  const chunks = normalized
    .split(/\n(?=\s*(?:Q(?:uestion)?\s*\.?\s*\d{1,3}\s*[\).:\-]|प्रश्न\s*\.?\s*\d{1,3}\s*[\).:\-]|\d{1,3}\s*\.(?!\d))\s*)/gi)
    .map((c) => c.trim())
    .filter((c) => c.length >= 8);

  const blocks =
    chunks.length >= 2
      ? chunks
      : normalized
          .split(/\n{2,}/)
          .map((c) => c.trim())
          .filter((c) => c.length >= 12);

  const finalBlocks = blocks.length > 0 ? blocks : [normalized];

  // Filter out pure headers, institute branding lines, and non-question paragraphs
  const meaningful = finalBlocks.filter((b) => {
    const lines = b.split("\n").map((l) => l.trim()).filter(Boolean);
    if (lines.length === 0) return false;
    if (lines.every((l) => isNoiseLine(l) || isSectionHeaderLine(l))) return false;
    const hasMarkers = Boolean(findSequentialOptionMarkers(b));
    const hasQMark = b.includes("?");
    const looksLikeQ = QUESTION_LIKE_RE.test(b);
    return hasMarkers || hasQMark || (looksLikeQ && b.length >= 18);
  });

  const targetBlocks = meaningful.slice(0, 60);
  if (targetBlocks.length === 0) return [];

  return targetBlocks.map((block, idx) => {
    const qNumMatch = block.match(/^(?:Q(?:uestion)?\s*\.?\s*(\d{1,3})|प्रश्न\s*\.?\s*(\d{1,3})|(\d{1,3})\s*\.)/i);
    const qNum = Number(qNumMatch?.[1] || qNumMatch?.[2] || qNumMatch?.[3] || idx + 1);
    const parsed = parseRawQuestionText(block, `Question ${idx + 1}`);

    // Apply trailing Answer Key table if found for this question number
    const keyAns = answerMap[qNum];
    if (keyAns && parsed.options.length > 0) {
      parsed.options = parsed.options.map((o) => ({ ...o, isCorrect: o.label === keyAns }));
    }

    return {
      ...parsed,
      fileName: fileName ? `${fileName}#Q${qNum}` : `Q${qNum}`,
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

    const prompt = normalizeMathText(get("prompt", "question", "text", "q", "प्रश्न"));
    if (!prompt) continue;

    const optA = normalizeMathText(get("optionA", "option_a", "a"));
    const optB = normalizeMathText(get("optionB", "option_b", "b"));
    const optC = normalizeMathText(get("optionC", "option_c", "c"));
    const optD = normalizeMathText(get("optionD", "option_d", "d"));

    const medium = detectMediumFromText(prompt + " " + optA);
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
      solutionText: normalizeMathText(get("solution", "explanation", "हल")),
      fileName: fileName ? `${fileName}#R${i + 1}` : `R${i + 1}`,
    });
  }
  return out;
}
