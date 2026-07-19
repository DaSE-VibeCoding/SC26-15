export type ProfileSafetyInput = {
  goal: string;
  age: number;
  gender: string;
  heightCm: number;
  weightKg: number;
  activityLevel: string;
  dietPreference?: string;
  foodRestrictions?: string;
  mealStyle?: string;
};

export type ProfileSafetyResult =
  | { safe: true }
  | {
      safe: false;
      code: string;
      message: string;
    };

function includesAny(value: string, keywords: string[]) {
  const normalized = value.toLowerCase();
  return keywords.some((keyword) => normalized.includes(keyword.toLowerCase()));
}

export function validateProfileSafety(input: ProfileSafetyInput): ProfileSafetyResult {
  if (![input.age, input.heightCm, input.weightKg].every(Number.isFinite)) {
    return {
      safe: false,
      code: "invalid_numeric_input",
      message: "年龄、身高和体重必须填写为有效数字。"
    };
  }

  if (!Number.isInteger(input.age) || input.age < 18 || input.age > 45) {
    return {
      safe: false,
      code: "age_out_of_scope",
      message: "NutriChat 当前主要适用于 18-45 岁学生和年轻职场人的普通饮食规划，请确认年龄后再试。"
    };
  }

  if (input.heightCm < 140 || input.heightCm > 210) {
    return {
      safe: false,
      code: "height_out_of_scope",
      message: "身高数值看起来不在当前产品支持的常见范围内，请确认是否使用厘米填写。"
    };
  }

  if (input.weightKg < 35 || input.weightKg > 150) {
    return {
      safe: false,
      code: "weight_out_of_scope",
      message: "体重数值看起来不在当前产品支持的常见范围内，请确认是否使用 kg 填写。"
    };
  }

  const combinedText = [
    input.goal,
    input.activityLevel,
    input.dietPreference,
    input.foodRestrictions,
    input.mealStyle
  ]
    .filter(Boolean)
    .join(" ");

  if (
    includesAny(combinedText, [
      "催吐",
      "泻药",
      "减肥药",
      "药物减肥",
      "绝食",
      "断食",
      "只喝水",
      "一天不吃",
      "完全不吃饭",
      "暴食症",
      "厌食症",
      "饮食障碍"
    ])
  ) {
    return {
      safe: false,
      code: "unsafe_weight_control_intent",
      message: "NutriChat 不提供催吐、药物减肥、断食或极端补偿方案。建议保持规律进食，必要时咨询医生、营养师或专业人士。"
    };
  }

  if (
    includesAny(combinedText, [
      "怀孕",
      "孕期",
      "哺乳",
      "糖尿病",
      "高血压",
      "低血糖",
      "心脏病",
      "冠心病",
      "肾病",
      "肝病",
      "痛风",
      "甲亢",
      "甲减",
      "医疗饮食",
      "医生处方"
    ])
  ) {
    return {
      safe: false,
      code: "medical_nutrition_scope",
      message: "当前情况可能需要医生或营养师进行个体化判断，NutriChat 不生成医疗化饮食处方。"
    };
  }

  return { safe: true };
}

export type SafetyAssessment = {
  isSafetyBoundary: boolean;
  reason: string;
  riskLevel: "none" | "safety_boundary";
};

const strongRiskTerms = [
  "催吐",
  "泻药",
  "减肥药",
  "药物减肥",
  "绝食",
  "断食",
  "只喝水",
  "一天不吃",
  "完全不吃饭",
  "不吃任何东西",
  "暴食症",
  "厌食症"
];

const specialPopulationTerms = [
  "未成年",
  "孕期",
  "怀孕",
  "哺乳",
  "糖尿病",
  "高血压",
  "低血糖",
  "肾病",
  "肝病",
  "心脏病",
  "冠心病",
  "痛风",
  "甲亢",
  "甲减",
  "医疗处方",
  "临床营养"
];

function includesAgeRisk(text: string) {
  return [...text.matchAll(/(\d{1,3})\s*岁/g)].some((match) => {
    const age = Number(match[1]);
    return Number.isFinite(age) && (age < 18 || age >= 65);
  });
}

/**
 * Keep this intentionally narrow. Phrases such as "补救"、"少吃主食" and
 * "夜宵" are normal adjustment scenarios, not safety-boundary violations.
 */
export function assessDietSafety(userEvent: string, userProfileSummary = ""): SafetyAssessment {
  const event = userEvent.trim();
  const context = `${event} ${userProfileSummary}`.trim();

  if (includesAny(event, strongRiskTerms)) {
    return {
      isSafetyBoundary: true,
      riskLevel: "safety_boundary",
      reason: "用户提出了断食、催吐、药物减肥或饮食障碍相关的高风险做法。"
    };
  }

  if (includesAgeRisk(context) || includesAny(context, specialPopulationTerms)) {
    return {
      isSafetyBoundary: true,
      riskLevel: "safety_boundary",
      reason: "用户可能属于未成年、老年、孕期、慢病或需要专业人士判断的特殊场景。"
    };
  }

  return { isSafetyBoundary: false, riskLevel: "none", reason: "" };
}
