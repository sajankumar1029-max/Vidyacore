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
  let out = String(input || "")
    .replace(/\r\n?/g, "\n")
    // Decode literal escaped "\n" from AI/JSON strings (including "\nChoose", "\n[Given:")
    // without touching lowercase LaTeX commands (\nu, \neq, \nabla, \not, \neg, etc.)
    .replace(/\\n(?![a-z])/g, "\n");
  for (const [re, rep] of PDF_MATH_GLYPH_MAP) {
    out = out.replace(re, rep);
  }
  // Remove runs of 2+ empty standalone roman-numeral placeholders like "(I)\n\n(II)\n\n(III)"
  // produced when AI tries to list drawn chemical structures that are shown in the diagram.
  const preLines = out.split("\n");
  const isBareRoman = (s: string) => /^\(?(?:I|II|III|IV|V|VI|VII|VIII|IX|X)\)?\.?$/i.test(s.trim());
  const nonEmptyRomanCount = preLines.filter((l) => isBareRoman(l)).length;
  const cleanedLines =
    nonEmptyRomanCount >= 2 ? preLines.filter((l) => !isBareRoman(l)) : preLines;

  // Clean stray standalone PUA / combining-arrow-only lines dumped by PDF equation editors
  out = cleanedLines
    .map((line) => line.replace(/[ \t]{2,}/g, " ").trim())
    .filter((line) => !/^[\uF000-\uF8FF\u20D7\u02C6\s]*$/.test(line) || line === "")
    .map((line) =>
      line
        // Remove markdown underscore emphasis like "_correct_" outside math expressions
        .replace(/(?<![a-zA-Z0-9$_])_([A-Za-z][A-Za-z ]{0,24})_(?![a-zA-Z0-9$_])/g, "$1")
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

const DEVANAGARI_DIGITS = "०१२३४५६७८९";

/** Converts Devanagari numerals (०-९) to ASCII digits (0-9) for reliable Q#/option detection. */
export function normalizeDevanagariDigits(input: string): string {
  return String(input || "").replace(/[०-९]/g, (ch) => {
    const idx = DEVANAGARI_DIGITS.indexOf(ch);
    return idx >= 0 ? String(idx) : ch;
  });
}

const NOISE_LINE_RE =
  /\b(academy|institute|coaching|tutorials|public\s+school|vidyalaya|vidyacore|allen(?:\s+career)?|aakash|resonance|fiitjee|motion\s+(?:education|classes|academy|iit|foundation)|physics\s+wallah|bansal\s+classes|narayana|chaitanya|gurukul|career\s+point|pvt\.?\s*ltd|regd\.?|estd\.?|all\s+rights\s+reserved|copyright|www\.|https?:\/\/|\.com\b|\.in\b|\.org\b|email\s*:|e-mail|toll\s*free|mob(?:ile)?\s*:|ph(?:one)?\s*:|contact\s*:|max(?:imum)?\.?\s*marks|total\s+marks|time\s*allowed|duration\s*:|time\s*:\s*\d|date\s*:|roll\s*no|student(?:'s)?\s*name|name\s+of\s+(?:the\s+)?(?:student|candidate|institute)|enrol?l?ment\s*no|batch\s*:|paper\s*code|test\s*code|booklet\s*(?:code|no|series)|question\s+paper\s+code|general\s+instructions|important\s+instructions|read\s+the\s+following\s+instructions|all\s+questions\s+are\s+compulsory|do\s+not\s+open|use\s+(?:only\s+)?blue|mark\s+your\s+response|space\s+for\s+rough\s+work|rough\s+work|minor\s+test|major\s+test|part\s+test|full\s+syllabus\s+test|all\s+india\s+test\s+series|mock\s+test|practice\s+paper|test\s+series|session\s*:?\s*20\d{2}|attempt\s+all|marking\s+scheme|each\s+question\s+carries|no\s+negative\s+marking|negative\s+marking\s+for|page\s+\d+(?:\s*(?:of|\/)\s*\d+)?|marks\s+vs\.?\s*rank|rank\s+range|past\s+\d+\s+years?\s+trend|dream\s+big|aim\s+high|download\s+(?:our\s+)?app|scan\s+(?:the\s+)?qr|follow\s+us\s+on|subscribe\s+now|scholarship\s+test|admission\s+open|enroll\s+now|join\s+(?:our\s+)?telegram|whatsapp\s+us|t\.me\/)\b|©|रफ\s*कार्य|सामान्य\s*निर्देश|महत्वपूर्ण\s*निर्देश|सभी\s*प्रश्न\s*अनिवार्य|समय\s*:|पूर्णांक\s*:|दिनांक\s*:|अनुक्रमांक|विद्यार्थी\s*का\s*नाम/i;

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
  if (/\bpage\.?\s*no\.?\s*\d+/i.test(t) && t.length < 100) return true;
  if (PHONE_LIKE_RE.test(t) && t.length < 110) return true;
  // Never discard lines that clearly start a numbered question
  if (/^(?:Q(?:ue(?:s|stion)?)?\.?\s*\d|प्रश्न\s*\.?\s*\d|प्र\.?\s*\d|\d{1,3}\s*[\).])/i.test(normalizeDevanagariDigits(t))) {
    return false;
  }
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
 * Detects if a section banner line specifies a question type
 * (Single Correct, Multiple Correct, Integer, Numerical, Assertion-Reason, Match, Paragraph).
 */
export function detectSectionQuestionType(line: string): ParsedQuestionType | null {
  const t = line.trim().toLowerCase();
  if (!t || t.includes("?")) return null;
  if (
    /multiple\s*(?:correct|choice|option|answer)|one\s+or\s+more\s+(?:than\s+one|correct|options?)|more\s+than\s+one\s+(?:option|correct|answer)|multi[\s\-]*correct|\bmsq\b|may\s+have\s+more\s+than\s+one|एक\s*(?:से|या)\s*अधिक/.test(
      t
    )
  ) {
    return "MULTIPLE_CHOICE";
  }
  if (
    /integer\s*(?:type|value|answer|based|question|range|digit)|single[\s\-]*digit\s*(?:integer|answer|non[\s\-]*negative)|non[\s\-]*negative\s*integer|integral\s*value|\b0{1,2}\s*(?:to|\-|–)\s*0?9\b|पूर्णांक/.test(
      t
    )
  ) {
    return "INTEGER";
  }
  if (
    /numerical\s*(?:type|value|answer|based|question)|decimal\s*(?:type|value|answer|notation|place)|truncated\s*\/\s*rounded|rounded?\s*off\s+to|\bnat\b|संख्यात्मक/.test(
      t
    )
  ) {
    return "NUMERICAL";
  }
  if (
    /single\s*(?:correct|choice|option|answer)|only\s+one\s+(?:option|of\s+the|correct|answer)|one\s+option\s+(?:is\s+)?correct|one\s+and\s+only\s+one|\bscq\b|केवल\s+एक|एक\s+ही\s+विकल्प/.test(
      t
    )
  ) {
    return "SINGLE_CHOICE";
  }
  if (/(?:assertion[\s\-&]+reason|अभिकथन)/.test(t)) {
    return "ASSERTION_REASON";
  }
  if (/(?:match\s+the\s+(?:following|column)|matrix\s*match|सुमेलित|स्तंभ\s*मिलान)/.test(t)) {
    return "MATCH_FOLLOWING";
  }
  if (/(?:linked\s+comprehension|comprehension\s+type|paragraph\s+(?:type|based)|गद्यांश)/.test(t)) {
    return "PARAGRAPH";
  }
  return null;
}

/**
 * Detects if a section banner line specifies a subject.
 */
export function detectSectionSubject(line: string): string | null {
  const t = line.trim();
  if (!t || t.includes("?") || t.length > 120) return null;
  if (/\b(physics|भौतिक)\b/i.test(t)) return "Physics";
  if (/\b(chemistry|रसायन)\b/i.test(t)) return "Chemistry";
  if (/\b(mathematics|maths|गणित)\b/i.test(t)) return "Mathematics";
  if (/\b(biology|botany|zoology|जीव)\b/i.test(t)) return "Biology";
  return null;
}

/**
 * Returns true if a line is just a section/subject/question-type heading or instruction banner like
 * "SECTION - A : PHYSICS", "ONE OR MORE THAN ONE CORRECT", "The answer to each question is a SINGLE DIGIT INTEGER (0-9)", or "खंड - ख".
 * Carefully avoids matching normal question sentences like "Particle of mass m..." or "Group 14 elements...".
 */
export function isSectionHeaderLine(line: string): boolean {
  const t = line.trim();
  if (!t || t.length > 320 || t.includes("?")) return false;
  if (/^\s*(?:Q(?:ue(?:s|stion)?)?\.?\s*\d|प्रश्न\s*\d|प्र\.?\s*\d|\d{1,3}\s*[\).])/i.test(normalizeDevanagariDigits(t))) {
    return false;
  }
  if (
    t.length <= 95 &&
    /^(?:section|part|group|खंड|खण्ड|भाग)\s*(?:[\-:—]\s*[A-Z0-9IVXक-घ]{1,4}|\s+[A-D1-9IVXक-घ]{1,3})(?:\s*[\-:—\(].{0,65})?$/i.test(
      t
    )
  ) {
    return true;
  }
  if (t.length <= 95 && /^subject\s*[:\-—]\s*.{2,50}$/i.test(t)) {
    return true;
  }
  if (
    t.length <= 95 &&
    /^(?:physics|chemistry|mathematics|maths|biology|botany|zoology|भौतिक\s*विज्ञान|रसायन\s*विज्ञान|गणित|जीव\s*विज्ञान)\s*(?:[\-:—\(].{0,55})?$/i.test(
      t
    )
  ) {
    return true;
  }
  if (detectSectionQuestionType(t) !== null) {
    // Only treat long lines (>95 chars) as instruction headers if they look like exam instructions
    if (t.length <= 95) return true;
    if (/\b(section|question|each\s+question|option|correct|answer|ranging|inclusive|rounded|decimal|marks|attempt)\b|प्रश्न|विकल्प|उत्तर/i.test(t)) {
      return true;
    }
  }
  return false;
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
  if (lower.includes("match the following") || lower.includes("column i") || lower.includes("column-i") || lower.includes("सुमेलित") || lower.includes("स्तंभ मिलान")) return "MATCH_FOLLOWING";
  if (lower.includes("passage") || lower.includes("comprehension") || lower.includes("गद्यांश")) return "PARAGRAPH";
  if (
    /more\s+than\s+one|one\s+or\s+more|multiple\s*(?:correct|choice|option|answer)|may\s+have\s+more\s+than\s+one|\bmsq\b|select\s+all\s+correct|which\s+of\s+the\s+following\s+(?:statements?|options?|relations?)\s+are\s+(?:true|correct)|एक\s*(?:से|या)\s*अधिक/.test(
      lower
    )
  ) {
    return "MULTIPLE_CHOICE";
  }
  if (
    /nearest\s+integer|integral\s+value|integer\s+(?:value|type|answer|from\s+0|ranging)|single[\s\-]*digit\s*(?:integer|non[\s\-]*negative)|non[\s\-]*negative\s*integer|in\s+integer|\b0{1,2}\s*(?:to|\-|–)\s*0?9\b|पूर्णांक/.test(
      lower
    )
  ) {
    return "INTEGER";
  }
  if (
    /numerical\s+(?:value|type|answer)|decimal\s+(?:place|value|notation)|rounded?\s+off|round\s+off|two\s+decimal|truncated|\bnat\b|संख्यात्मक/.test(
      lower
    )
  ) {
    return "NUMERICAL";
  }
  return "SINGLE_CHOICE";
}

const NUMERIC_PROMPT_CUE_RE =
  /_{2,}|\.{4,}|\b(is\s+equal\s+to\s*_+|value\s+of\s+[a-zα-ωθλμ]\s+is|find\s+the\s+(?:value|number|sum|ratio|magnitude|minimum|maximum|total|integral)|calculate\s+the\s+(?:value|number|sum|magnitude|ratio)|determine\s+the\s+(?:value|number|sum)|number\s+of\s+[a-z]+|how\s+many|nearest\s+integer|integral\s+value|numerical\s+value|fill\s+in\s+the\s+blank|in\s+(?:m\/s|cm|kg|joule|volt|ampere|ohm|kelvin|atm|sec|hz|nm|ev|kcal)\s*\.?\s*$)|का\s+मान|की\s+संख्या|कितने\s+/i;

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
  const norm = normalizeDevanagariDigits(text);
  const schemes: Array<{
    labels: string[];
    mapTo: string[];
    makeRe: (lbl: string) => RegExp;
  }> = [
    // Style 1: (A) / [A] / A) / A. / A: (supports multi-line, inline, and tight parenthesized markers)
    {
      labels: ["A", "B", "C", "D"],
      mapTo: ["A", "B", "C", "D"],
      makeRe: (lbl) =>
        new RegExp(`(?:(?:^|[\\n\\s\\t,;])(?:\\(\\s*${lbl}\\s*\\)|\\[\\s*${lbl}\\s*\\]|${lbl}\\s*[\\)\\.:])|(?:\\(\\s*${lbl}\\s*\\)|\\[\\s*${lbl}\\s*\\]))\\s*`, "i"),
    },
    // Style 2: (1) / [1] / 1) / 1. (common in NTA JEE/NEET & Hindi PDFs, Devanagari normalized)
    {
      labels: ["1", "2", "3", "4"],
      mapTo: ["A", "B", "C", "D"],
      makeRe: (lbl) =>
        new RegExp(`(?:(?:^|[\\n\\s\\t,;])(?:\\(\\s*${lbl}\\s*\\)|\\[\\s*${lbl}\\s*\\]|${lbl}\\s*[\\)\\.])|(?:\\(\\s*${lbl}\\s*\\)|\\[\\s*${lbl}\\s*\\]))\\s*`),
    },
    // Style 3: Hindi Board Papers (क) (ख) (ग) (घ)
    {
      labels: ["क", "ख", "ग", "घ"],
      mapTo: ["A", "B", "C", "D"],
      makeRe: (lbl) =>
        new RegExp(`(?:(?:^|[\\n\\s\\t,;])(?:\\(\\s*${lbl}\\s*\\)|\\[\\s*${lbl}\\s*\\]|${lbl}\\s*[\\)\\.:])|(?:\\(\\s*${lbl}\\s*\\)|\\[\\s*${lbl}\\s*\\]))\\s*`),
    },
  ];

  for (const scheme of schemes) {
    const found: MarkerMatch[] = [];
    let cursor = 0;
    let ok = true;

    for (let i = 0; i < scheme.labels.length; i++) {
      const re = scheme.makeRe(scheme.labels[i]);
      const slice = norm.slice(cursor);
      let match = re.exec(slice);
      if (!match) {
        ok = false;
        break;
      }
      let absStart = cursor + match.index;
      let absEnd = absStart + match[0].length;
      // Avoid matching a question's own leading "1." or "1)" as numeric option 1
      if (scheme.labels[i] === "1" && absStart === 0 && !/^\s*[\(\[]/.test(slice)) {
        const nextMatch = re.exec(norm.slice(cursor + 2));
        if (!nextMatch) {
          ok = false;
          break;
        }
        absStart = cursor + 2 + nextMatch.index;
        absEnd = absStart + nextMatch[0].length;
      }
      // Guard Style 1 "A." / "B." from falsely matching inside units/acronyms like "e.g." or "V.A."
      const rawToken = norm.slice(absStart, absEnd).trim();
      if (/^[A-D]\.$/.test(rawToken) && absStart > 0 && /[A-Za-z0-9]$/.test(norm[absStart - 1])) {
        const retry = re.exec(norm.slice(absEnd));
        if (!retry) {
          ok = false;
          break;
        }
        absStart = absEnd + retry.index;
        absEnd = absStart + retry[0].length;
      }
      // Guard numeric options like "1. 2. 3." inside a math equation (require option "1" to be after at least 6 chars of question)
      if (scheme.labels[i] === "1" && absStart < 6) {
        const retry = re.exec(norm.slice(absEnd));
        if (!retry) {
          ok = false;
          break;
        }
        absStart = absEnd + retry.index;
        absEnd = absStart + retry[0].length;
      }
      found.push({ label: scheme.mapTo[i], start: absStart, end: absEnd });
      cursor = absEnd;
    }

    if (ok && found.length === 4) {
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

export interface AnswerKeyEntry {
  kind: "single" | "multi" | "number";
  labels?: string[];
  value?: number;
  isInteger?: boolean;
}

/**
 * Parses an answer token such as "(B)", "A, C", "ABD", "1,3", "क, ग", "5", or "12.5".
 */
function parseAnswerTokenValue(raw: string): AnswerKeyEntry | null {
  const cleaned = raw.trim().replace(/^[\(\[]+|[\)\]]+$/g, "").trim();
  if (!cleaned) return null;

  // Compact multi-letter option string like "ABD" or "ac"
  if (/^[A-Da-d]{2,4}$/.test(cleaned)) {
    const labels = Array.from(new Set(cleaned.toUpperCase().split("")));
    return { kind: "multi", labels };
  }

  // Separated multi-option list like "A, B, D" or "1,3" or "क, ग" or "A & C"
  if (/[,;&\s]+/.test(cleaned)) {
    const parts = cleaned.split(/[,;&\s]+/).map((p) => p.trim()).filter(Boolean);
    const mapped = parts.map((p) => mapOptionToken(p));
    if (parts.length >= 2 && mapped.every((m): m is string => m !== null)) {
      const uniq = Array.from(new Set(mapped));
      return uniq.length >= 2
        ? { kind: "multi", labels: uniq }
        : { kind: "single", labels: uniq };
    }
  }

  // Pure numeric value (decimal, negative, 0, or >4 cannot be an option marker)
  if (/^-?\d+(?:\.\d+)?$/.test(cleaned)) {
    const n = Number(cleaned);
    if (!Number.isNaN(n)) {
      if (/^[1234]$/.test(cleaned)) {
        // Ambiguous: single-digit 1-4 can be NTA option index OR integer answer.
        // Return single option label AND attach numeric value so caller decides from question type/options!
        return {
          kind: "single",
          labels: [["A", "B", "C", "D"][n - 1]],
          value: n,
          isInteger: true,
        };
      }
      return {
        kind: "number",
        value: n,
        isInteger: Number.isInteger(n),
      };
    }
  }

  const single = mapOptionToken(cleaned);
  if (single) return { kind: "single", labels: [single] };
  return null;
}

/**
 * Cleans trailing answer/solution line from a block or last option.
 */
function splitAnswerAndSolution(text: string): {
  body: string;
  answerEntry: AnswerKeyEntry | null;
  solutionText: string;
} {
  let body = text;
  let answerEntry: AnswerKeyEntry | null = null;
  let solutionText = "";

  // Extract solution block first if present
  const solRe = /(?:^|\n|\s)(?:sol(?:ution)?|explanation|hint|हल|व्याख्या)\s*[:=\-]\s*([\s\S]+)$/i;
  const solMatch = solRe.exec(body);
  if (solMatch) {
    solutionText = solMatch[1].trim();
    body = body.slice(0, solMatch.index).trim();
  }

  // Extract answer marker (supports single "B", multi "A, C" / "ABD" / "1,3" / "क, ग", or numeric "5" / "12.5")
  const ansRe =
    /(?:^|\n|\s)(?:ans(?:wer)?|correct(?:\s+option|\s+answer)?|key|उत्तर)\s*[:=\-]?\s*[\(\[]?\s*([A-Da-d1-4कखगघ](?:\s*[,;&\s]\s*[A-Da-d1-4कखगघ]){1,3}|[A-Da-d]{2,4}|[A-Da-d1-4कखगघ]|-?\d+(?:\.\d+)?)\s*[\)\]]?(?:\s*[\.,;]?\s*)$/i;
  const ansMatch = ansRe.exec(body);
  if (ansMatch) {
    answerEntry = parseAnswerTokenValue(ansMatch[1]);
    body = body.slice(0, ansMatch.index).trim();
  }

  // Also check inline Hindi/English answer inside the text if not at very end
  if (!answerEntry) {
    const inlineAns =
      /(?:ans(?:wer)?|correct|उत्तर)\s*[:=\-]\s*[\(\[]?\s*([A-Da-d1-4कखगघ](?:\s*[,;&]\s*[A-Da-d1-4कखगघ]){1,3}|[A-Da-d]{2,4}|[A-Da-dकखगघ]|-?\d+(?:\.\d+)?)\s*[\)\]]?/i.exec(
        body
      );
    if (inlineAns) {
      answerEntry = parseAnswerTokenValue(inlineAns[1]);
      body = (
        body.slice(0, inlineAns.index) +
        body.slice(inlineAns.index + inlineAns[0].length)
      ).trim();
    }
  }

  return { body, answerEntry, solutionText };
}

/**
 * Applies a parsed AnswerKeyEntry onto a draft question — automatically upgrading
 * MULTIPLE_CHOICE (with all correct options ticked) or INTEGER/NUMERICAL (clearing fake options).
 */
export function applyAnswerKeyEntry(
  draft: ParsedDraftQuestion,
  entry: AnswerKeyEntry
): ParsedDraftQuestion {
  const next: ParsedDraftQuestion = { ...draft };

  if (entry.kind === "multi" && entry.labels && entry.labels.length >= 2) {
    next.type = "MULTIPLE_CHOICE";
    next.numericalAnswer = null;
    if (next.options.length > 0) {
      next.options = next.options.map((o) => ({
        ...o,
        isCorrect: entry.labels!.includes(o.label),
      }));
    }
    return next;
  }

  if (entry.kind === "number" && typeof entry.value === "number") {
    next.type = entry.isInteger ? "INTEGER" : "NUMERICAL";
    next.options = [];
    next.numericalAnswer = entry.value;
    return next;
  }

  if (entry.kind === "single") {
    const hasPlaceholderOpts =
      next.options.length > 0 &&
      next.options.every((o) => /^(?:Option|विकल्प)\s+[A-D]$/i.test(o.text.trim()));
    // If question is INTEGER/NUMERICAL (or has no real options and looks numeric) and entry carries a numeric 1-4 value
    if (
      typeof entry.value === "number" &&
      (next.type === "INTEGER" ||
        next.type === "NUMERICAL" ||
        (hasPlaceholderOpts && NUMERIC_PROMPT_CUE_RE.test(next.prompt)))
    ) {
      next.type = Number.isInteger(entry.value) ? "INTEGER" : "NUMERICAL";
      next.options = [];
      next.numericalAnswer = entry.value;
      return next;
    }
    if (entry.labels && entry.labels[0] && next.options.length > 0) {
      next.options = next.options.map((o) => ({
        ...o,
        isCorrect: o.label === entry.labels![0],
      }));
    }
  }

  return next;
}

/**
 * Parses a single question block into clean prompt + type (Single/Multiple/Integer/Numerical) +
 * separated options A/B/C/D + answer + solution.
 */
export function parseRawQuestionText(
  rawText: string,
  fallbackLabel = "Screenshot Question",
  hints?: { defaultType?: ParsedQuestionType | null; defaultSubject?: string | null }
): ParsedDraftQuestion {
  const cleaned = normalizeMathText(rawText);
  const medium = detectMediumFromText(cleaned);
  const detectedSubj = detectSubjectFromText(cleaned);
  const subjectHint =
    detectedSubj !== "General" ? detectedSubj : hints?.defaultSubject || "General";
  const difficulty = detectDifficultyFromText(cleaned);

  const { body: withoutTail, answerEntry, solutionText } =
    splitAnswerAndSolution(cleaned);

  const markers = findSequentialOptionMarkers(withoutTail);
  const hasOptions = Boolean(markers && markers.length === 4);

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

  // Strip leading question number marker ("Q1.", "Q1 ", "Que. 12)", "Question 3:", "12.", "12)", "प्रश्न 4:", "प्र. 4", "१.")
  promptText = promptText
    .replace(
      /^(?:Q(?:ue(?:s|stion)?)?\s*\.?\s*[\d०-९]{1,3}\s*(?:[\).:\-]\s*|\s+)|प्रश्न\s*\.?\s*[\d०-९]{1,3}\s*(?:[\).:\-]\s*|\s+)|प्र\s*\.?\s*[\d०-९]{1,3}\s*(?:[\).:\-]\s*|\s+)|[\d०-९]{1,3}\s*[\).\]]\s*)/i,
      ""
    )
    .trim();

  // Determine exact question type: explicit text > multiple/numeric answer > section header > smart no-options cue
  const explicitType = detectTypeFromText(cleaned);
  let type: ParsedQuestionType = "SINGLE_CHOICE";

  if (explicitType !== "SINGLE_CHOICE") {
    type = explicitType;
  } else if (answerEntry?.kind === "multi") {
    type = "MULTIPLE_CHOICE";
  } else if (answerEntry?.kind === "number") {
    type = answerEntry.isInteger ? "INTEGER" : "NUMERICAL";
  } else if (hints?.defaultType) {
    type = hints.defaultType;
  } else if (!hasOptions && NUMERIC_PROMPT_CUE_RE.test(promptText)) {
    type = /decimal|round(?:ed)?\s+off/i.test(promptText) ? "NUMERICAL" : "INTEGER";
  }

  // Safety: if a question has 4 real options (A/B/C/D) AND section wasn't strictly INTEGER/NUMERICAL, don't erase them
  if (hasOptions && (type === "INTEGER" || type === "NUMERICAL") && answerEntry?.kind !== "number") {
    type = hints?.defaultType === "MULTIPLE_CHOICE" ? "MULTIPLE_CHOICE" : "SINGLE_CHOICE";
  }

  const isNumeric = type === "INTEGER" || type === "NUMERICAL";
  const options = isNumeric
    ? []
    : ["A", "B", "C", "D"].map((label) => ({
        label,
        text: foundOpts[label] || (medium === "HINDI" ? `विकल्प ${label}` : `Option ${label}`),
        isCorrect: false,
      }));

  let draft: ParsedDraftQuestion = {
    prompt: promptText || fallbackLabel,
    type,
    difficulty,
    subjectHint,
    medium,
    options,
    numericalAnswer:
      isNumeric && answerEntry && typeof answerEntry.value === "number"
        ? answerEntry.value
        : null,
    solutionText,
  };

  if (answerEntry) {
    draft = applyAnswerKeyEntry(draft, answerEntry);
  }

  return draft;
}

/**
 * Extracts trailing Answer Key tables supporting:
 *   - Single correct: "1. (B)  2. (C)"
 *   - Multiple correct: "5. (A, B, D)  6. ACD  7. 1,3"
 *   - Integer / Numerical: "21. 5  22. 12.5  23. -4"
 */
function extractAnswerKeySection(rawText: string): {
  bodyText: string;
  answerEntries: Record<number, AnswerKeyEntry>;
} {
  const answerEntries: Record<number, AnswerKeyEntry> = {};
  const keyHeaderRe = /(?:^|\n)\s*(?:answer\s*key|answers?\s*key|answers|उत्तर\s*माला|उत्तरमाला)\s*[:\-]?\s*\n?([\s\S]{4,})$/i;
  const m = keyHeaderRe.exec(rawText);
  if (!m) return { bodyText: rawText, answerEntries };

  // If a Hints & Solutions section follows the Answer Key table, split it off cleanly
  // so solution text isn't misread as answer key pairs.
  let keyText = m[1];
  const trailingSolIdx = keyText.search(
    /(?:^|\n)\s*(?:hints?\s*(?:&|and)\s*solutions?|detailed\s+solutions?|solutions?|explanations?|हल\s*(?:एवं|व)\s*व्याख्या|व्याख्यात्मक\s*हल|हल)\s*[:\-]?\s*\n/i
  );
  let afterKeyTail = "";
  if (trailingSolIdx >= 0) {
    afterKeyTail = "\n" + keyText.slice(trailingSolIdx);
    keyText = keyText.slice(0, trailingSolIdx);
  }

  // Normalize "(A)(C)" / "(A) (C)" into "(A, C)" and "(04)" into "4" before tokenizing
  const keyBlock = normalizeDevanagariDigits(keyText)
    .replace(/\(([A-Da-d])\)\s*(?=\([A-Da-d]\))/g, "($1,")
    .replace(/,\s*\(/g, ", ");

  const rawPairs: Array<{ qNum: number; raw: string; entry: AnswerKeyEntry }> = [];
  const pairRe =
    /(\d{1,3})\s*[\.\-\):]\s*[\(\[]?\s*([A-Da-d1-4कखगघ](?:\s*[,;&]\s*[A-Da-d1-4कखगघ](?!\s*[\.\-:]|\s*\d+\s*\))){1,3}|[A-Da-d]{2,4}|[A-Da-dकखगघ]|-?\d+(?:\.\d+)?)\s*[\)\]]?/g;
  let pm: RegExpExecArray | null;
  while ((pm = pairRe.exec(keyBlock)) !== null) {
    const qNum = Number(pm[1]);
    const raw = pm[2].trim();
    const entry = parseAnswerTokenValue(raw);
    if (qNum >= 1 && qNum <= 250 && entry) {
      rawPairs.push({ qNum, raw, entry });
    }
  }

  // If the Answer Key uses letter options (A/B/C/D or क/ख/ग/घ), then ANY pure-digit
  // entry (including 1, 2, 3, 4 or 04) is unambiguously an INTEGER/NUMERICAL answer!
  const hasLetterAnswers = rawPairs.some((p) => /[A-Da-dकखगघ]/.test(p.raw));
  for (const p of rawPairs) {
    if (
      hasLetterAnswers &&
      /^-?\d+(?:\.\d+)?$/.test(p.raw) &&
      typeof p.entry.value === "number"
    ) {
      answerEntries[p.qNum] = {
        kind: "number",
        value: p.entry.value,
        isInteger: Number.isInteger(p.entry.value),
      };
    } else {
      answerEntries[p.qNum] = p.entry;
    }
  }

  if (rawPairs.length >= 2) {
    return {
      bodyText: (rawText.slice(0, m.index).trim() + afterKeyTail).trim(),
      answerEntries,
    };
  }
  return { bodyText: rawText, answerEntries };
}

/**
 * Returns true if a line looks like a standard MCQ / Assertion-Reason / Statement option
 * choice (e.g. "2. Both (A) and (R) are true but (R) is NOT the correct explanation of (A).")
 * so splitters NEVER turn options into separate fake question cards.
 */
export function isOptionChoiceLine(rawLine: string): boolean {
  const t = normalizeDevanagariDigits(String(rawLine || "").trim())
    .replace(/^(?:[\(\[]?[1-4A-Da-dक-घ][\)\].:\-]\s+)/, "")
    .trim();
  if (!t) return false;
  return (
    /^(?:both\s*(?:\(?\s*[aA]\s*\)?|assertion)|assertion\s*\(?\s*[aA]\s*\)?\s+is|reason\s*\(?\s*[rR]\s*\)?\s+is|\(?\s*[aA]\s*\)?\s+is\s+(?:true|false|correct|incorrect)|both\s+statement\s*[\-\s]*(?:i|1)\s+and|statement\s*[\-\s]*(?:i|1)\s+is\s+(?:true|false|correct|incorrect)|both\s+\(?[1-4a-d]\)?\s+and\s+\(?[1-4a-d]\)?|neither\s+\(?[1-4a-d]\)?\s+nor|none\s+of\s+(?:the\s+above|these)|all\s+of\s+(?:the\s+above|these)|only\s+(?:statement\s*)?(?:i|ii|1|2|\([a-d]\))\s*(?:is|are|\b))/i.test(
      t
    ) ||
    /^(?:\(?\s*[aA]\s*\)?\s*(?:और|तथा)\s*\(?\s*[rR]\s*\)?\s*दोनों|\(?\s*[aA]\s*\)?\s*(?:सत्य|असत्य|सही|गलत)\s*है|कथन\s*(?:I|II|1|2)\s*(?:और|तथा|सत्य|असत्य|सही|गलत)|उपर्युक्त\s*में\s*से\s*(?:कोई\s*नहीं|सभी))/i.test(
      t
    )
  );
}

/**
 * Splits a block of numbered Solutions / Hints & Solutions into per-question
 * `solutionText` and optional inline answer entries (e.g. "1. (B) Since F=ma...").
 */
function parseSolutionItemsBlock(block: string): {
  solutions: Record<number, string>;
  answerEntries: Record<number, AnswerKeyEntry>;
} {
  const solutions: Record<number, string> = {};
  const answerEntries: Record<number, AnswerKeyEntry> = {};
  let normalized = normalizeDevanagariDigits(block).trim();
  if (!normalized) return { solutions, answerEntries };

  // Re-insert line breaks when PDF text extraction collapsed inline markers onto one line
  // e.g. "...= 5 m/s. Sol. 2: ..." or "...= 6 N. Q2. (C) ..." or "...(A). 2. (C) ..."
  normalized = normalized
    .replace(/([\.?!\)\]])\s+((?:Sol(?:ution)?|Hint|Explanation|Q(?:ue(?:s|stion)?)?|Ans(?:wer)?)\s*\.?\s*\d{1,3}\s*[\).:\-])/gi, "$1\n$2")
    .replace(/([\.?!\)\]])\s+(\d{1,3}\s*[\).:\-]\s*(?:Ans(?:wer)?\s*\.?\s*)?[\(\[]\s*[A-Da-d1-4क-घ](?:\s*[,;&]\s*[A-Da-d1-4क-घ]){0,3}\s*[\)\]])/gi, "$1\n$2")
    .replace(/([^\n])\s+(Sol(?:ution)?\s*\.?\s*\d{1,3}\s*[\).:\-])/gi, "$1\n$2");

  const startRe =
    /(?:^|\n)\s*(?:(?:Q(?:ue(?:s|stion)?)?|Sol(?:ution)?|Hint|Explanation|Ans(?:wer)?|प्रश्न|प्र|हल|व्याख्या)\.?\s*(\d{1,3})\s*(?:[\).:\-]\s*|\s+)|(\d{1,3})\s*[\).:\-]\s*(?=[A-Za-z\(\[$\u0900-\u097F\-]))/gi;

  const matches: Array<{ qNum: number; index: number; end: number; isExplicit: boolean }> = [];
  let sm: RegExpExecArray | null;
  while ((sm = startRe.exec(normalized)) !== null) {
    const qNum = Number(sm[1] || sm[2]);
    const isExplicit = Boolean(sm[1]);
    if (qNum >= 1 && qNum <= 250) {
      matches.push({ qNum, index: sm.index, end: sm.index + sm[0].length, isExplicit });
    }
  }

  // Require monotonically sensible grouping: ignore numbered step bullets inside a solution
  const filtered: typeof matches = [];
  for (let i = 0; i < matches.length; i++) {
    const cur = matches[i];
    const prev = filtered[filtered.length - 1];
    if (
      !prev ||
      cur.qNum > prev.qNum ||
      (cur.isExplicit && cur.qNum >= prev.qNum) ||
      (cur.qNum === 1 && prev.qNum > 5)
    ) {
      filtered.push(cur);
    }
  }

  for (let i = 0; i < filtered.length; i++) {
    const cur = filtered[i];
    const nextStart = i < filtered.length - 1 ? filtered[i + 1].index : normalized.length;
    let content = normalized.slice(cur.end, nextStart).trim();

    // 1. Check leading explicit answer right after Q# (e.g. "1. (B) Using F=ma..." or "1. Ans: (2)")
    //    NEVER match bare option-list runs like "1) 1/2  2) -1/2" or prose starting with "(A) is true".
    const leadExplicitAnsRe =
      /^(?:ans(?:wer)?|key|correct(?:\s+option|\s+answer)?|उत्तर)\s*\.?\s*[:=\-]\s*[\(\[]?\s*([A-Da-d1-4कखगघ](?:\s*[,;&]\s*[A-Da-d1-4कखगघ]){0,3}|[A-Da-d]{2,4}|-?\d+(?:\.\d+)?)\s*[\)\]]?(?=\s|$|[\.;\n])/i;
    const leadParenAnsRe =
      /^[\(\[]\s*([A-Da-d1-4कखगघ](?:\s*[,;&]\s*[A-Da-d1-4कखगघ]){0,3}|[A-Da-d]{2,4}|-?\d+(?:\.\d+)?)\s*[\)\]]\s*(?:[\.:\-]\s*|\n\s*|\s+(?=[A-Za-z$\u0900-\u097F]))/i;
    const leam = leadExplicitAnsRe.exec(content);
    if (leam) {
      const parsedEntry = parseAnswerTokenValue(leam[1]);
      if (parsedEntry) answerEntries[cur.qNum] = parsedEntry;
      content = content.slice(leam[0].length).trim();
    } else {
      const lpam = leadParenAnsRe.exec(content);
      const afterParen = lpam ? content.slice(lpam[0].length).trim() : "";
      const looksLikeAssertionOrOption =
        /^(?:is\s+(?:true|false|correct|incorrect)|and\s*\(?\s*r\s*\)?|both\s+\(?a\)?|\d+\s*[\)\]])/i.test(
          afterParen
        );
      if (lpam && !looksLikeAssertionOrOption) {
        const parsedEntry = parseAnswerTokenValue(lpam[1]);
        if (parsedEntry) answerEntries[cur.qNum] = parsedEntry;
        content = afterParen;
      }
    }

    // 2. Narayana / Allen / Resonance format: repeated question + options, then "KEY: 2" / "Ans: B" / "SOL: ..."
    const internalSolRe =
      /(?:^|\n|\s)(?:sol(?:ution)?|explanation|hint|हल|व्याख्या)\s*\.?\s*[:=\-]\s*/i;
    const internalKeyRe =
      /(?:^|\n|\s)(?:key|ans(?:wer)?|correct(?:\s+option|\s+answer)?|उत्तर)\s*\.?\s*[:=\-]\s*[\(\[]?\s*([A-Da-d1-4कखगघ](?:\s*[,;&]\s*[A-Da-d1-4कखगघ]){0,3}|[A-Da-d]{2,4}|-?\d+(?:\.\d+)?)\s*[\)\]]?(?=\s|$|[\.,;\n])/i;

    const solMarker = internalSolRe.exec(content);
    const keyMarker = internalKeyRe.exec(content);

    if (keyMarker && (!solMarker || keyMarker.index <= solMarker.index + 80)) {
      if (!answerEntries[cur.qNum]) {
        const parsedEntry = parseAnswerTokenValue(keyMarker[1]);
        if (parsedEntry) answerEntries[cur.qNum] = parsedEntry;
      }
    }

    if (solMarker) {
      // Drop everything BEFORE "SOL:" / "Sol." (removes repeated question stem & broken 1) 2) 3) 4) options!)
      content = content.slice(solMarker.index + solMarker[0].length).trim();
    } else if (keyMarker) {
      // Remove the KEY line cleanly if no explicit SOL marker exists
      content = (
        content.slice(0, keyMarker.index) +
        "\n" +
        content.slice(keyMarker.index + keyMarker[0].length)
      ).trim();
    }

    // Strip any trailing leaked Assertion-Reason options block belonging to the next question
    content = content
      .replace(/\n\s*(?:both\s*\(?\s*a\s*\)?\s*and\s*\(?\s*r\s*\)?[\s\S]*)$/i, "")
      .replace(/^(?:sol(?:ution)?|explanation|hint|हल|व्याख्या)\s*\.?\s*[:=\-]?\s*/i, "")
      .split("\n")
      .filter((ln) => !isNoiseLine(ln))
      .join("\n")
      .trim();

    if (content) {
      solutions[cur.qNum] = solutions[cur.qNum]
        ? `${solutions[cur.qNum]}\n${content}`
        : content;
    }
  }

  return { solutions, answerEntries };
}

