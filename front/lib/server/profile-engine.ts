import {
  calculateNutrition,
  normalizeActivityLevel,
  normalizeGender,
  normalizeGoal,
  type NutritionCalculation
} from "@/lib/server/nutrition";
import {
  buildProfileRetrievalQuery,
  retrieveProfileKnowledge,
  type RagHit
} from "@/lib/server/rag";
import { validateProfileSafety } from "@/lib/server/safety";
import { runSchoolJson } from "@/lib/server/llm";

export type ProfilePlanInput = {
  goal: string;
  age: number;
  gender: string;
  height_cm: number;
  weight_kg: number;
  activity_level: string;
  diet_preference?: string;
  food_restrictions?: string;
  meal_style?: string;
};

export type ProfilePlanOutputs = {
  user_profile_summary: string;
  bmr: number;
  tdee: number;
  target_calories: number;
  macro_guidance: string;
  plan_summary: string;
  breakfast_plan: string;
  lunch_plan: string;
  dinner_plan: string;
  snack_plan: string;
};

export type ProfilePlan = {
  userProfileSummary: string;
  bmr: number;
  tdee: number;
  targetCalories: number;
  macroGuidance: string;
  planSummary: string;
  breakfastPlan: string;
  lunchPlan: string;
  dinnerPlan: string;
  snackPlan: string;
};

export type ProfilePlanResult = {
  outputs: ProfilePlanOutputs;
  plan: ProfilePlan;
  ragHits: RagHit[];
  source: "school-llm" | "code-backend";
  warning?: string;
};

type NormalizedProfile = {
  originalGoal: string;
  goal: "减脂" | "维持" | "增肌";
  age: number;
  gender: string;
  genderLabel: string;
  heightCm: number;
  weightKg: number;
  activityLevel: "久坐少动" | "轻度运动" | "中度运动" | "高强度运动";
  dietPreference: string;
  foodRestrictions: string;
  mealStyle: string;
};

type RestrictionContext = {
  forbiddenTerms: string[];
  vegetarian: boolean;
  vegan: boolean;
  seafoodFree: boolean;
  dairyFree: boolean;
  eggFree: boolean;
  nutFree: boolean;
};

type DishCandidate = {
  title: string;
  source: string;
  category: string;
  mainIngredients: string;
  proteinLevel: string;
  suitabilityForLoss?: string;
  suitabilityForMuscle?: string;
  recommendation: string;
};

export class ProfileSafetyError extends Error {
  code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "ProfileSafetyError";
    this.code = code;
  }
}

function cleanText(value: unknown, fallback = "") {
  return typeof value === "string" ? value.trim() || fallback : value == null ? fallback : String(value).trim() || fallback;
}

function normalizeProfile(input: ProfilePlanInput): NormalizedProfile {
  const normalizedGender = normalizeGender(input.gender);
  return {
    originalGoal: cleanText(input.goal, "维持"),
    goal: normalizeGoal(input.goal),
    age: Number(input.age),
    gender: cleanText(input.gender, "未明确"),
    genderLabel: normalizedGender === "male" ? "男" : normalizedGender === "female" ? "女" : "性别未明确",
    heightCm: Number(input.height_cm),
    weightKg: Number(input.weight_kg),
    activityLevel: normalizeActivityLevel(input.activity_level),
    dietPreference: cleanText(input.diet_preference, "均衡、简单好执行"),
    foodRestrictions: cleanText(input.food_restrictions, "无"),
    mealStyle: cleanText(input.meal_style, "食堂、外卖或简单自炊均可")
  };
}

function assertProfileSafety(profile: NormalizedProfile) {
  const result = validateProfileSafety({
    goal: profile.originalGoal,
    age: profile.age,
    gender: profile.gender,
    heightCm: profile.heightCm,
    weightKg: profile.weightKg,
    activityLevel: profile.activityLevel,
    dietPreference: profile.dietPreference,
    foodRestrictions: profile.foodRestrictions,
    mealStyle: profile.mealStyle
  });

  if (!result.safe) {
    throw new ProfileSafetyError(result.code, result.message);
  }
}

