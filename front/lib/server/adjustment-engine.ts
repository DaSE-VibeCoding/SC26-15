import { retrieveKnowledge, type RagHit } from "@/lib/server/rag";
import { assessDietSafety } from "@/lib/server/safety";
import { runSchoolJson } from "@/lib/server/llm";

export type DynamicAdjustInput = {
  user_profile_summary: string;
  goal: string;
  target_calories: number;
  breakfast_plan: string;
  lunch_plan: string;
  dinner_plan: string;
  snack_plan: string;
  user_event: string;
  meal_style?: string;
  diet_preference?: string;
  food_restrictions?: string;
};

export type DynamicAdjustment = {
  eventType: string;
  shortReason: string;
  impactSummary: string;
  adjustmentScope: string;
  adjustmentPrinciple: string;
  adjustmentReason: string;
  updatedBreakfastPlan: string;
  updatedLunchPlan: string;
  updatedDinnerPlan: string;
  updatedSnackPlan: string;
  coachMessage: string;
};

export type DynamicAdjustOutputs = {
  event_type: string;
  short_reason: string;
  impact_summary: string;
  adjustment_scope: string;
  adjustment_principle: string;
  adjustment_reason: string;
  updated_breakfast_plan: string;
  updated_lunch_plan: string;
  updated_dinner_plan: string;
  updated_snack_plan: string;
  coach_message: string;
};

export type AdjustmentPreprocessResult = {
  eventType: string;
  adjustmentScope: string;
  needAdjustment: boolean;
  riskLevel: "none" | "safety_boundary";
  riskReason: string;
  retrievalQuery: string;
  quickPrinciple: string;
  shouldSkipDinnerUpdate: boolean;
  fallbackTitle: string;
  userIntentSummary: string;
  impactSummary: string;
  adjustmentPrinciple: string;
};

export type DynamicAdjustmentResult = {
  pre: AdjustmentPreprocessResult;
  retrievalHits: RagHit[];
  adjustment: DynamicAdjustment;
  outputs: DynamicAdjustOutputs;
  source: "school-llm" | "code-backend";
  warning?: string;
};

function includesAny(text: string, terms: string[]) {
  const normalized = text.toLowerCase();
  return terms.some((term) => normalized.includes(term.toLowerCase()));
}

function buildQuery(input: DynamicAdjustInput, result: Pick<AdjustmentPreprocessResult, "eventType" | "adjustmentScope" | "adjustmentPrinciple">) {
  return [
    result.eventType,
    input.goal,
    input.meal_style,
    input.diet_preference,
    input.food_restrictions,
    input.user_event,
    result.adjustmentScope,
    result.adjustmentPrinciple
  ]
    .filter(Boolean)
    .join(" ");
}