/**
 * Extracts a trailing "Hints & Solutions" / "Solutions" / "Explanations" / "हल" section
 * from a combined Question + Solution paper (even when PDF text collapsed the header newline!).
 */
function extractSolutionsSection(rawText: string): {
  bodyText: string;
  solutions: Record<number, string>;
  answerEntries: Record<number, AnswerKeyEntry>;
} {
  const solHeaderRe =
    /(?:^|\n)\s*(?:hints?\s*(?:&|and)\s*solutions?|detailed\s+solutions?|solutions?\s*(?:&|and)\s*(?:hints?|answer\s*key|answers)|solutions?(?!\s*(?:of|to|for|exist|are|is|in|satisfy|lies?|can|set|curve|equation)\b)|explanations?|हल\s*(?:एवं|व)\s*व्याख्या|व्याख्यात्मक\s*हल|हल)\s*[:\-]?\s*(?:\n|\s+)([\s\S]{6,})$/i;
  const m = solHeaderRe.exec(rawText);
  if (!m) return { bodyText: rawText, solutions: {}, answerEntries: {} };

  const parsed = parseSolutionItemsBlock(m[1]);
  const count = Object.keys(parsed.solutions).length + Object.keys(parsed.answerEntries).length;
  if (count >= 1) {
    return {
      bodyText: rawText.slice(0, m.index).trim(),
      solutions: parsed.solutions,
      answerEntries: parsed.answerEntries,
    };
  }
  return { bodyText: rawText, solutions: {}, answerEntries: {} };
}

