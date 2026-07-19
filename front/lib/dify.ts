export type DifyWorkflowResponse = {
  workflow_run_id?: string;
  task_id?: string;
  data?: {
    id?: string;
    workflow_id?: string;
    status?: string;
    outputs?: Record<string, unknown>;
    error?: string | null;
    elapsed_time?: number;
    total_tokens?: number;
    total_steps?: number;
    created_at?: number;
    finished_at?: number;
  };
};

export type DifyWorkflowConfig = {
  apiKey?: string;
  url?: string;
  baseUrl?: string;
  responseMode?: "blocking" | "streaming";
};

export class DifyConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DifyConfigError";
  }
}

export class DifyRequestError extends Error {
  status: number;
  detail?: unknown;

  constructor(message: string, status: number, detail?: unknown) {
    super(message);
    this.name = "DifyRequestError";
    this.status = status;
    this.detail = detail;
  }
}

export function resolveWorkflowUrl(config: DifyWorkflowConfig) {
  if (config.url) {
    return config.url;
  }

  const baseUrl = config.baseUrl || process.env.DIFY_API_BASE_URL || "https://api.dify.ai/v1";
  return `${baseUrl.replace(/\/$/, "")}/workflows/run`;
}

function parseSseBlock(block: string) {
  let event = "";
  const dataLines: string[] = [];

  for (const line of block.split(/\r?\n/)) {
    if (line.startsWith("event:")) {
      event = line.slice(6).trim();
      continue;
    }

    if (line.startsWith("data:")) {
      dataLines.push(line.slice(5).trimStart());
    }
  }

  const dataText = dataLines.join("\n").trim();
  if (!dataText) {
    return null;
  }

  try {
    return {
      event,
      data: JSON.parse(dataText) as Record<string, unknown>
    };
  } catch {
    return {
      event,
      data: dataText
    };
  }
}

function normalizeWorkflowResponse(payload: unknown) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return null;
  }

  const record = payload as Record<string, unknown>;
  const data = (record.data && typeof record.data === "object" && !Array.isArray(record.data) ? record.data : undefined) as
    | Record<string, unknown>
    | undefined;

  if (data && (data.outputs || data.status || data.error || data.workflow_id)) {
    return {
      workflow_run_id: typeof record.workflow_run_id === "string" ? record.workflow_run_id : undefined,
      task_id: typeof record.task_id === "string" ? record.task_id : undefined,
      data: {
        id: typeof data.id === "string" ? data.id : undefined,
        workflow_id: typeof data.workflow_id === "string" ? data.workflow_id : undefined,
        status: typeof data.status === "string" ? data.status : undefined,
        outputs: (data.outputs && typeof data.outputs === "object" && !Array.isArray(data.outputs)
          ? data.outputs
          : {}) as Record<string, unknown>,
        error: typeof data.error === "string" || data.error === null ? data.error : null,
        elapsed_time: typeof data.elapsed_time === "number" ? data.elapsed_time : undefined,
        total_tokens: typeof data.total_tokens === "number" ? data.total_tokens : undefined,
        total_steps: typeof data.total_steps === "number" ? data.total_steps : undefined,
        created_at: typeof data.created_at === "number" ? data.created_at : undefined,
        finished_at: typeof data.finished_at === "number" ? data.finished_at : undefined
      }
    } satisfies DifyWorkflowResponse;
  }

  return null;
}

export async function runDifyWorkflow(
  config: DifyWorkflowConfig,
  inputs: Record<string, unknown>,
  user = "nutrichat-web-user"
) {
  if (!config.apiKey) {
    throw new DifyConfigError("Dify API Key 未配置，请先在 .env.local 中填写对应工作流的 API Key。");
  }

  const response = await fetch(resolveWorkflowUrl(config), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      inputs,
      response_mode: config.responseMode || "blocking",
      user
    })
  });

  let payload: unknown;

  if ((config.responseMode || "blocking") === "streaming") {
    if (!response.body) {
      throw new DifyRequestError("Dify 流式响应不可用。", response.status);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    payload = null;

    while (true) {
      const { value, done } = await reader.read();
      if (done) {
        break;
      }

      buffer += decoder.decode(value, { stream: true });

      while (true) {
        const separatorIndex = buffer.indexOf("\n\n");
        if (separatorIndex < 0) {
          break;
        }

        const block = buffer.slice(0, separatorIndex).trim();
        buffer = buffer.slice(separatorIndex + 2);

        if (!block) {
          continue;
        }

        const parsed = parseSseBlock(block);
        if (!parsed) {
          continue;
        }

        const normalized = normalizeWorkflowResponse(parsed.data);
        if (normalized) {
          payload = normalized;
        }

        if (parsed.event === "workflow_finished") {
          payload = normalized || payload || parsed.data;
          break;
        }
      }

      if (payload && typeof payload === "object") {
        const record = payload as Record<string, unknown>;
        const data = record.data as Record<string, unknown> | undefined;
        if (data?.status === "failed") {
          throw new DifyRequestError(String(data.error || "Dify 工作流执行失败。"), 500, payload);
        }
      }
    }

    if (!payload) {
      throw new DifyRequestError("Dify 流式响应未返回结果。", response.status);
    }
  } else {
    const responseText = await response.text();
    payload = responseText;

    if (responseText) {
      try {
        payload = JSON.parse(responseText);
      } catch {
        payload = responseText;
      }
    }
  }

  if (!response.ok) {
    throw new DifyRequestError("Dify 工作流调用失败。", response.status, payload);
  }

  const data = (normalizeWorkflowResponse(payload) || payload) as DifyWorkflowResponse;
  if (data.data?.status === "failed") {
    throw new DifyRequestError(data.data.error || "Dify 工作流执行失败。", 500, data);
  }

  return data;
}

export function getString(outputs: Record<string, unknown>, key: string, fallback = "") {
  const value = outputs[key];
  if (typeof value === "string") {
    return value;
  }
  if (value == null) {
    return fallback;
  }
  return String(value);
}

export function getNumber(outputs: Record<string, unknown>, key: string, fallback = 0) {
  const value = outputs[key];
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  return fallback;
}

export function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8"
    }
  });
}

export function handleDifyError(error: unknown) {
  if (error instanceof DifyConfigError) {
    return jsonResponse({ ok: false, error: error.message, status: 500 }, 500);
  }

  if (error instanceof DifyRequestError) {
    return jsonResponse({ ok: false, error: error.message, detail: error.detail, status: error.status }, error.status);
  }

  return jsonResponse(
    { ok: false, error: error instanceof Error ? error.message : "未知服务端错误。", status: 500 },
    500
  );
}