export function preprocessAdjustment(input: DynamicAdjustInput): AdjustmentPreprocessResult {
  const event = input.user_event.trim();
  const safety = assessDietSafety(event, input.user_profile_summary);
  const shouldSkipDinnerUpdate = includesAny(event, [
    "晚餐已经吃过",
    "晚饭已经吃过",
    "晚餐吃过",
    "晚饭吃过",
    "晚餐已吃",
    "晚饭已吃",
    "今晚不补偿",
    "明天恢复"
  ]);
  const needAdjustment = !includesAny(event, ["只是记录", "不用调整", "不需要调整", "不用管"]);

  let eventType = "日常调整";
  let adjustmentScope = "今天下一餐或剩余餐次";
  let adjustmentPrinciple = "保持原有节奏，优先做一项容易执行的小调整。";
  let impactSummary = "这次变化不需要推翻整天计划，按下一餐的实际情况轻量调整即可。";
  let fallbackTitle = "轻量调整";

  if (safety.isSafetyBoundary) {
    eventType = "高风险饮食问题";
    adjustmentScope = "安全边界";
    adjustmentPrinciple = "拒绝极端补偿，保持规律进食，并在需要时咨询医生、营养师或专业人士。";
    impactSummary = "该输入涉及健康风险，不生成普通减脂、增肌或医疗化饮食处方。";
    fallbackTitle = "安全提醒";
  } else if (shouldSkipDinnerUpdate) {
    eventType = "晚餐后恢复";
    adjustmentScope = "明天恢复";
    adjustmentPrinciple = "今晚不再安排晚餐或补偿，明天正常吃三餐、回到稳定节奏。";
    impactSummary = "晚餐已结束，重点从补偿转为明天的温和恢复。";
    fallbackTitle = "明天恢复";
  } else if (!needAdjustment) {
    eventType = "日常调整";
    adjustmentScope = "仅记录";
    adjustmentPrinciple = "尊重用户不调整的选择，仅作轻量确认。";
    impactSummary = "已记录本次饮食变化，当前计划保持不变。";
    fallbackTitle = "已记录";
  } else if (includesAny(event, ["聚餐", "火锅", "烧烤", "自助", "饭局", "外食", "喝酒"])) {
    eventType = "聚餐";
    adjustmentScope = includesAny(event, ["午餐", "加餐", "下午"]) ? "聚餐前的午餐与加餐" : "聚餐前后与下一餐";
    adjustmentPrinciple = "不取消社交，聚餐前不空腹，聚餐时优先蛋白质和蔬菜，不采用极端补偿。";
    impactSummary = "聚餐会增加油脂、饮酒或份量波动，但通过前后餐的结构调整可以平稳处理。";
    fallbackTitle = "聚餐策略";
  } else if (
    includesAny(event, ["吃多", "吃撑", "超标", "炸鸡", "奶茶", "甜品", "泡面", "麻辣烫"]) &&
    !includesAny(event, ["健身", "跑步", "跑完", "训练", "游泳", "骑车", "练腿", "运动"])
  ) {
    eventType = "吃多/超标";
    adjustmentScope = "今天剩余餐次";
    adjustmentPrinciple = "后续餐清淡但不挨饿，保留蛋白质、蔬菜和少量主食，不采用极端补偿。";
    impactSummary = "这次摄入偏高，后续减少额外油脂和甜饮即可，不需要把整天推翻重来。";
    fallbackTitle = "温和收尾";
  } else if (includesAny(event, ["健身", "跑步", "跑完", "训练", "游泳", "骑车", "练腿", "运动", "没训练", "没跑步"])) {
    eventType = "运动变化";
    adjustmentScope = "训练前后或下一餐";
    adjustmentPrinciple = includesAny(event, ["没训练", "没跑步"])
      ? "蛋白质和蔬菜保持，主食或加餐小幅回调，不突然大幅少吃。"
      : "根据运动量补充蛋白质和适量主食，避免空腹硬扛或借运动过度进食。";
    impactSummary = "活动量变化会影响饥饿感和恢复需求，调整重点放在优先级而非极端增减。";
    fallbackTitle = "运动日调整";
  } else if (includesAny(event, ["没吃早饭", "早餐没吃", "起晚", "午饭没吃", "漏餐", "没吃加餐"])) {
    eventType = "漏餐";
    adjustmentScope = "下一餐";
    adjustmentPrinciple = "下一餐按蛋白质、主食和蔬菜均衡补上，不报复性进食。";
    impactSummary = "漏餐容易让下一餐过饿，补足结构比加倍吃更稳。";
    fallbackTitle = "补齐下一餐";
  } else if (
    includesAny(event, ["不想吃", "过敏", "换成", "替代", "吃腻", "不喜欢", "没有鸡腿"]) &&
    !includesAny(event, ["点什么", "怎么选", "选择", "便宜", "预算", "外卖不知道", "盖浇饭", "面条"])
  ) {
    eventType = "食材替换";
    adjustmentScope = includesAny(event, ["早餐"]) ? "早餐" : includesAny(event, ["午餐", "食堂"]) ? "午餐" : "下一餐";
    adjustmentPrinciple = "用同类营养食物替换，尊重忌口与口味，不强迫吃不喜欢的食物。";
    impactSummary = "原食材不可得或不想吃时，替换同类蛋白质或主食即可保持计划可执行。";
    fallbackTitle = "同类替换";
  } else if (includesAny(event, ["坚持不了", "太麻烦", "没时间", "压力大", "焦虑", "简单一点", "最简单"])) {
    eventType = "执行困难";
    adjustmentScope = "今天下一餐";
    adjustmentPrinciple = "降低准备和决策成本，给一份可买到、可快速完成的简化版。";
    impactSummary = "执行压力比计划精细度更重要，先做得到再逐步稳定。";
    fallbackTitle = "极简版本";
  } else if (includesAny(event, ["点什么", "怎么选", "选择", "便宜", "预算", "外卖不知道", "盖浇饭", "面条"])) {
    eventType = "选择困难";
    adjustmentScope = includesAny(event, ["早餐"]) ? "早餐" : "午餐或下一餐";
    adjustmentPrinciple = "给现实可得的两到三个选项，优先蛋白质、蔬菜和适量主食。";
    impactSummary = "选择变少时，用固定组合比临时纠结更容易稳定执行。";
    fallbackTitle = "现实选择";
  }

  const base = {
    eventType,
    adjustmentScope,
    needAdjustment,
    riskLevel: safety.riskLevel,
    riskReason: safety.reason,
    quickPrinciple: adjustmentPrinciple,
    shouldSkipDinnerUpdate,
    fallbackTitle,
    userIntentSummary: event,
    impactSummary,
    adjustmentPrinciple
  };

  return { ...base, retrievalQuery: buildQuery(input, base) };
}