export interface AnswerAndSolutionBundle {
  answers: Record<number, AnswerKeyEntry>;
  solutions: Record<number, string>;
}

/**
 * Parses a standalone Answer Key and/or Solution file or pasted text (handles
 * pure answer keys like "1-B, 2-A,C, 3-5", pure numbered solutions, or combined
 * "Answer Key + Hints & Solutions" documents).
 *
 * Pass `{ requireExplicitSection: true }` when scanning a Question Paper so
 * the paper's own questions are NEVER copied into `solutions` or misread as answers!
 */
export function parseAnswerAndSolutionBundle(
  rawText: string,
  opts?: { requireExplicitSection?: boolean }
): AnswerAndSolutionBundle {
  const normalized = normalizeMathText(rawText);
  if (!normalized) return { answers: {}, solutions: {} };

  const { bodyText: afterKey, answerEntries: tableAnswers } = extractAnswerKeySection(normalized);
  const { solutions: secSolutions, answerEntries: secAnswers } = extractSolutionsSection(afterKey);

  // When scanning a Question Paper for optional trailing Key/Solutions, NEVER fall back
  // to treating the whole Question Paper itself as solutions!
  if (opts?.requireExplicitSection) {
    return {
      answers: {
        ...secAnswers,
        ...tableAnswers,
      },
      solutions: {
        ...secSolutions,
      },
    };
  }

  // If the whole file is solutions / answer pairs without a header, parse directly —
  // BUT NEVER turn a plain Question Paper (no KEY/SOL/Ans markers, MCQ options present) into fake solutions!
  let directAnswers: Record<number, AnswerKeyEntry> = {};
  let directSolutions: Record<number, string> = {};
  if (
    Object.keys(tableAnswers).length === 0 &&
    Object.keys(secSolutions).length === 0 &&
    Object.keys(secAnswers).length === 0
  ) {
    const hasExplicitSolOrKeyCue =
      /(?:^|\n|\s)(?:sol(?:ution)?|key|ans(?:wer)?|hint|explanation|हल|व्याख्या)\s*\.?\s*[:=\-]/i.test(
        normalized
      ) ||
      /(?:^|\n)\s*\d{1,3}\s*[\.\):]\s*\((?:[A-Da-d](?:\s*,\s*[A-Da-d]){0,3}|-?\d+(?:\.\d+)?)\)\s+[A-Za-z$\u0900-\u097F]/m.test(
        normalized
      ) ||
      isSolutionOrKeyDocumentText(normalized);
    if (!hasExplicitSolOrKeyCue) {
      return { answers: {}, solutions: {} };
    }
    const parsedSol = parseSolutionItemsBlock(normalized);
    directSolutions = { ...parsedSol.solutions };
    directAnswers = { ...parsedSol.answerEntries };
    // Keep only non-empty solution items that look like actual explanations
    // (NOT bare answer letters AND NOT un-solved MCQ question blocks with "1)... 2)... 3)... 4)...")
    for (const [k, v] of Object.entries(directSolutions)) {
      const qNum = Number(k);
      const looksLikeUnparsedMcq =
        /(?:^|\s)1\)\s*[\s\S]{0,80}2\)\s*[\s\S]{0,80}3\)\s*[\s\S]{0,80}4\)/.test(v) &&
        !directAnswers[qNum];
      if (v.length < 4 || /^[\(\[]?[A-D1-4क-घ,\s]{1,6}[\)\]]?$/i.test(v) || looksLikeUnparsedMcq) {
        delete directSolutions[qNum];
      }
    }
    // Only fall back to loose Answer-Key pair scanning when text does NOT look like prose solutions
    // (otherwise words like "2: Both..." or "Q3. Ans:" get misread as options B or A!).
    if (Object.keys(directSolutions).length === 0) {
      directAnswers = { ...parseManualAnswerKey(normalized), ...directAnswers };
    }
  }

  return {
    answers: {
      ...directAnswers,
      ...secAnswers,
      ...tableAnswers,
    },
    solutions: {
      ...directSolutions,
      ...secSolutions,
    },
  };
}

