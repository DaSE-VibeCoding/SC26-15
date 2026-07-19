import { handleDifyError, jsonResponse, runDifyWorkflow } from "@/lib/dify";
import { enforceDailyApiLimit } from "@/lib/rate-limit";
import {
  buildLocalFallbackProfilePlan,
  buildProfilePlan,
  mergeDifyProfileOutputs,
  profilePlanFromOutputs,
  ProfileSafetyError,
  type ProfilePlanInput
} from "@/lib/server/profile-engine";
import { validateProfileSafety } from "@/lib/server/safety";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const requiredFields: Array<keyof ProfilePlanInput> = [
  "goal",
  "age",
  "gender",
  "height_cm",
  "weight_kg",
  "activity_level"
];

function formatWarning(error: unknown) {
  return error instanceof Error ? error.message : String(error || "unknown_error");
}

function isDifyFallbackEnabled() {
  return process.env.ENABLE_DIFY_FALLBACK !== "false";
}

export async function POST(request: Request) {
  try {
    const rateLimitResponse = await enforceDailyApiLimit(request);

    if (rateLimitResponse) {
      return rateLimitResponse;
    }

    const body = (await request.json()) as Partial<ProfilePlanInput> & { user?: string };
    const missing = requiredFields.filter((key) => body[key] == null || body[key] === "");

    if (missing.length > 0) {
      return jsonResponse({ ok: false, error: `缺少必填字段：${missing.join(", ")}` }, 400);
    }

    const inputs: ProfilePlanInput = {
      goal: String(body.goal),
      age: Number(body.age),
      gender: String(body.gender),
      height_cm: Number(body.height_cm),
      weight_kg: Number(body.weight_kg),
      activity_level: String(body.activity_level),
      diet_preference: body.diet_preference ? String(body.diet_preference) : "",
      food_restrictions: body.food_restrictions ? String(body.food_restrictions) : "",
      meal_style: body.meal_style ? String(body.meal_style) : ""
    };
    const safetyResult = validateProfileSafety({
      goal: inputs.goal,
      age: inputs.age,
      gender: inputs.gender,
      heightCm: inputs.height_cm,
      weightKg: inputs.weight_kg,
      activityLevel: inputs.activity_level,
      dietPreference: inputs.diet_preference,
      foodRestrictions: inputs.food_restrictions,
      mealStyle: inputs.meal_style
    });

    if (!safetyResult.safe) {
      return jsonResponse(
        {
          ok: false,
          status: "safety_boundary",
          error: safetyResult.message
        },
        422
      );
    }

    const localFallback = buildLocalFallbackProfilePlan(inputs);

    try {
      const codeResult = await buildProfilePlan(inputs);

      return jsonResponse({
        ok: true,
        source: codeResult.source,
        status: "completed",
        warning: codeResult.warning,
        outputs: codeResult.outputs,
        plan: codeResult.plan
      });
    } catch (codeBackendError) {
      if (codeBackendError instanceof ProfileSafetyError) {
        return jsonResponse(
          {
            ok: false,
            status: "safety_boundary",
            error: codeBackendError.message
          },
          422
        );
      }

      if (isDifyFallbackEnabled()) {
        try {
          const difyResponse = await runDifyWorkflow(
            {
              apiKey: process.env.DIFY_BUILD_PLAN_API_KEY,
              url: process.env.DIFY_BUILD_PLAN_URL,
              baseUrl: process.env.DIFY_API_BASE_URL,
              responseMode: "streaming"
            },
            inputs,
            body.user || "nutrichat-profile-plan"
          );
          const rawOutputs = difyResponse.data?.outputs || {};
          const outputs = mergeDifyProfileOutputs(rawOutputs, localFallback.outputs, inputs);

          return jsonResponse({
            ok: true,
            source: "dify",
            workflowRunId: difyResponse.workflow_run_id || difyResponse.data?.id,
            taskId: difyResponse.task_id,
            status: difyResponse.data?.status,
            warning: `school/backend fallback: ${formatWarning(codeBackendError)}`,
            outputs,
            plan: profilePlanFromOutputs(outputs)
          });
        } catch (difyError) {
          return jsonResponse({
            ok: true,
            source: "local-fallback",
            status: "fallback",
            warning: `school/backend: ${formatWarning(codeBackendError)}; dify: ${formatWarning(difyError)}`,
            outputs: localFallback.outputs,
            plan: localFallback.plan
          });
        }
      }

      return jsonResponse({
        ok: true,
        source: "local-fallback",
        status: "fallback",
        warning: `school/backend: ${formatWarning(codeBackendError)}; dify fallback disabled`,
        outputs: localFallback.outputs,
        plan: localFallback.plan
      });
    }
  } catch (error) {
    if (error instanceof ProfileSafetyError) {
      return jsonResponse(
        {
          ok: false,
          status: "safety_boundary",
          error: error.message
        },
        422
      );
    }

    return handleDifyError(error);
  }
}
