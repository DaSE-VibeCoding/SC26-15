export type SchoolLlmJsonOptions = {
  systemPrompt: string;
  userPrompt: string;
  temperature?: number;
  timeoutMs?: number;
};

const DEFAULT_SCHOOL_LLM_BASE_URL = "https://chat.ecnu.edu.cn/open/api/v1";
const DEFAULT_SCHOOL_LLM_MODEL = "ecnu-plus";
const DEFAULT_TIMEOUT_MS = 60_000;

function getSchoolLlmConfig() {
  return {
    apiKey: process.env.SCHOOL_LLM_API_KEY?.trim() || "",
    baseUrl: (process.env.SCHOOL_LLM_BASE_URL?.trim() || DEFAULT_SCHOOL_LLM_BASE_URL).replace(/\/+$/, ""),
    model: process.env.SCHOOL_LLM_MODEL?.trim() || DEFAULT_SCHOOL_LLM_MODEL
  };
}

export function isSchoolLlmConfigured() {
  return Boolean(getSchoolLlmConfig().apiKey);
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number) {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => {
      setTimeout(() => reject(new Error("school_llm_timeout")), timeoutMs);
    })
  ]);
}

function extractJsonObject(text: string) {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "");
  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");

  if (firstBrace < 0 || lastBrace <= firstBrace) {
    throw new Error("school_llm_json_not_found");
  }

  return trimmed.slice(firstBrace, lastBrace + 1);
}

export async function runSchoolJson<T extends Record<string, unknown>>(options: SchoolLlmJsonOptions): Promise<T> {
  const config = getSchoolLlmConfig();
  if (!config.apiKey) {
    throw new Error("school_llm_api_key_missing");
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
    throw new Error(`school_llm_http_${response.status}${detail ? `:${detail.slice(0, 160)}` : ""}`);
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
    throw new Error("school_llm_empty_content");
  }

  return JSON.parse(extractJsonObject(content)) as T;
}