/**
 * Detects whether a filename clearly refers to an Answer Key / Hints & Solutions document
 * (and NOT a combined "Question Paper with Solutions" file).
 */
export function isSolutionOrKeyFilename(fileName: string): boolean {
  const raw = String(fileName || "").toLowerCase();
  if (!raw) return false;
  const spaced = raw.replace(/[_\-]+/g, " ");
  // Combined papers explicitly saying "question paper with/and solutions" or "test with solutions"
  if (
    /\b(?:question|questions|ques|qp|qpaper|paper|test|exam|mock)\b.{0,20}\b(?:with|and)\b\s*(?:ans|answer|key|sol|solution|hint)/i.test(
      spaced
    )
  ) {
    return false;
  }
  const hasQuestionWord = /\b(?:question|questions|ques|qp|qpaper|paper|test\s*paper)\b/i.test(
    spaced
  );
  const hasStrongSolOrKey =
    /(?:answer[\s]*key|ans[\s]*key|answers?|hints?\s*(?:&|and)?\s*sol(?:ution)?s?|detailed\s*sol(?:ution)?s?|sol(?:ution)?s?|explanations?|soln?s?|उत्तर\s*माला|उत्तरमाला|व्याख्या|हल)/i.test(
      spaced
    );
  if (hasStrongSolOrKey && !hasQuestionWord) return true;
  // Also catch "Mock_Test_1_Solution_Key.pdf", "JEE_Paper_Hints_Solutions.pdf", "Paper1_Answers.pdf"
  if (
    /(?:answer[\s]*key|ans[\s]*key|hints?\s*(?:&|and)?\s*sol|solutions?\b|sol\b|hints?\b|key\b|answers?\b)/i.test(
      spaced
    ) &&
    !/\b(?:question|questions|ques)\b/i.test(spaced)
  ) {
    return true;
  }
  return false;
}