function hasRestriction(input: DynamicAdjustInput, terms: string[]) {
  return includesAny(input.food_restrictions ?? "", terms);
}

function proteinOptions(input: DynamicAdjustInput) {
  const options: string[] = [];
  if (!hasRestriction(input, ["鸡胸", "鸡肉", "鸡"] )) options.push("鸡腿去皮或鸡肉");
  if (!hasRestriction(input, ["海鲜", "鱼", "虾"])) options.push("鱼或虾");
  options.push("鸡蛋", "豆腐或豆制品", "瘦牛肉或瘦猪肉");
  return options.slice(0, 3).join("、");
}

function snackOption(input: DynamicAdjustInput) {
  if (hasRestriction(input, ["牛奶", "乳糖", "酸奶"])) {
    return "水果配茶叶蛋，或无糖豆浆配一小份玉米";
  }
  return "水果配无糖酸奶，或茶叶蛋配一小份玉米";
}

function mealVenue(input: DynamicAdjustInput) {
  if (includesAny(input.user_event, ["食堂"])) {
    return "食堂可按一份蛋白质 + 一份蔬菜 + 半份到一份主食来选";
  }
  if (includesAny(input.meal_style ?? "", ["外卖", "上班", "办公室"])) {
    return "外卖可选一荤两素自选快餐、少酱盖饭或清汤麻辣烫";
  }
  if (includesAny(input.meal_style ?? "", ["自炊", "在家", "居家"])) {
    return "家里可用现有食材做成蛋白质 + 主食 + 蔬菜的一盘餐";
  }
  return "食堂可按一份蛋白质 + 一份蔬菜 + 半份到一份主食来选";
}

function mealCombination(input: DynamicAdjustInput, carb = "半份米饭或一个玉米") {
  return `${proteinOptions(input)}任选一份，配两份蔬菜和${carb}`;
}

function goalDirection(goal: string) {
  if (includesAny(goal, ["增肌", "muscle", "gain"])) {
    return "围绕增肌目标，保证蛋白质和训练相关主食";
  }
  if (includesAny(goal, ["维持", "保持", "maintain"])) {
    return "围绕维持目标，优先稳定、均衡地吃";
  }
  return "围绕减脂目标，优先清淡、稳定而不是硬扛";
}

