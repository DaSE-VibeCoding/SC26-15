export type LlmJsonOptions = {
  systemPrompt: string;
  userPrompt: string;
  temperature?: number;
  timeoutMs?: number;
};

const DEFAULT_LLM_BASE_URL = "https://api.openai.com/v1";
const DEFAULT_LLM_MODEL = "gpt-4o-mini";
const DEFAULT_TIMEOUT_MS = 60_000;

function getLlmConfig() {
  return {
    apiKey: process.env.LLM_API_KEY?.trim() || process.env.SCHOOL_LLM_API_KEY?.trim() || "",
    baseUrl: (process.env.LLM_BASE_URL?.trim() || process.env.SCHOOL_LLM_BASE_URL?.trim() || DEFAULT_LLM_BASE_URL).replace(
      /\/+$/,
      ""
    ),
    model: process.env.LLM_MODEL?.trim() || process.env.SCHOOL_LLM_MODEL?.trim() || DEFAULT_LLM_MODEL
  };
}

export function isLlmConfigured() {
  return Boolean(getLlmConfig().apiKey);
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number) {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => {
      setTimeout(() => reject(new Error("llm_timeout")), timeoutMs);
    })
  ]);
}

function extractJsonObject(text: string) {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "");
  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");

  if (firstBrace < 0 || lastBrace <= firstBrace) {
    throw new Error("llm_json_not_found");
  }

  return trimmed.slice(firstBrace, lastBrace + 1);
}

export async function runLlmJson<T extends Record<string, unknown>>(options: LlmJsonOptions): Promise<T> {
  const config = getLlmConfig();
  if (!config.apiKey) {
    throw new Error("llm_api_key_missing");
  }

  const response = await withTimeout(
    fetch(`${config.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: config.model,
        temperature: options.temperature ?? 0.3,
        messages: [
          { role: "system", content: options.systemPrompt },
          { role: "user", content: options.userPrompt }
        ]
      })
    }),
    options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  );

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(`llm_http_${response.status}${detail ? `:${detail.slice(0, 160)}` : ""}`);
  }

  const payload = (await response.json()) as {
    choices?: Array<{
      message?: {
        content?: string;
      };
    }>;
  };
  const content = payload.choices?.[0]?.message?.content;

  if (!content) {
    throw new Error("llm_empty_content");
  }

  return JSON.parse(extractJsonObject(content)) as T;
}