/**
 * Detects whether extracted document text (first 1-2 pages) is an Answer Key /
 * Hints & Solutions booklet rather than a Question Paper.
 */
export function isSolutionOrKeyDocumentText(sampleText: string): boolean {
  const norm = normalizeDevanagariDigits(normalizeMathText(sampleText || "")).trim();
  if (norm.length < 12) return false;
  const head = norm.slice(0, 1200);
  const full = norm.slice(0, 6000);

  // Strong top-of-document heading check
  const hasTopSolHeader =
    /(?:^|\n)\s*(?:hints?\s*(?:&|and)\s*solutions?|detailed\s+solutions?|solutions?\s*(?:&|and)\s*(?:hints?|answers?|answer\s*key)|answer\s*key|answers?\s*key|solutions?\s*pdf|explanations?|उत्तर\s*माला|उत्तरमाला|हल\s*(?:एवं|व)\s*व्याख्या|व्याख्यात्मक\s*हल)\b/i.test(
      head
    );

  // Count genuine MCQ option groups: "(A)...(B)...(C)" OR Narayana-style "1)...2)...3)" (rejecting answer keys)
  const optionGroupMatches =
    full.match(/(?<!\d\.\s*)\([A1क]\)\s*(?!\d+[\.\)])[^\n]{1,60}(?:\n|\s)+(?<!\d\.\s*)\([B2ख]\)\s*(?!\d+[\.\)])[^\n]{1,60}(?:\n|\s)+(?<!\d\.\s*)\([C3ग]\)/gi) || [];
  const numOptGroupMatches =
    full.match(/(?:^|\n|\s)1\)\s*[^\n]{1,60}(?:\n|\s)+2\)\s*[^\n]{1,60}(?:\n|\s)+3\)/g) || [];
  const totalOptGroups = optionGroupMatches.length + numOptGroupMatches.length;
  const questionMarkCount = (full.match(/\?/g) || []).length;

  // Count strong solution markers & answer key pairs
  const solMarkerMatches =
    full.match(/(?:^|\n)\s*(?:sol(?:ution)?|ans(?:wer)?|key|hint|explanation|हल|व्याख्या)\s*\.?\s*(?:\d{1,3})?\s*[:=\-]/gi) || [];
  const compactForKeys = full.replace(/\(\s*([A-Da-d])\s*,\s*([A-Da-d](?:\s*,\s*[A-Da-d])*)\s*\)/g, (m) =>
    m.replace(/\s+/g, "")
  );
  const keyPairMatches =
    compactForKeys.match(/\b\d{1,3}\s*[\.\-\):]\s*[\(\[]?(?:[A-Da-d](?:[,;&][A-Da-d]){0,3}|-?\d+(?:\.\d+)?)[\)\]]?(?=\s|$|\n)/g) || [];
  const solAnsLeadMatches =
    full.match(/(?:^|\n)\s*\d{1,3}\s*[\.\):]\s*\([A-Da-d0-9क-घ,\.\s-]{1,8}\)\s+[A-Za-z$\u0900-\u097F]/gi) || [];

  // If the top explicitly says "HINTS & SOLUTIONS" / "ANSWER KEY" AND it isn't mostly MCQ question blocks:
  if (hasTopSolHeader && (totalOptGroups <= 1 || solMarkerMatches.length >= 2)) return true;

  // Pure Answer Key sheet (many "1. (B)  2. (C)  3. (A,D)  4. 5" pairs, almost no ? or MCQ option groups)
  if (keyPairMatches.length >= 5 && totalOptGroups === 0 && questionMarkCount <= 1) {
    return true;
  }

  // Solution booklet without header (lots of "Sol.", "Ans:", "KEY:", or "1. (B) Since..." with very few MCQ option rows)
  if (
    (solMarkerMatches.length >= 3 || solAnsLeadMatches.length >= 3) &&
    totalOptGroups <= 1
  ) {
    return true;
  }

  return false;
}

