export type NormalizedGoal = "减脂" | "维持" | "增肌";
export type NormalizedActivityLevel = "久坐少动" | "轻度运动" | "中度运动" | "高强度运动";
export type NormalizedGender = "male" | "female" | "unknown";

export type NutritionInput = {
  goal: string;
  age: number;
  gender: string;
  heightCm: number;
  weightKg: number;
  activityLevel: string;
};

export type NutritionCalculation = {
  normalizedGoal: NormalizedGoal;
  normalizedActivityLevel: NormalizedActivityLevel;
  normalizedGender: NormalizedGender;
  activityFactor: number;
  bmr: number;
  tdee: number;
  targetCalories: number;
  macroGuidance: string;
};

function includesAny(value: string, keywords: string[]) {
  const normalized = value.trim().toLowerCase();
  return keywords.some((keyword) => normalized.includes(keyword.toLowerCase()));
}

export function normalizeGoal(value: string): NormalizedGoal {
  if (includesAny(value, ["增肌", "增重", "长肌肉", "muscle", "gain"])) {
    return "增肌";
  }

  if (includesAny(value, ["减脂", "减肥", "减重", "瘦", "fat loss", "lose"])) {
    return "减脂";
  }

  return "维持";
}

export function normalizeActivityLevel(value: string): NormalizedActivityLevel {
  if (includesAny(value, ["高强度", "高运动", "重度运动", "剧烈运动", "heavy", "high", "intense"])) {
    return "高强度运动";
  }

  if (includesAny(value, ["中度", "中等", "适中", "适量", "moderate"])) {
    return "中度运动";
  }

  if (includesAny(value, ["轻度", "轻微", "低强度", "偶尔运动", "light"])) {
    return "轻度运动";
  }

  return "久坐少动";
}

export function normalizeGender(value: string): NormalizedGender {
  const normalized = value.trim().toLowerCase();

  if (["男", "男性", "男生", "male", "m"].includes(normalized)) {
    return "male";
  }

  if (["女", "女性", "女生", "female", "f"].includes(normalized)) {
    return "female";
  }

  return "unknown";
}

export function getActivityFactor(activityLevel: NormalizedActivityLevel) {
  const factorMap: Record<NormalizedActivityLevel, number> = {
    久坐少动: 1.2,
    轻度运动: 1.375,
    中度运动: 1.55,
    高强度运动: 1.725
  };

  return factorMap[activityLevel];
}

export function getMacroGuidance(goal: NormalizedGoal) {
  if (goal === "减脂") {
    return "优先保证蛋白质摄入，保持温和热量缺口，不建议极端节食。";
  }

  if (goal === "增肌") {
    return "保证蛋白质和训练前后碳水，保持适度热量盈余。";
  }

  return "围绕维持热量，平衡蛋白质、碳水和脂肪摄入。";
}

export function calculateNutrition(input: NutritionInput): NutritionCalculation {
  const numericValues = [input.age, input.heightCm, input.weightKg];

  if (numericValues.some((value) => !Number.isFinite(value))) {
    throw new Error("nutrition_input_not_finite");
  }

  const normalizedGoal = normalizeGoal(input.goal);
  const normalizedActivityLevel = normalizeActivityLevel(input.activityLevel);
  const normalizedGender = normalizeGender(input.gender);
  const maleBmr = 10 * input.weightKg + 6.25 * input.heightCm - 5 * input.age + 5;
  const femaleBmr = 10 * input.weightKg + 6.25 * input.heightCm - 5 * input.age - 161;
  const rawBmr =
    normalizedGender === "male"
      ? maleBmr
      : normalizedGender === "female"
        ? femaleBmr
        : (maleBmr + femaleBmr) / 2;
  const activityFactor = getActivityFactor(normalizedActivityLevel);
  const rawTdee = rawBmr * activityFactor;
  const targetCalories =
    normalizedGoal === "增肌"
      ? Math.round(rawTdee + 300)
      : normalizedGoal === "减脂"
        ? Math.round(Math.max(rawTdee - 400, 1200))
        : Math.round(rawTdee);

  return {
    normalizedGoal,
    normalizedActivityLevel,
    normalizedGender,
    activityFactor,
    bmr: Math.round(rawBmr),
    tdee: Math.round(rawTdee),
    targetCalories,
    macroGuidance: getMacroGuidance(normalizedGoal)
  };
}
