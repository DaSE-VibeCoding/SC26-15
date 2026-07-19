export type ProfileFormState = {
  goal: string;
  age: number;
  gender: string;
  height_cm: number;
  weight_kg: number;
  activity_level: string;
  diet_preference: string;
  food_restrictions: string;
  meal_style: string;
};

export type MealPlan = {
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

export const INITIAL_PROFILE: ProfileFormState = {
  goal: "减脂",
  age: 26,
  gender: "女",
  height_cm: 165,
  weight_kg: 58,
  activity_level: "轻度运动",
  diet_preference: "高蛋白、简单好执行",
  food_restrictions: "不吃香菜",
  meal_style: "工作日外卖、晚饭简单做"
};

export const PROFILE_FIELDS: Array<{
  key: keyof ProfileFormState;
  label: string;
  type: "text" | "number" | "select";
  help: string;
  required: boolean;
  placeholder?: string;
  options?: string[];
}> = [
  {
    key: "goal",
    label: "目标",
    type: "select",
    help: "用于决定热量缺口或盈余，例如减脂、维持、增肌。",
    required: true,
    options: ["减脂", "维持", "增肌"]
  },
  { key: "age", label: "年龄", type: "number", help: "请输入整数，例如 26。", required: true, placeholder: "26" },
  { key: "gender", label: "性别", type: "select", help: "用于估算基础代谢。", required: true, options: ["女", "男"] },
  { key: "height_cm", label: "身高 cm", type: "number", help: "请输入厘米数，例如 165。", required: true, placeholder: "165" },
  { key: "weight_kg", label: "体重 kg", type: "number", help: "请输入公斤数，例如 58。", required: true, placeholder: "58" },
  { key: "activity_level", label: "活动水平", type: "select", help: "用于估算每日总消耗 TDEE。", required: true, options: ["久坐少动", "轻度运动", "中度运动", "高强度运动"] },
  { key: "diet_preference", label: "饮食偏好", type: "text", help: "例如高蛋白、清淡、方便省事、食堂友好。", required: false, placeholder: "高蛋白、简单好执行" },
  { key: "food_restrictions", label: "忌口", type: "text", help: "例如不吃香菜、不喝牛奶、无。", required: false, placeholder: "不吃香菜" },
  { key: "meal_style", label: "就餐方式", type: "text", help: "例如食堂为主、工作日外卖、早餐简单。", required: false, placeholder: "工作日外卖、晚饭简单做" }
];