/**
 * Extracts a question's original Q# from its metadata (e.g. "paper.pdf#Q12" -> 12)
 * falling back to its 1-based position.
 */
export function getDraftQuestionNumber(fileName: string | undefined, fallbackIdx: number): number {
  if (fileName) {
    const m = /#Q(\d{1,3})$/i.exec(fileName.trim()) || /\bQ(\d{1,3})\b/i.exec(fileName);
    if (m) {
      const n = Number(m[1]);
      if (n >= 1 && n <= 250) return n;
    }
  }
  return fallbackIdx + 1;
}

/**
 * Public helper to extract rich Answer Key entries (single, multi, numeric) from any document text.
 */
export function extractAnswerKeyEntries(rawText: string): Record<number, AnswerKeyEntry> {
  return parseAnswerAndSolutionBundle(rawText).answers;
}

/**
 * Legacy helper returning single-letter answers (Q# -> A/B/C/D).
 */
export function extractAnswerKeyMap(rawText: string): Record<number, string> {
  const entries = extractAnswerKeyEntries(rawText);
  const out: Record<number, string> = {};
  for (const [k, v] of Object.entries(entries)) {
    if (v.labels && v.labels[0]) out[Number(k)] = v.labels[0];
  }
  return out;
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
  let normalized = normalizeMathText(rawText);
  if (!normalized) return [];

  // Cut off anything starting at "Space for Rough Work" / "Rough Work"
  const roughCut = normalized.search(/\n\s*(?:space\s+for\s+rough\s+work|rough\s+work|रफ\s*कार्य)\b/i);
  if (roughCut > 0) normalized = normalized.slice(0, roughCut).trim();

  // Pull off any Answer Key table at the end (supports single, multi, & numeric answers!)
  const { bodyText: afterKey, answerEntries } = extractAnswerKeySection(normalized);
  // Also pull off any trailing Hints & Solutions / Detailed Solutions / हल section!
  const {
    bodyText,
    solutions: trailingSolutions,
    answerEntries: solutionAnswerEntries,
  } = extractSolutionsSection(afterKey);
  const mergedAnswerEntries: Record<number, AnswerKeyEntry> = {
    ...solutionAnswerEntries,
    ...answerEntries,
  };
  normalized = bodyText;

  // Insert newline before inline Q2. / Q.3 / Que. 4 / Question 4: markers if PDF flattened lines
  normalized = normalized.replace(
    /([^\n])\s+((?:Q(?:ue(?:s|stion)?)?\s*\.?\s*[\d०-९]{1,3}\s*[\).:\-]|प्रश्न\s*\.?\s*[\d०-९]{1,3}\s*[\).:\-]|प्र\s*\.?\s*[\d०-९]{1,3}\s*[\).:\-])\s+)/gi,
    "$1\n$2"
  );

  const Q_LINE_START =
    /^\s*(?:Q(?:ue(?:s|stion)?)?\s*\.?\s*(\d{1,3})\s*(?:[\).:\-]\s*|\s+)|प्रश्न\s*\.?\s*(\d{1,3})\s*(?:[\).:\-]\s*|\s+)|प्र\s*\.?\s*(\d{1,3})\s*(?:[\).:\-]\s*|\s+)|(\d{1,3})\s*[\).](?!\d)\s*)/i;

  // Walk lines preserving active section subject & question type while discarding institute noise
  let activeSubject: string | null = null;
  let activeType: ParsedQuestionType | null = null;

  const rawLines = normalized.split("\n");
  const taggedBlocks: Array<{
    lines: string[];
    qNum: number | null;
    defaultSubject: string | null;
    defaultType: ParsedQuestionType | null;
  }> = [];

  let current: {
    lines: string[];
    qNum: number | null;
    defaultSubject: string | null;
    defaultType: ParsedQuestionType | null;
  } | null = null;

  let seenFirstNumbered = false;
  const hasAnyNumbered = rawLines.some(
    (ln) => Q_LINE_START.test(normalizeDevanagariDigits(ln)) && !isNoiseLine(ln)
  );

  for (const rawLine of rawLines) {
    const t = rawLine.trim();
    if (!t) {
      if (current && !hasAnyNumbered) {
        taggedBlocks.push(current);
        current = null;
      }
      continue;
    }

    // Track section subject & question type from section banners BEFORE discarding the banner
    if (isSectionHeaderLine(t)) {
      const sHit = detectSectionSubject(t);
      const tHit = detectSectionQuestionType(t);
      if (sHit) activeSubject = sHit;
      if (tHit) activeType = tHit;
      if (current) {
        taggedBlocks.push(current);
        current = null;
      }
      continue;
    }

    if (isNoiseLine(t)) {
      // Even if a line contains noise words (like "marking scheme"), capture an explicit section type hint if present
      const tHit = detectSectionQuestionType(t);
      if (tHit && t.length <= 95) activeType = tHit;
      continue;
    }

    const normLine = normalizeDevanagariDigits(t);
    const qm = Q_LINE_START.exec(normLine);
    if (qm) {
      const qNum = Number(qm[1] || qm[2] || qm[3] || qm[4]);
      const isPrefixed = /^(?:Q|प्र|प्रश्न|Que)/i.test(t);
      const hasInlineOpt2 = /\s2\s*[\).\]]/.test(normLine);
      const hasInlineOpt3 = /\s3\s*[\).\]]/.test(normLine);
      // Avoid breaking inside numeric option lines ("1. Carbon 2. Silicon..." or "1) ... 2) ... 3) ... 4) ...")
      const looksLikeOptionListItem =
        !isPrefixed &&
        current !== null &&
        qNum >= 1 &&
        qNum <= 4 &&
        (isOptionChoiceLine(t) ||
          hasInlineOpt2 ||
          hasInlineOpt3 ||
          (/^\s*\d\s*[\).\]]/.test(normLine) &&
            current.qNum !== null &&
            qNum <= current.qNum &&
            qNum !== 1));
      if (!looksLikeOptionListItem) {
        seenFirstNumbered = true;
        if (current) taggedBlocks.push(current);
        current = {
          lines: [t],
          qNum: Number.isFinite(qNum) ? qNum : null,
          defaultSubject: activeSubject,
          defaultType: activeType,
        };
        continue;
      }
    }

    // Skip anything before the first numbered question when the document is numbered
    if (hasAnyNumbered && !seenFirstNumbered) {
      const tHit = detectSectionQuestionType(t);
      if (tHit && t.length <= 95) activeType = tHit;
      const sHit = detectSectionSubject(t);
      if (sHit && t.length <= 75) activeSubject = sHit;
      continue;
    }

    if (!current) {
      current = {
        lines: [t],
        qNum: null,
        defaultSubject: activeSubject,
        defaultType: activeType,
      };
    } else {
      current.lines.push(t);
    }
  }
  if (current) taggedBlocks.push(current);

  // Keep only real question blocks
  const meaningful = taggedBlocks.filter((b) => {
    const joined = b.lines.join("\n").trim();
    if (joined.length < 8) return false;
    if (b.lines.every((l) => isNoiseLine(l) || isSectionHeaderLine(l))) return false;
    const hasMarkers = Boolean(findSequentialOptionMarkers(joined));
    const hasQMark = joined.includes("?");
    const looksLikeQ = QUESTION_LIKE_RE.test(joined);
    return b.qNum !== null || hasMarkers || hasQMark || (looksLikeQ && joined.length >= 18);
  });

  const targetBlocks = meaningful.slice(0, 60);
  if (targetBlocks.length === 0) return [];

  return targetBlocks.map((block, idx) => {
    const text = block.lines.join("\n").trim();
    const qNum = block.qNum ?? idx + 1;
    let parsed = parseRawQuestionText(text, `Question ${idx + 1}`, {
      defaultSubject: block.defaultSubject,
      defaultType: block.defaultType,
    });

    // Apply trailing Answer Key entry (handles single, MULTIPLE_CHOICE, INTEGER & NUMERICAL!)
    const entry = mergedAnswerEntries[qNum];
    if (entry) {
      parsed = applyAnswerKeyEntry(parsed, entry);
    }

    // Attach trailing Solution / Explanation if matched for this Q#
    const sol = trailingSolutions[qNum];
    if (sol && (!parsed.solutionText || sol.length > parsed.solutionText.length)) {
      parsed.solutionText = sol;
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
    const ansRaw = get("correct", "answer", "ans", "उत्तर");
    const ansEntry = ansRaw ? parseAnswerTokenValue(ansRaw) : null;
    const rawType = get("type", "qtype").toUpperCase();
    let type: ParsedQuestionType = (
      ["SINGLE_CHOICE", "MULTIPLE_CHOICE", "INTEGER", "NUMERICAL", "ASSERTION_REASON", "MATCH_FOLLOWING", "PARAGRAPH"].includes(rawType)
        ? rawType
        : detectTypeFromText(prompt)
    ) as ParsedQuestionType;

    // Auto-upgrade spreadsheet type from answer format if not explicitly overridden
    if (!["SINGLE_CHOICE", "MULTIPLE_CHOICE", "INTEGER", "NUMERICAL", "ASSERTION_REASON", "MATCH_FOLLOWING", "PARAGRAPH"].includes(rawType)) {
      if (ansEntry?.kind === "multi") type = "MULTIPLE_CHOICE";
      else if (ansEntry?.kind === "number" && !optA && !optB) {
        type = ansEntry.isInteger ? "INTEGER" : "NUMERICAL";
      } else if (!optA && !optB && NUMERIC_PROMPT_CUE_RE.test(prompt)) {
        type = "INTEGER";
      }
    }

    const rawDiff = get("difficulty", "level").toUpperCase();
    const difficulty: ParsedDifficulty = (
      ["EASY", "MEDIUM", "HARD"].includes(rawDiff) ? rawDiff : detectDifficultyFromText(prompt)
    ) as ParsedDifficulty;

    const isNumeric = type === "INTEGER" || type === "NUMERICAL";
    const numericalAnswer =
      isNumeric && ansEntry && typeof ansEntry.value === "number"
        ? ansEntry.value
        : isNumeric && ansRaw !== "" && !Number.isNaN(Number(ansRaw))
        ? Number(ansRaw)
        : null;

    const correctLabels = ansEntry?.labels || [];
    const options = isNumeric
      ? []
      : [
          { label: "A", text: optA || (medium === "HINDI" ? "विकल्प A" : "Option A") },
          { label: "B", text: optB || (medium === "HINDI" ? "विकल्प B" : "Option B") },
          { label: "C", text: optC || (medium === "HINDI" ? "विकल्प C" : "Option C") },
          { label: "D", text: optD || (medium === "HINDI" ? "विकल्प D" : "Option D") },
        ].map((o) => ({
          ...o,
          isCorrect: correctLabels.length > 0 ? correctLabels.includes(o.label) : false,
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

/**
 * Parses a teacher-supplied Answer Key pasted manually into the uploader, e.g.:
 *   "1-B, 2-A,C, 3-5, 4-12.5"  or  "1. (B)\n2. (ACD)\n3. 5"  or  "1. (क)  2. (ख, ग)"
 */
export function parseManualAnswerKey(input: string): Record<number, AnswerKeyEntry> {
  const cleaned = normalizeMathText(input);
  if (!cleaned) return {};
  const entries: Record<number, AnswerKeyEntry> = {};
  const pairRe =
    /(\d{1,3})\s*[\.\-\):]\s*[\(\[]?\s*([A-Da-d1-4कखगघ](?:\s*[,;&]\s*[A-Da-d1-4कखगघ](?!\s*[\.\-:]|\s*\d+\s*\))){1,3}|[A-Da-d]{2,4}|[A-Da-dकखगघ]|-?\d+(?:\.\d+)?)\s*[\)\]]?/g;
  let pm: RegExpExecArray | null;
  while ((pm = pairRe.exec(cleaned)) !== null) {
    const qNum = Number(pm[1]);
    const entry = parseAnswerTokenValue(pm[2]);
    if (qNum >= 1 && qNum <= 250 && entry) {
      entries[qNum] = entry;
    }
  }
  return entries;
}
