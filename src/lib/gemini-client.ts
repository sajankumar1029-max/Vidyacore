/**
 * Shared server-side Gemini REST client updated for 2026 Google AI Studio Auth Keys (AQ.*).
 *
 * - Sends GEMINI_API_KEY via the required `x-goog-api-key` HTTP header (never in URL query params).
 * - Uses current non-deprecated models (gemini-2.0-flash shut down June 2026; gemini-2.5-flash
 *   restricted for new projects), with automatic fallback only on 404/unsupported-model responses.
 */

const DEFAULT_MODEL_CHAIN = [
  "gemini-3.8-flash",
  "gemini-3.6-flash",
  "gemini-3.5-flash-lite",
  "gemini-4-hydrogen",
  "gemini-flash-latest",
];

export function getGeminiModelChain(): string[] {
  const custom = process.env.GEMINI_MODEL?.trim();
  if (!custom) return DEFAULT_MODEL_CHAIN;
  return [custom, ...DEFAULT_MODEL_CHAIN.filter((m) => m !== custom)];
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

  const models = getGeminiModelChain();
  let lastStatus = 502;
  let lastError = "Gemini API request failed.";
  let lastModel = models[0];

  for (const model of models) {
    lastModel = model;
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
            ...(params.generationConfig ? { generationConfig: params.generationConfig } : {}),
          }),
        }
      );

      if (res.ok) {
        const data = await res.json();
        const text = String(data?.candidates?.[0]?.content?.parts?.[0]?.text || "").trim();
        if (!text) {
          return {
            ok: false,
            status: 502,
            model,
            text: "",
            error: `Gemini (${model}) returned an empty response.`,
          };
        }
        return { ok: true, status: 200, model, text };
      }

      const detail = await res.text().catch(() => "");
      lastStatus = res.status;
      lastError = `Gemini (${model}) error ${res.status}: ${detail.slice(0, 220)}`;

      // Retry with the next model ONLY if this model ID is deprecated/not found for this project
      const isModelUnavailable =
        res.status === 404 ||
        (res.status === 400 && /not found|not supported|no longer available/i.test(detail));
      if (!isModelUnavailable) {
        break;
      }
    } catch (err) {
      lastStatus = 502;
      lastError = err instanceof Error ? err.message : "Network error calling Gemini API.";
      break;
    }
  }

  return {
    ok: false,
    status: lastStatus,
    model: lastModel,
    text: "",
    error: lastError,
  };
}