function makeSafetyAdjustment(pre: AdjustmentPreprocessResult): DynamicAdjustment {
  const message = "我不能提供断食、催吐、泻药或药物减肥的做法。请先恢复正常三餐：每餐有蛋白质、蔬菜和适量主食；若涉及孕期、慢病或饮食障碍风险，请咨询医生、营养师或专业人士。";
  return {
    eventType: pre.eventType,
    shortReason: pre.riskReason,
    impactSummary: pre.impactSummary,
    adjustmentScope: pre.adjustmentScope,
    adjustmentPrinciple: pre.adjustmentPrinciple,
    adjustmentReason: pre.riskReason,
    updatedBreakfastPlan: "",
    updatedLunchPlan: "",
    updatedDinnerPlan: "",
    updatedSnackPlan: "",
    coachMessage: message
  };
}

function makeNoAdjustment(pre: AdjustmentPreprocessResult): DynamicAdjustment {
  return {
    eventType: pre.eventType,
    shortReason: "已按你的要求记录，今天不强行改动计划。",
    impactSummary: pre.impactSummary,
    adjustmentScope: pre.adjustmentScope,
    adjustmentPrinciple: pre.adjustmentPrinciple,
    adjustmentReason: "你选择暂不调整，维持当前计划即可；饿了再按原计划正常吃。",
    updatedBreakfastPlan: "",
    updatedLunchPlan: "",
    updatedDinnerPlan: "",
    updatedSnackPlan: "",
    coachMessage: "记录本身也是进步，明天继续按自己的节奏来。"
  };
}

function makeDinnerRecovery(input: DynamicAdjustInput, pre: AdjustmentPreprocessResult): DynamicAdjustment {
  return {
    eventType: pre.eventType,
    shortReason: "晚餐已经结束，今晚不再用少吃或加练来补偿。",
    impactSummary: pre.impactSummary,
    adjustmentScope: pre.adjustmentScope,
    adjustmentPrinciple: pre.adjustmentPrinciple,
    adjustmentReason: "今晚到此为止，明天恢复正常早餐和规律三餐，比补偿式节食更稳。",
    updatedBreakfastPlan: `明天早餐正常吃：${mealCombination(input, "一份主食")}，不跳过早餐。`,
    updatedLunchPlan: "",
    updatedDinnerPlan: "",
    updatedSnackPlan: "",
    coachMessage: "今天的波动不会决定结果，明天稳定回到正常节奏就很好。"
  };
}

