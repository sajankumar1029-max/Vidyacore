/**
 * Shared server-side Gemini REST client updated for 2026 Google AI Studio Auth Keys (AQ.*).
 *
 * - Sends GEMINI_API_KEY via the required `x-goog-api-key` HTTP header (never in URL query params).
 * - Prioritizes fast, high-availability models (gemini-3.6-flash, gemini-3.5-flash-lite)
 *   for document/equation transcription, with automatic failover on 503/429/5xx/timeouts/404.
 * - Uses per-model cooldowns so multi-question PDF batches skip overloaded models immediately.
 */

const DEFAULT_MODEL_CHAIN = [
  "gemini-3.6-flash",
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-3.8-flash",
  "gemini-flash-latest",
];

// Tracks temporary overload/rate-limit cooldowns per model within a warm serverless instance.
const modelCooldownUntil = new Map<string, number>();

const PER_MODEL_TIMEOUT_MS = 11_000;
const TOTAL_BUDGET_MS = 28_000;

export function getGeminiModelChain(): string[] {
  const custom = process.env.GEMINI_MODEL?.trim();
  if (!custom) return DEFAULT_MODEL_CHAIN;
  return [custom, ...DEFAULT_MODEL_CHAIN.filter((m) => m !== custom)];
}

function sanitizeGenerationConfig(
  model: string,
  config?: Record<string, unknown>
): Record<string, unknown> | undefined {
  if (!config) return undefined;
  const deprecatesSampling = /^gemini-(3|4|helium|flash-latest)/i.test(model);
  if (!deprecatesSampling) return config;
  const cleaned = { ...config };
  delete cleaned.temperature;
  delete cleaned.topP;
  delete cleaned.topK;
  return Object.keys(cleaned).length > 0 ? cleaned : undefined;
}

function isFailoverStatus(status: number, detail: string): { failover: boolean; cooldownMs: number } {
  if (status === 503 || status === 502 || status === 504 || status === 500) {
    return { failover: true, cooldownMs: 45_000 };
  }
  if (status === 429) {
    return { failover: true, cooldownMs: 30_000 };
  }
  if (
    status === 404 ||
    (status === 400 && /not found|not supported|no longer available/i.test(detail))
  ) {
    // Cache longer for missing/deprecated models so we stop wasting requests on them
    return { failover: true, cooldownMs: 10 * 60_000 };
  }
  return { failover: false, cooldownMs: 0 };
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function orderModelsByHealth(models: string[], now: number): string[] {
  const healthy = models.filter((m) => (modelCooldownUntil.get(m) ?? 0) <= now);
  if (healthy.length > 0) {
    const cooling = models
      .filter((m) => (modelCooldownUntil.get(m) ?? 0) > now)
      .sort((a, b) => (modelCooldownUntil.get(a) ?? 0) - (modelCooldownUntil.get(b) ?? 0));
    return [...healthy, ...cooling];
  }
  // If every model is in cooldown, try those expiring soonest first
  return [...models].sort(
    (a, b) => (modelCooldownUntil.get(a) ?? 0) - (modelCooldownUntil.get(b) ?? 0)
  );
}

export async function callGeminiGenerateContent(params: {
  parts: Array<Record<string, unknown>>;
  generationConfig?: Record<string, unknown>;
  apiKey?: string;
}): Promise<{
  ok: boolean;
  status: number;
  model: string;
  text: string;
  error?: string;
}> {
  const apiKey = (params.apiKey ?? process.env.GEMINI_API_KEY ?? "").trim();
  if (!apiKey) {
    return {
      ok: false,
      status: 503,
      model: "",
      text: "",
      error: "GEMINI_API_KEY is not configured.",
    };
  }

  const startedAt = Date.now();
  const baseModels = getGeminiModelChain();
  let lastStatus = 502;
  let lastError = "Gemini API request failed.";
  let lastModel = baseModels[0];
  let sawTransient = false;

  for (let pass = 0; pass < 2; pass++) {
    if (pass === 1) {
      if (!sawTransient || Date.now() - startedAt > 32_000) break;
      await sleep(1_200);
    }

    const candidates =
      pass === 0
        ? orderModelsByHealth(baseModels, Date.now())
        : baseModels.slice(0, 2);

    for (const model of candidates) {
      const remainingMs = TOTAL_BUDGET_MS - (Date.now() - startedAt);
      if (remainingMs < 3_000) break;

      lastModel = model;
      const timeoutMs = Math.min(PER_MODEL_TIMEOUT_MS, remainingMs);
      const genConfig = sanitizeGenerationConfig(model, params.generationConfig);

      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": apiKey,
            },
            body: JSON.stringify({
              contents: [{ parts: params.parts }],
              ...(genConfig ? { generationConfig: genConfig } : {}),
            }),
            signal: AbortSignal.timeout(timeoutMs),
          }
        );

        if (res.ok) {
          modelCooldownUntil.delete(model);
          const data = await res.json();
          const text = String(data?.candidates?.[0]?.content?.parts?.[0]?.text || "").trim();
          if (!text) {
            lastStatus = 502;
            lastError = `Gemini (${model}) returned an empty response.`;
            sawTransient = true;
            continue;
          }
          return { ok: true, status: 200, model, text };
        }

        const detail = await res.text().catch(() => "");
        lastStatus = res.status;
        lastError = `Gemini (${model}) error ${res.status}: ${detail.slice(0, 220)}`;

        const { failover, cooldownMs } = isFailoverStatus(res.status, detail);
        if (!failover) {
          return {
            ok: false,
            status: lastStatus,
            model: lastModel,
            text: "",
            error: lastError,
          };
        }

        if (cooldownMs > 0) {
          modelCooldownUntil.set(model, Date.now() + cooldownMs);
        }
        if (res.status === 503 || res.status === 429 || res.status >= 500) {
          sawTransient = true;
        }
      } catch (err) {
        const isTimeout =
          err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
        lastStatus = isTimeout ? 504 : 502;
        lastError = isTimeout
          ? `Gemini (${model}) timed out after ${Math.round(timeoutMs / 1000)}s.`
          : err instanceof Error
          ? err.message
          : "Network error calling Gemini API.";
        modelCooldownUntil.set(model, Date.now() + 20_000);
        sawTransient = true;
      }
    }
  }

  return {
    ok: false,
    status: lastStatus,
    model: lastModel,
    text: "",
    error:
      lastStatus === 503 || lastStatus === 429
        ? `Google Gemini is temporarily busy across fallback models (${lastModel}: ${lastStatus}). Wait a few seconds and tap Re-Type.`
        : lastError,
  };
}