function buildRestrictionContext(profile: NormalizedProfile): RestrictionContext {
  const combined = `${profile.dietPreference} ${profile.foodRestrictions}`;
  const vegetarian = /素食|素餐|不吃肉|不食肉/.test(combined);
  const vegan = /纯素|全素|vegan/i.test(combined);
  const seafoodFree = /海鲜过敏|不吃海鲜|不吃鱼|不吃虾|鱼虾过敏/.test(combined);
  const dairyFree = /乳糖不耐|牛奶过敏|奶制品过敏|不喝牛奶|不吃奶|不吃乳制品/.test(combined);
  const eggFree = /鸡蛋过敏|蛋类过敏|不吃鸡蛋|不吃蛋/.test(combined);
  const nutFree = /坚果过敏|花生过敏|不吃坚果|不吃花生/.test(combined);
  const forbiddenTerms = Array.from(
    new Set(
      profile.foodRestrictions
        .replace(/乳糖不耐受?/g, "牛奶 奶制品")
        .replace(/海鲜过敏/g, "海鲜 鱼 虾")
        .replace(/不吃|不喝|不喜欢|忌口|过敏|避免|暂无|没有|无/g, " ")
        .split(/[\s,，、/；;]+/)
        .map((item) => item.trim())
        .filter((item) => item.length >= 1)
    )
  );

  return {
    forbiddenTerms,
    vegetarian,
    vegan,
    seafoodFree,
    dairyFree,
    eggFree,
    nutFree
  };
}

function isFoodAllowed(value: string, context: RestrictionContext) {
  if (context.forbiddenTerms.some((term) => value.includes(term))) {
    return false;
  }

  if (context.vegan && /鸡蛋|蛋花|牛奶|酸奶|奶酪|肉|鸡|鸭|牛|猪|排骨|鱼|虾|海鲜/.test(value)) {
    return false;
  }

  if (context.vegetarian && /肉|鸡|鸭|牛|猪|排骨|鱼|虾|海鲜/.test(value)) {
    return false;
  }

  if (context.seafoodFree && /鱼|虾|海鲜|寿司/.test(value)) {
    return false;
  }

  if (context.dairyFree && /牛奶|酸奶|奶酪|乳制品/.test(value)) {
    return false;
  }

  if (context.eggFree && /鸡蛋|蛋花|卤蛋|煎蛋|水煮蛋/.test(value)) {
    return false;
  }

  if (context.nutFree && /坚果|花生/.test(value)) {
    return false;
  }

  return true;
}

function getBulletField(text: string, label: string) {
  const match = text.match(new RegExp(`^- ${label}：(.+)$`, "m"));
  return match?.[1]?.trim() || "";
}