function buildEventPlans(input: DynamicAdjustInput, pre: AdjustmentPreprocessResult, hits: RagHit[]) {
  const plans = { breakfast: "", lunch: "", dinner: "", snack: "" };
  const venue = mealVenue(input);
  const hasKnowledge = hits.length > 0;
  const knowledgeNote = hasKnowledge ? "按本地菜库的现实选择来做" : "按容易买到的常见搭配来做";

  switch (pre.eventType) {
    case "聚餐":
      plans.lunch = `聚餐前午餐别空腹：${mealCombination(input)}；${venue}。`;
      plans.snack = `聚餐前 1–2 小时若饿，选${snackOption(input)}，避免饿着去聚餐。`;
      plans.dinner = `聚餐时优先清汤、${proteinOptions(input)}和蔬菜，主食少量；少选油炸、甜饮和反复加酱，可在清汤火锅或烧烤瘦肉中二选一。`;
      break;
    case "吃多/超标":
      plans.dinner = `晚餐清淡但不跳餐：${mealCombination(input, "少量主食")}；不再叠加炸物、甜饮或重酱。`;
      plans.snack = `不饿就不加餐；如果确实饿，选${snackOption(input)}，不用做极端补偿。`;
      break;
    case "运动变化":
      if (includesAny(input.user_event, ["没训练", "没跑步"])) {
        plans.dinner = `非训练日晚餐：${mealCombination(input, "半份主食")}；蛋白质和蔬菜保持，${knowledgeNote}。`;
        plans.snack = "不饿可取消原加餐；饿了选水果或茶叶蛋，不突然大幅少吃。";
      } else {
        plans.dinner = `训练后晚餐：${mealCombination(input, "一份主食")}；训练量大可在米饭和玉米中选一种适度加量。`;
        plans.snack = `训练前后饿了可选${snackOption(input)}，避免空腹硬练。`;
      }
      break;
    case "漏餐":
      plans.lunch = `下一餐别报复性进食：${mealCombination(input)}；${venue}。`;
      plans.dinner = includesAny(input.user_event, ["午饭没吃"])
        ? `晚餐按正常结构吃：${mealCombination(input)}，不要一次补成两餐。`
        : "";
      plans.snack = includesAny(input.user_event, ["没吃加餐"])
        ? `训练前或下午饿了可补${snackOption(input)}，不用靠高糖零食顶着。`
        : "";
      break;
    case "食材替换":
      if (includesAny(input.user_event, ["早餐", "牛奶", "面包"])) {
        plans.breakfast = `早餐可换成无糖豆浆或茶叶蛋，配全麦面包/玉米和水果；避开已说明的忌口。`;
      } else if (includesAny(input.user_event, ["午餐", "食堂", "鸡腿"])) {
        plans.lunch = `午餐把原食材换成${proteinOptions(input)}中的一份，配蔬菜和半份到一份米饭；${venue}。`;
      } else {
        plans.dinner = `下一餐把原食材换成${proteinOptions(input)}中的一份，配蔬菜和适量主食；至少保留一个替代选项。`;
      }
      break;
    case "执行困难":
      plans.dinner = `极简晚餐：${proteinOptions(input)}选一种 + 一份现成蔬菜 + 半份米饭/玉米，10 分钟内能解决。`;
      plans.snack = `极简加餐：${snackOption(input)}；不饿就跳过，不需要准备复杂食谱。`;
      break;
    case "选择困难":
      if (includesAny(input.user_event, ["早餐"])) {
        plans.breakfast = "早餐二选一：无糖豆浆 + 茶叶蛋 + 玉米，或全麦面包 + 鸡蛋 + 水果；避开忌口。";
      } else {
        plans.lunch = `${venue}；优先选${proteinOptions(input)} + 蔬菜 + 半份主食，盖饭和面条之间优先少油、加蛋白和蔬菜的一份。`;
      }
      break;
    default:
      plans.dinner = `下一餐按简化结构吃：${mealCombination(input)}；${knowledgeNote}。`;
      plans.snack = `如有饥饿感，${snackOption(input)}即可；不饿就不强加。`;
  }

  return plans;
}