/**
 * Safely parses JSON returned by Gemini even when LaTeX math expressions inside
 * string values contain unescaped single backslashes (e.g. `\frac`, `\vec`, `\theta`,
 * `\beta`, `\right`, `\sqrt`, `\hat`, `\alpha`, `\int`, `\lambda`, `\neq`, etc.).
 *
 * Without this, `JSON.parse()` either throws "Bad escaped character in JSON" OR
 * silently turns `\frac` into form-feed+"rac", `\theta` into tab+"heta", etc.
 */
export function parseGeminiJsonSafe<T = unknown>(raw: string): T {
  const cleaned = String(raw || "")
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  // Extract outermost JSON object or array if Gemini wrapped prose around it
  const firstBrace = cleaned.indexOf("{");
  const firstBracket = cleaned.indexOf("[");
  let startIdx = -1;
  let endChar = "}";
  if (firstBracket >= 0 && (firstBrace < 0 || firstBracket < firstBrace)) {
    startIdx = firstBracket;
    endChar = "]";
  } else if (firstBrace >= 0) {
    startIdx = firstBrace;
    endChar = "}";
  }
  const lastIdx = startIdx >= 0 ? cleaned.lastIndexOf(endChar) : -1;
  const jsonSlice =
    startIdx >= 0 && lastIdx > startIdx ? cleaned.slice(startIdx, lastIdx + 1) : cleaned;

  const repairEscapes = (src: string): string => {
    let out = "";
    let inStr = false;
    for (let i = 0; i < src.length; i++) {
      const ch = src[i];
      if (!inStr) {
        if (ch === '"') inStr = true;
        out += ch;
        continue;
      }
      if (ch === '"') {
        inStr = false;
        out += ch;
        continue;
      }
      if (ch === "\\") {
        const next = src[i + 1];
        if (next === undefined) {
          out += "\\\\";
          continue;
        }
        // Already a valid double-backslash or escaped quote or slash
        if (next === "\\" || next === '"' || next === "/") {
          out += "\\" + next;
          i++;
          continue;
        }
        // Valid 4-hex unicode escape \uXXXX
        if (next === "u" && /^[0-9a-fA-F]{4}$/.test(src.slice(i + 2, i + 6))) {
          out += src.slice(i, i + 6);
          i += 5;
          continue;
        }
        // Keep \n / \r / \t when NOT followed by a lowercase ASCII letter
        // (so "\nChoose" and "\n[Given" are newlines, while "\neq", "\nu", "\theta", "\times", "\right" stay LaTeX!)
        const afterNext = src[i + 2] || "";
        if ((next === "n" || next === "r" || next === "t") && !/[a-z]/.test(afterNext)) {
          out += "\\" + next;
          i++;
          continue;
        }
        // Everything else (including \frac, \beta, \vec, \sqrt, \theta, \right, \hat, \alpha, \lambda, etc.)
        // is a LaTeX command or invalid JSON escape — double the backslash!
        out += "\\\\";
        continue;
      }
      // Escape raw control characters inside JSON strings (e.g. unescaped literal newlines)
      if (ch === "\n") {
        out += "\\n";
      } else if (ch === "\r") {
        out += "\\r";
      } else if (ch === "\t") {
        out += "\\t";
      } else {
        out += ch;
      }
    }
    return out;
  };

  const repaired = repairEscapes(jsonSlice);
  try {
    return JSON.parse(repaired) as T;
  } catch {
    return JSON.parse(jsonSlice) as T;
  }
}