function hitToDishCandidate(hit: RagHit): DishCandidate {
  return {
    title: hit.text.match(/^##\s+(.+)$/m)?.[1]?.trim() || "日常均衡餐",
    source: hit.source,
    category: getBulletField(hit.text, "类别"),
    mainIngredients: getBulletField(hit.text, "主要食材"),
    proteinLevel: getBulletField(hit.text, "蛋白质水平"),
    suitabilityForLoss: getBulletField(hit.text, "是否适合减脂"),
    suitabilityForMuscle: getBulletField(hit.text, "是否适合增肌"),
    recommendation:
      getBulletField(hit.text, "更适合的搭配建议") ||
      getBulletField(hit.text, "更适合的点法") ||
      getBulletField(hit.text, "推荐理由")
  };
}

function fallbackDishCandidates(profile: NormalizedProfile): DishCandidate[] {
  const isTakeoutOnly = /外卖|便利店/.test(profile.mealStyle) && !profile.mealStyle.includes("食堂");
  const canteen: DishCandidate[] = [
    { title: "清蒸鱼", source: "食堂", category: "食堂荤菜", mainIngredients: "鱼肉", proteinLevel: "高", recommendation: "搭配一份绿叶菜和适量米饭" },
    { title: "青椒牛肉丝", source: "食堂", category: "食堂小炒", mainIngredients: "牛肉、青椒", proteinLevel: "中高", recommendation: "搭配半份到一份米饭和一份清淡蔬菜" },
    { title: "西红柿炒鸡蛋", source: "食堂", category: "食堂家常菜", mainIngredients: "鸡蛋、西红柿", proteinLevel: "中", recommendation: "搭配一份绿叶菜和适量主食" },
    { title: "麻婆豆腐", source: "食堂", category: "食堂热菜", mainIngredients: "豆腐", proteinLevel: "中", recommendation: "少汁，搭配一份清炒蔬菜并控制米饭量" },
    { title: "土豆牛肉", source: "食堂", category: "食堂炖菜", mainIngredients: "牛肉、土豆", proteinLevel: "中", recommendation: "把土豆计入主食，另外搭配一份绿叶菜" },
    { title: "清炒西兰花配豆腐", source: "食堂", category: "食堂组合", mainIngredients: "西兰花、豆腐", proteinLevel: "中", recommendation: "搭配适量杂粮饭，保证一餐完整" }
  ];
  const takeout: DishCandidate[] = [
    { title: "麻辣烫", source: "外卖", category: "自选外卖", mainIngredients: "蔬菜、豆腐、鸡蛋、牛肉或虾", proteinLevel: "可高可低", recommendation: "多选蔬菜和豆制品，少粉少丸子，选择少油汤底" },
    { title: "黄焖鸡米饭", source: "外卖", category: "中式外卖套餐", mainIngredients: "鸡肉、土豆、米饭", proteinLevel: "中", recommendation: "备注少油少汁，米饭减量并额外加青菜" },
    { title: "日式简餐", source: "外卖", category: "清爽外卖", mainIngredients: "鱼肉或豆腐、米饭、蔬菜", proteinLevel: "中高", recommendation: "优先清淡主菜，酱汁分开并保留一份蔬菜" },
    { title: "自选快餐", source: "外卖", category: "快餐盒饭", mainIngredients: "瘦肉或豆制品、蔬菜、米饭", proteinLevel: "中", recommendation: "选择一份蛋白质、两份蔬菜和适量米饭" },
    { title: "豆腐杂粮饭", source: "外卖", category: "素食外卖", mainIngredients: "豆腐、杂粮饭、蔬菜", proteinLevel: "中", recommendation: "酱汁分开，蔬菜至少占一半" },
    { title: "便利店全麦三明治组合", source: "外卖", category: "便利店组合", mainIngredients: "全麦面包、蛋白质食材、水果", proteinLevel: "中", recommendation: "搭配无糖饮品，不额外选择薯片和甜饮" }
  ];

  return isTakeoutOnly ? takeout : [...canteen, ...takeout];
}

function getDishCandidates(profile: NormalizedProfile, ragHits: RagHit[], context: RestrictionContext) {
  const seen = new Set<string>();
  const candidates = [...ragHits.map(hitToDishCandidate), ...fallbackDishCandidates(profile)];
  const prefersTakeout = /外卖|便利店/.test(profile.mealStyle) && !profile.mealStyle.includes("食堂");
  const prefersCanteen = profile.mealStyle.includes("食堂") && !/外卖|便利店/.test(profile.mealStyle);
  const suitabilityRank = (candidate: DishCandidate) => {
    const suitability = profile.goal === "减脂" ? candidate.suitabilityForLoss : candidate.suitabilityForMuscle;
    if (!suitability) return 0;
    if (suitability.includes("很适合")) return 3;
    if (suitability.includes("较适合")) return 2;
    if (suitability === "适合") return 1;
    return 0;
  };

  return candidates
    .filter((candidate) => {
      if (seen.has(candidate.title)) return false;
      seen.add(candidate.title);
      const isSupportingDish =
        /主食替代|汤品|食堂蔬菜/.test(candidate.category) &&
        !/豆腐|豆制品|鸡蛋|蛋花|肉|鸡|鸭|牛|猪|鱼|虾/.test(candidate.mainIngredients);
      const unsuitableForGoal =
        (profile.goal === "减脂" && /不适合|不太适合/.test(candidate.suitabilityForLoss || "")) ||
        (profile.goal === "增肌" && /不适合|不太适合/.test(candidate.suitabilityForMuscle || ""));
      return !isSupportingDish && !unsuitableForGoal && isFoodAllowed(`${candidate.title} ${candidate.mainIngredients}`, context);
    })
    .sort((left, right) => {
      const leftPreferred =
        (prefersTakeout && left.source.includes("外卖")) || (prefersCanteen && left.source.includes("食堂")) ? 1 : 0;
      const rightPreferred =
        (prefersTakeout && right.source.includes("外卖")) || (prefersCanteen && right.source.includes("食堂")) ? 1 : 0;
      return rightPreferred - leftPreferred || suitabilityRank(right) - suitabilityRank(left);
    });
}

function takeAllowedFoods(options: string[], context: RestrictionContext, count: number) {
  return options.filter((option) => isFoodAllowed(option, context)).slice(0, count);
}

function getAlternativeProteinText(context: RestrictionContext) {
  const options = takeAllowedFoods(["鸡蛋", "豆腐或其他豆制品", "鱼虾", "瘦肉"], context, 4);
  return options.length ? options.join("、") : "符合已记录忌口的蛋白质食物";
}

function getMealScene(profile: NormalizedProfile, source: string) {
  if (/自己做|自炊|做饭|家里/.test(profile.mealStyle)) {
    return "自炊可参考";
  }

  if (source.includes("外卖")) {
    return "外卖可选";
  }

  return "食堂可选";
}

function formatDishCandidate(profile: NormalizedProfile, candidate: DishCandidate) {
  const recommendation = candidate.recommendation.replace(/[。；;]+$/, "");
  return `${getMealScene(profile, candidate.source)}${candidate.title}${recommendation ? `，${recommendation}` : ""}`;
}

function buildUserProfileSummary(profile: NormalizedProfile, nutrition: NutritionCalculation) {
  return `${profile.age}岁${profile.genderLabel}，目标${nutrition.normalizedGoal}，${nutrition.normalizedActivityLevel}，每日目标热量约${nutrition.targetCalories}千卡。偏好：${profile.dietPreference}；忌口：${profile.foodRestrictions}；就餐方式：${profile.mealStyle}。今日计划优先保证蛋白质、蔬菜和适量主食，不采用极端节食。`;
}

function buildBreakfastPlan(profile: NormalizedProfile, nutrition: NutritionCalculation, context: RestrictionContext) {
  const proteinOptions = takeAllowedFoods(
    context.vegan
      ? ["无糖豆浆", "豆腐脑", "豆腐干"]
      : ["水煮蛋", "无糖豆浆", "原味无糖酸奶", "豆腐脑"],
    context,
    nutrition.normalizedGoal === "增肌" ? 2 : 1
  );
  const carbohydrate = takeAllowedFoods(["燕麦", "全麦面包", "玉米", "红薯", "杂粮粥"], context, 1)[0] || "杂粮主食";
  const fruit = takeAllowedFoods(["苹果", "香蕉", "橙子"], context, 1)[0] || "当季水果";
  const proteins = proteinOptions.length ? proteinOptions.join(" + ") : "豆制品";
  const portion = nutrition.normalizedGoal === "增肌" ? "主食可按训练量增加一份" : "主食保持正常一份";
  const alternativeProteins = getAlternativeProteinText(context);

  return `早餐：${proteins} + ${carbohydrate} + ${fruit}；${portion}。原因：先补充蛋白质和稳定主食，减少上午过早饥饿；替代时可在${alternativeProteins}中选择，并继续避开已记录忌口。`;
}

function buildMealPlans(
  profile: NormalizedProfile,
  nutrition: NutritionCalculation,
  ragHits: RagHit[],
  context: RestrictionContext
) {
  const candidates = getDishCandidates(profile, ragHits, context);
  const allowedFallbacks = fallbackDishCandidates(profile).filter((candidate) =>
    isFoodAllowed(`${candidate.title} ${candidate.mainIngredients}`, context)
  );
  const safeGeneric: DishCandidate = {
    title: "忌口友好均衡餐",
    source: profile.mealStyle.includes("外卖") ? "外卖" : "食堂",
    category: "均衡组合",
    mainIngredients: "适合用户的蛋白质、主食和蔬菜",
    proteinLevel: "中",
    recommendation: "按已记录忌口选择一种可接受的蛋白质，搭配主食和两份蔬菜"
  };
  const lunch = candidates[0] || allowedFallbacks[0] || safeGeneric;
  const dinner = candidates.find((candidate) => candidate.title !== lunch.title) || candidates[1] || lunch;
  const alternative = candidates.find((candidate) => candidate.title !== lunch.title && candidate.title !== dinner.title) || dinner;
  const lunchPortion =
    nutrition.normalizedGoal === "增肌"
      ? "搭配一份到一份半主食和一份蔬菜"
      : nutrition.normalizedGoal === "减脂"
        ? "搭配半份到一份主食和两份蔬菜"
        : "搭配正常一份主食和一到两份蔬菜";
  const dinnerPortion =
    nutrition.normalizedGoal === "增肌"
      ? "训练前后保留充足主食，不只吃蔬菜"
      : nutrition.normalizedGoal === "减脂"
        ? "保持清淡但不跳餐，主食保留少量"
        : "按正常食量搭配主食和蔬菜";
  const restrictionInstruction =
    profile.foodRestrictions === "无" ? "少油少酱" : `遵守“${profile.foodRestrictions}”`;
  const alternativeProteins = getAlternativeProteinText(context);

  return {
    lunchPlan: `${formatDishCandidate(profile, lunch)}；${lunchPortion}。原因：午餐保留蛋白质、主食和蔬菜，更有利于下午稳定执行；替代：也可以选择${alternative.title}，继续${restrictionInstruction}。`,
    dinnerPlan: `${formatDishCandidate(profile, dinner)}；${dinnerPortion}。原因：晚餐围绕全天目标热量收尾，不通过断食或只吃蔬菜补偿；替代：可换成${alternative.title}，或用${alternativeProteins}搭配蔬菜。`
  };
}

function buildSnackPlan(profile: NormalizedProfile, nutrition: NutritionCalculation, context: RestrictionContext) {
  const fruit = takeAllowedFoods(["香蕉", "苹果", "橙子"], context, 1)[0] || "当季水果";
  const protein =
    takeAllowedFoods(
      context.vegan ? ["无糖豆浆", "豆腐干"] : ["原味无糖酸奶", "无糖豆浆", "水煮蛋"],
      context,
      1
    )[0] || "适合你的豆制品";
  const nuts = takeAllowedFoods(["少量坚果"], context, 1)[0];

  if (nutrition.normalizedGoal === "增肌") {
    return `加餐：训练前后或两餐间隔较长时，可选${fruit} + ${protein}${nuts ? `，也可少量搭配${nuts}` : ""}。原因：用于补充训练恢复所需的蛋白质和碳水；没有训练或不饿时不必强行加餐。`;
  }

  return `加餐为选做：饥饿或两餐间隔较长时，可选${fruit}、${protein}${nuts ? `或${nuts}` : ""}；不饿可以不吃。原因：加餐用于避免过度饥饿，不是每天必须完成的任务。`;
}

function buildPlanOutputs(profile: NormalizedProfile, nutrition: NutritionCalculation, ragHits: RagHit[]) {
  const context = buildRestrictionContext(profile);
  const breakfastPlan = buildBreakfastPlan(profile, nutrition, context);
  const { lunchPlan, dinnerPlan } = buildMealPlans(profile, nutrition, ragHits, context);
  const snackPlan = buildSnackPlan(profile, nutrition, context);
  const calorieDirection =
    nutrition.normalizedGoal === "减脂"
      ? "保持温和热量缺口"
      : nutrition.normalizedGoal === "增肌"
        ? "保持适度热量盈余"
        : "接近日常消耗水平";

  return {
    user_profile_summary: buildUserProfileSummary(profile, nutrition),
    bmr: nutrition.bmr,
    tdee: nutrition.tdee,
    target_calories: nutrition.targetCalories,
    macro_guidance: nutrition.macroGuidance,
    plan_summary: `今日计划围绕约${nutrition.targetCalories}千卡和${nutrition.normalizedGoal}目标安排，${calorieDirection}；优先选择${profile.mealStyle}中现实可获得的蛋白质、蔬菜和主食，并严格避开${profile.foodRestrictions === "无" ? "未发现的额外忌口" : profile.foodRestrictions}。`,
    breakfast_plan: breakfastPlan,
    lunch_plan: lunchPlan,
    dinner_plan: dinnerPlan,
    snack_plan: snackPlan
  } satisfies ProfilePlanOutputs;
}

function assertCompleteOutputs(outputs: ProfilePlanOutputs) {
  const stringFields: Array<keyof ProfilePlanOutputs> = [
    "user_profile_summary",
    "macro_guidance",
    "plan_summary",
    "breakfast_plan",
    "lunch_plan",
    "dinner_plan",
    "snack_plan"
  ];

  if (stringFields.some((field) => typeof outputs[field] !== "string" || !String(outputs[field]).trim())) {
    throw new Error("profile_plan_incomplete_string_output");
  }

  if (![outputs.bmr, outputs.tdee, outputs.target_calories].every((value) => Number.isFinite(value) && value > 0)) {
    throw new Error("profile_plan_invalid_numeric_output");
  }
}

function getStringField(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function buildProfilePlanSystemPrompt() {
  return `你是 NutriChat 的今日饮食计划生成助手。

你的任务：
基于用户画像、热量计算结果和知识检索内容，生成一份今天可执行的饮食计划。

核心规则：
1. 必须使用计算节点提供的 bmr、tdee、target_calories，不要重新计算。
2. 必须遵守用户的 food_restrictions，不推荐用户明确忌口、过敏或不吃的食物。
3. 饮食计划必须符合用户 goal。
4. 饮食计划必须适配 meal_style，例如食堂、外卖、自己做、宿舍、上班等。
5. 优先参考知识检索中的菜品和搭配。
6. 如果知识检索内容不足，可以给通用但合理的饮食搭配，但不要声称来自知识库。
7. 不要给极端节食、过度补偿、危险减重建议。
8. 每餐要具体到菜名/食物组合，不要只写原则。
9. 输出要具体、可执行、简洁。
10. 输出必须是严格 JSON，不要 markdown，不要解释。
11. 字段名必须完全一致，不要新增字段，不要删除字段。`;
}

function buildProfilePlanUserPrompt(profile: NormalizedProfile, nutrition: NutritionCalculation, ragHits: RagHit[]) {
  const context = ragHits.map((hit) => `[${hit.source} / ${hit.chunkId}]\n${hit.text}`).join("\n\n");

  return `请根据以下信息生成今日饮食计划。

用户画像摘要：
${buildUserProfileSummary(profile, nutrition)}

结构化用户信息：
- goal: ${profile.goal}
- age: ${profile.age}
- gender: ${profile.gender}
- height_cm: ${profile.heightCm}
- weight_kg: ${profile.weightKg}
- activity_level: ${profile.activityLevel}
- diet_preference: ${profile.dietPreference}
- food_restrictions: ${profile.foodRestrictions}
- meal_style: ${profile.mealStyle}

热量计算：
- bmr: ${nutrition.bmr}
- tdee: ${nutrition.tdee}
- target_calories: ${nutrition.targetCalories}
- macro_guidance: ${nutrition.macroGuidance}

知识检索结果：
${context || "无可用检索结果"}

生成要求：
1. plan_summary 用 1-2 句话说明今日计划思路，必须围绕目标热量和用户目标。
2. breakfast_plan、lunch_plan、dinner_plan、snack_plan 都要具体可执行。
3. 每餐尽量包含蛋白质、主食、蔬菜或水果的搭配说明。
4. 必须适配用户的 meal_style，例如食堂、外卖、自己做、宿舍、上班等。
5. 必须遵守 food_restrictions，不推荐用户明确忌口、过敏或不吃的食物。
6. 优先参考知识检索结果中的菜品和搭配；如果检索内容不足，可以给通用但合理的饮食建议。
7. 不要重新计算热量，不要修改 bmr、tdee、target_calories。
8. 不要给极端节食、过度补偿、危险减重建议。
9. 不要输出 markdown。
10. 输出必须是严格 JSON，不要解释。

输出 JSON：
{
  "plan_summary": "",
  "breakfast_plan": "",
  "lunch_plan": "",
  "dinner_plan": "",
  "snack_plan": ""
}`;
}

async function generateProfilePlanWithSchoolLlm(
  profile: NormalizedProfile,
  nutrition: NutritionCalculation,
  ragHits: RagHit[],
  fallbackOutputs: ProfilePlanOutputs
) {
  const raw = await runSchoolJson<Record<string, unknown>>({
    systemPrompt: buildProfilePlanSystemPrompt(),
    userPrompt: buildProfilePlanUserPrompt(profile, nutrition, ragHits),
    temperature: 0.25
  });
  const outputs: ProfilePlanOutputs = {
    ...fallbackOutputs,
    plan_summary: getStringField(raw.plan_summary) || fallbackOutputs.plan_summary,
    breakfast_plan: getStringField(raw.breakfast_plan) || fallbackOutputs.breakfast_plan,
    lunch_plan: getStringField(raw.lunch_plan) || fallbackOutputs.lunch_plan,
    dinner_plan: getStringField(raw.dinner_plan) || fallbackOutputs.dinner_plan,
    snack_plan: getStringField(raw.snack_plan) || fallbackOutputs.snack_plan
  };

  assertCompleteOutputs(outputs);
  return outputs;
}

export function profilePlanFromOutputs(outputs: ProfilePlanOutputs): ProfilePlan {
  return {
    userProfileSummary: outputs.user_profile_summary,
    bmr: outputs.bmr,
    tdee: outputs.tdee,
    targetCalories: outputs.target_calories,
    macroGuidance: outputs.macro_guidance,
    planSummary: outputs.plan_summary,
    breakfastPlan: outputs.breakfast_plan,
    lunchPlan: outputs.lunch_plan,
    dinnerPlan: outputs.dinner_plan,
    snackPlan: outputs.snack_plan
  };
}

function appendIfMissing(value: string, addition: string) {
  const trimmed = value.trim();
  if (/原因|为什么|替代|可换|可选|执行/.test(trimmed)) {
    return trimmed;
  }
  return `${trimmed}；${addition}`;
}

export function mergeDifyProfileOutputs(
  rawOutputs: Record<string, unknown>,
  fallback: ProfilePlanOutputs,
  input: ProfilePlanInput
): ProfilePlanOutputs {
  const getString = (key: keyof ProfilePlanOutputs) => {
    const value = rawOutputs[key];
    return typeof value === "string" && value.trim() ? value.trim() : String(fallback[key]);
  };
  const getNumber = (key: "bmr" | "tdee" | "target_calories") => {
    const value = rawOutputs[key];
    const parsed = typeof value === "number" ? value : Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback[key];
  };
  const restrictions = cleanText(input.food_restrictions, "已填写的忌口");
  const restrictionInstruction =
    restrictions === "已填写的忌口" || restrictions === "无" ? "少油少酱" : `遵守“${restrictions}”`;
  const normalizedProfile = normalizeProfile(input);
  const restrictionContext = buildRestrictionContext(normalizedProfile);
  const alternativeProteins = getAlternativeProteinText(restrictionContext);
  const preference = cleanText(input.diet_preference, "均衡、简单好执行");
  const mealStyle = cleanText(input.meal_style, "食堂、外卖或简单自炊");

  const outputs: ProfilePlanOutputs = {
    user_profile_summary: getString("user_profile_summary"),
    bmr: getNumber("bmr"),
    tdee: getNumber("tdee"),
    target_calories: getNumber("target_calories"),
    macro_guidance: appendIfMissing(
      getString("macro_guidance"),
      "解释：先保证蛋白质和主食不过度缺失，再根据饥饿感和活动量微调。"
    ),
    plan_summary: appendIfMissing(
      getString("plan_summary"),
      `执行逻辑：按“${preference}”和“${mealStyle}”适配，并保留现实替代空间。`
    ),
    breakfast_plan: appendIfMissing(
      getString("breakfast_plan"),
      `原因：早餐先补充蛋白质和稳定主食；替代时可在${alternativeProteins}中选择。`
    ),
    lunch_plan: appendIfMissing(
      getString("lunch_plan"),
      `原因：午餐保留蛋白质、主食和蔬菜更容易持续执行；替代时选择同类蛋白质，并${restrictionInstruction}。`
    ),
    dinner_plan: appendIfMissing(
      getString("dinner_plan"),
      `原因：晚餐清淡但不跳餐；替代时可用${alternativeProteins}搭配菌菇和蔬菜。`
    ),
    snack_plan: appendIfMissing(
      getString("snack_plan"),
      "原因：加餐为选做，不饿可以不吃；需要时选择水果、适合自己的无糖饮品或少量坚果。"
    )
  };

  assertCompleteOutputs(outputs);
  return outputs;
}

export function buildLocalFallbackProfilePlan(input: ProfilePlanInput): ProfilePlanResult {
  const profile = normalizeProfile(input);
  assertProfileSafety(profile);
  const nutrition = calculateNutrition({
    goal: profile.goal,
    age: profile.age,
    gender: profile.gender,
    heightCm: profile.heightCm,
    weightKg: profile.weightKg,
    activityLevel: profile.activityLevel
  });
  const outputs = buildPlanOutputs(profile, nutrition, []);
  assertCompleteOutputs(outputs);
  return {
    outputs,
    plan: profilePlanFromOutputs(outputs),
    ragHits: [],
    source: "code-backend"
  };
}

export async function buildProfilePlan(input: ProfilePlanInput): Promise<ProfilePlanResult> {
  const profile = normalizeProfile(input);
  assertProfileSafety(profile);
  const nutrition = calculateNutrition({
    goal: profile.goal,
    age: profile.age,
    gender: profile.gender,
    heightCm: profile.heightCm,
    weightKg: profile.weightKg,
    activityLevel: profile.activityLevel
  });
  const query = buildProfileRetrievalQuery({
    goal: profile.goal,
    targetCalories: nutrition.targetCalories,
    activityLevel: profile.activityLevel,
    mealStyle: profile.mealStyle,
    dietPreference: profile.dietPreference,
    foodRestrictions: profile.foodRestrictions
  });
  const ragHits = await retrieveProfileKnowledge(query, {
    topK: 8,
    goal: profile.goal,
    mealStyle: profile.mealStyle,
    foodRestrictions: profile.foodRestrictions
  });

  const fallbackOutputs = buildPlanOutputs(profile, nutrition, ragHits);
  assertCompleteOutputs(fallbackOutputs);

  const outputs = await generateProfilePlanWithSchoolLlm(profile, nutrition, ragHits, fallbackOutputs);

  return {
    outputs,
    plan: profilePlanFromOutputs(outputs),
    ragHits,
    source: "school-llm"
  };
}