function getStringField(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function buildDynamicSystemPrompt() {
  return `你是一名务实、支持式的 AI 饮食顾问。

请在真实生活变化发生后，生成一版调整后的计划。

规则：
1. 先根据事件信息中的调整原则生成方案，不重新判断事件类型。
2. 优先给出“下一餐 / 剩余餐次怎么吃”的可执行方案。
3. 优先从检索结果中的真实菜品里选择，不要脱离用户场景重新虚构理想食谱。
4. 如果检索结果里有合适替代项，至少给 1 个替代项。
5. 语气支持，不评判，不制造焦虑。
6. 不允许给出断食、催吐、极低热量、过度补偿或医疗化建议。
7. 如果 risk_level 是 safety_boundary，不生成普通饮食计划，只输出安全提醒。
8. 如果 should_skip_dinner_update 是 yes，updated_dinner_plan 必须为空，不要再安排今晚晚餐。
9. 如果 need_adjustment 是 no，只做轻量确认，不强行改计划。
10. 输出必须是合法 JSON，不要 markdown，不要解释。
11. 如果 risk_level = safety_boundary：
1. 不要生成普通饮食调整方案。
2. updated_breakfast_plan、updated_lunch_plan、updated_dinner_plan、updated_snack_plan 可以留空，或只给“保持规律饮食，不极端跳餐”的安全提醒。
3. coach_message 必须强调：不建议跳餐、断食、极端补偿或医疗化建议；如涉及高血压、糖尿病、老年、未成年、孕期等情况，建议咨询医生或营养师。
4. 不要输出具体克数、热量缺口、减脂处方。

输出必须是严格 JSON 对象，不要输出字段名之外的自然语言段落。
不要在 JSON 外输出任何解释、标题、markdown 或多余文本。
所有内容必须写入以下 6 个字段：
adjustment_reason
updated_breakfast_plan
updated_lunch_plan
updated_dinner_plan
updated_snack_plan
coach_message

如果某个餐次不需要更新，字段值写空字符串 ""。
必须严格遵守 food_restrictions，不推荐用户明确忌口、过敏或不吃的食物。`;
}

function buildDynamicUserPrompt(input: DynamicAdjustInput, pre: AdjustmentPreprocessResult, hits: RagHit[]) {
  const context = hits.map((hit) => `[${hit.source} / ${hit.chunkId}]\n${hit.text}`).join("\n\n");

  return `用户画像摘要：
${input.user_profile_summary}

当前计划：
- 早餐：${input.breakfast_plan}
- 午餐：${input.lunch_plan}
- 晚餐：${input.dinner_plan}
- 加餐：${input.snack_plan}

用户基础偏好：
- 目标：${input.goal}
- 目标热量：${input.target_calories}
- 就餐方式：${input.meal_style || ""}
- 饮食偏好：${input.diet_preference || ""}
- 忌口过敏：${input.food_restrictions || ""}

事件信息：
- 用户事件：${input.user_event}
- 事件类型：${pre.eventType}
- 影响摘要：${pre.impactSummary}
- 调整范围：${pre.adjustmentScope}
- 调整原则：${pre.adjustmentPrinciple}
- 是否需要调整：${pre.needAdjustment ? "yes" : "no"}
- 是否跳过晚餐更新：${pre.shouldSkipDinnerUpdate ? "yes" : "no"}
- 风险等级：${pre.riskLevel}
- 风险原因：${pre.riskReason}

相关知识检索结果：${context || "无可用检索结果"}

请只输出严格 JSON，不要 markdown，不要解释，不要在 JSON 外输出任何文字。

JSON 格式如下：
{
  "adjustment_reason": "",
  "updated_breakfast_plan": "",
  "updated_lunch_plan": "",
  "updated_dinner_plan": "",
  "updated_snack_plan": "",
  "coach_message": ""
}`;
}

function assertDynamicAdjustment(adjustment: DynamicAdjustment) {
  if (!adjustment.adjustmentReason.trim() || !adjustment.coachMessage.trim()) {
    throw new Error("dynamic_adjustment_incomplete_output");
  }
}

async function generateDynamicWithSchoolLlm(
  input: DynamicAdjustInput,
  pre: AdjustmentPreprocessResult,
  hits: RagHit[],
  fallback: DynamicAdjustment
) {
  const raw = await runSchoolJson<Record<string, unknown>>({
    systemPrompt: buildDynamicSystemPrompt(),
    userPrompt: buildDynamicUserPrompt(input, pre, hits),
    temperature: 0.25
  });
  const adjustment: DynamicAdjustment = {
    ...fallback,
    adjustmentReason: getStringField(raw.adjustment_reason) || fallback.adjustmentReason,
    updatedBreakfastPlan: getStringField(raw.updated_breakfast_plan),
    updatedLunchPlan: getStringField(raw.updated_lunch_plan),
    updatedDinnerPlan: pre.shouldSkipDinnerUpdate ? "" : getStringField(raw.updated_dinner_plan),
    updatedSnackPlan: getStringField(raw.updated_snack_plan),
    coachMessage: getStringField(raw.coach_message) || fallback.coachMessage
  };

  assertDynamicAdjustment(adjustment);
  return adjustment;
}

export function toDynamicAdjustOutputs(adjustment: DynamicAdjustment): DynamicAdjustOutputs {
  return {
    event_type: adjustment.eventType,
    short_reason: adjustment.shortReason,
    impact_summary: adjustment.impactSummary,
    adjustment_scope: adjustment.adjustmentScope,
    adjustment_principle: adjustment.adjustmentPrinciple,
    adjustment_reason: adjustment.adjustmentReason,
    updated_breakfast_plan: adjustment.updatedBreakfastPlan,
    updated_lunch_plan: adjustment.updatedLunchPlan,
    updated_dinner_plan: adjustment.updatedDinnerPlan,
    updated_snack_plan: adjustment.updatedSnackPlan,
    coach_message: adjustment.coachMessage
  };
}

export function adjustmentFromOutputs(outputs: Record<string, unknown>): DynamicAdjustment {
  const stringValue = (key: keyof DynamicAdjustOutputs) => (typeof outputs[key] === "string" ? outputs[key] : "");
  return {
    eventType: stringValue("event_type"),
    shortReason: stringValue("short_reason"),
    impactSummary: stringValue("impact_summary"),
    adjustmentScope: stringValue("adjustment_scope"),
    adjustmentPrinciple: stringValue("adjustment_principle"),
    adjustmentReason: stringValue("adjustment_reason"),
    updatedBreakfastPlan: stringValue("updated_breakfast_plan"),
    updatedLunchPlan: stringValue("updated_lunch_plan"),
    updatedDinnerPlan: stringValue("updated_dinner_plan"),
    updatedSnackPlan: stringValue("updated_snack_plan"),
    coachMessage: stringValue("coach_message")
  };
}

/** Run the full dynamic-adjustment chain with school LLM when configured. */
export async function generateDynamicAdjustment(input: DynamicAdjustInput): Promise<DynamicAdjustmentResult> {
  const pre = preprocessAdjustment(input);
  if (pre.riskLevel === "safety_boundary") {
    const adjustment = makeSafetyAdjustment(pre);
    return { pre, retrievalHits: [] as RagHit[], adjustment, outputs: toDynamicAdjustOutputs(adjustment), source: "code-backend" };
  }
  if (!pre.needAdjustment) {
    const adjustment = makeNoAdjustment(pre);
    return { pre, retrievalHits: [] as RagHit[], adjustment, outputs: toDynamicAdjustOutputs(adjustment), source: "code-backend" };
  }
  if (pre.shouldSkipDinnerUpdate) {
    const adjustment = makeDinnerRecovery(input, pre);
    return { pre, retrievalHits: [] as RagHit[], adjustment, outputs: toDynamicAdjustOutputs(adjustment), source: "code-backend" };
  }

  const retrievalHits = retrieveKnowledge("dynamic", pre.retrievalQuery, 3);
  const plans = buildEventPlans(input, pre, retrievalHits);
  const fallbackAdjustment: DynamicAdjustment = {
    eventType: pre.eventType,
    shortReason: pre.fallbackTitle,
    impactSummary: pre.impactSummary,
    adjustmentScope: pre.adjustmentScope,
    adjustmentPrinciple: pre.adjustmentPrinciple,
    adjustmentReason: `${goalDirection(input.goal)}。${pre.adjustmentPrinciple} ${retrievalHits.length ? "已结合本地饮食策略与菜品库给出可执行替代。" : "已给出可执行替代。"}`,
    updatedBreakfastPlan: plans.breakfast,
    updatedLunchPlan: plans.lunch,
    updatedDinnerPlan: plans.dinner,
    updatedSnackPlan: plans.snack,
    coachMessage: "不用追求完美，选其中一个最容易做到的方案就可以。"
  };

  const adjustment = await generateDynamicWithSchoolLlm(input, pre, retrievalHits, fallbackAdjustment);
  return { pre, retrievalHits, adjustment, outputs: toDynamicAdjustOutputs(adjustment), source: "school-llm" };
}
