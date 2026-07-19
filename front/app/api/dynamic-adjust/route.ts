import {
  adjustmentFromOutputs,
  generateDynamicAdjustment,
  toDynamicAdjustOutputs,
  type DynamicAdjustInput,
  type DynamicAdjustment
} from "@/lib/server/adjustment-engine";
import { handleDifyError, jsonResponse, runDifyWorkflow } from "@/lib/dify";
import { enforceDailyApiLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const requiredFields: Array<keyof DynamicAdjustInput> = [
  "user_profile_summary",
  "goal",
  "target_calories",
  "breakfast_plan",
  "lunch_plan",
  "dinner_plan",
  "snack_plan",
  "user_event"
];

const DYNAMIC_ADJUST_TIMEOUT_MS = 60000;

function withTimeout<T>(promise: Promise<T>, timeoutMs: number) {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => {
      setTimeout(() => reject(new Error("dynamic_adjust_timeout")), timeoutMs);
    })
  ]);
}

function isDifyFallbackEnabled() {
  return process.env.ENABLE_DIFY_FALLBACK !== "false";
}

function emergencyAdjustment(): DynamicAdjustment {
  return {
    eventType: "日常调整",
    shortReason: "本地调整暂时不可用，已返回安全兜底建议。",
    impactSummary: "不需要用断食或极端补偿处理今天的变化。",
    adjustmentScope: "今天下一餐或明天恢复",
    adjustmentPrinciple: "保持规律进食，下一餐优先蛋白质、蔬菜和适量主食。",
    adjustmentReason: "先用稳定、容易执行的下一餐拉回节奏。",
    updatedBreakfastPlan: "",
    updatedLunchPlan: "",
    updatedDinnerPlan: "下一餐选一份蛋白质、两份蔬菜和少量主食，例如豆腐或鸡蛋配青菜和半份米饭。",
    updatedSnackPlan: "不饿不强加餐；饿了可选水果、茶叶蛋或无糖豆浆。",
    coachMessage: "一次变化不会毁掉计划，正常吃下一餐就很好。"
  };
}

function parseInputs(body: Partial<DynamicAdjustInput>): DynamicAdjustInput {
  return {
    user_profile_summary: String(body.user_profile_summary),
    goal: String(body.goal),
    target_calories: Number(body.target_calories),
    breakfast_plan: String(body.breakfast_plan),
    lunch_plan: String(body.lunch_plan),
    dinner_plan: String(body.dinner_plan),
    snack_plan: String(body.snack_plan),
    user_event: String(body.user_event),
    meal_style: body.meal_style ? String(body.meal_style) : "",
    diet_preference: body.diet_preference ? String(body.diet_preference) : "",
    food_restrictions: body.food_restrictions ? String(body.food_restrictions) : ""
  };
}

export async function POST(request: Request) {
  try {
    const rateLimitResponse = await enforceDailyApiLimit(request);
    if (rateLimitResponse) {
      return rateLimitResponse;
    }

    const body = (await request.json()) as Partial<DynamicAdjustInput> & { user?: string };
    const missing = requiredFields.filter((key) => body[key] == null || body[key] === "");
    if (missing.length > 0) {
      return jsonResponse({ ok: false, error: `缺少必填字段：${missing.join(", ")}` }, 400);
    }

    const inputs = parseInputs(body);
    if (!Number.isFinite(inputs.target_calories) || inputs.target_calories <= 0) {
      return jsonResponse({ ok: false, error: "target_calories 必须是大于 0 的数字。" }, 400);
    }

    try {
      const result = await generateDynamicAdjustment(inputs);
      return jsonResponse({
        ok: true,
        source: result.source,
        status: "completed",
        warning: result.warning,
        outputs: result.outputs,
        adjustment: result.adjustment
      });
    } catch (codeError) {
      if (isDifyFallbackEnabled()) {
        try {
          const difyResponse = await withTimeout(
            runDifyWorkflow(
              {
                apiKey: process.env.DIFY_ADJUST_PLAN_API_KEY,
                url: process.env.DIFY_ADJUST_PLAN_URL,
                baseUrl: process.env.DIFY_API_BASE_URL,
                responseMode: "streaming"
              },
              inputs,
              body.user || "nutrichat-dynamic-adjust"
            ),
            DYNAMIC_ADJUST_TIMEOUT_MS
          );
          const adjustment = adjustmentFromOutputs(difyResponse.data?.outputs || {});

          return jsonResponse({
            ok: true,
            source: "dify",
            workflowRunId: difyResponse.workflow_run_id || difyResponse.data?.id,
            taskId: difyResponse.task_id,
            status: difyResponse.data?.status || "completed",
            outputs: toDynamicAdjustOutputs(adjustment),
            adjustment,
            warning: codeError instanceof Error ? `school/backend failed: ${codeError.message}` : "school/backend failed"
          });
        } catch (difyError) {
          const adjustment = emergencyAdjustment();
          return jsonResponse({
            ok: true,
            source: "local-fallback",
            status: "fallback",
            warning: [codeError, difyError]
              .filter((error): error is Error => error instanceof Error)
              .map((error) => error.message)
              .join("; ") || "dynamic adjustment fallback returned",
            outputs: toDynamicAdjustOutputs(adjustment),
            adjustment
          });
        }
      }

      const adjustment = emergencyAdjustment();
      return jsonResponse({
        ok: true,
        source: "local-fallback",
        status: "fallback",
        warning: `${codeError instanceof Error ? codeError.message : "school/backend failed"}; dify fallback disabled`,
        outputs: toDynamicAdjustOutputs(adjustment),
        adjustment
      });
    }
  } catch (error) {
    return handleDifyError(error);
  }
}
