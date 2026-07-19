"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ChangeEvent } from "react";
import { GeneratingStage as GeneratingStageView } from "@/components/GeneratingStage";
import { ProfileForm } from "@/components/ProfileForm";
import {
  AdjustmentView,
  DashboardHomeView,
  EmptyProductState,
  NutritionView,
  ProductSidebar,
  ProfileView,
  ProgressView
} from "@/components/ProductViews";
import type { AdjustmentResult } from "@/lib/dashboard-types";
import { INITIAL_PROFILE, type MealPlan, type ProfileFormState } from "@/lib/profile-types";

type Stage = "profile" | "generating" | "dashboard";

type ProfilePlanApiResult =
  | {
      ok: true;
      plan: MealPlan;
      status?: string;
    }
  | { ok: false; error?: string };

type DynamicAdjustApiResult =
  | {
      ok: true;
      adjustment: {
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
      source?: string;
      status?: string;
    }
  | { ok: false; error?: string; detail?: unknown; status?: number };

const generationSteps = ["计算基础代谢与目标热量", "匹配你的食堂/外卖习惯", "生成今日三餐与动态调整入口"];

function getUpdatedPlanField(updatedValue: string, currentValue: string) {
  const trimmed = updatedValue.trim();
  return trimmed.length > 0 ? trimmed : currentValue;
}

function formatAdjustmentField(value: string) {
  return value
    .split(/\n+/)
    .map((line) => line.trim().replace(/^[-*•]\s*/, ""))
    .filter(Boolean)
    .join("；");
}

function isPastDinnerAdjustment(text: string) {
  return /晚餐.*(已|已经).*(结束|过了)|晚饭.*(已|已经).*(结束|过了)|今晚.*(晚餐|晚饭).*(已|已经).*(结束|过了)|饮食调整窗口.*(关闭|结束)|今天.*不.*(补偿|加餐)|明天.*(恢复|回到|照常)/.test(text);
}

const generationFlow = [
  {
    title: "正在读取你的基础信息",
    detail: "结合年龄、身高、体重与活动水平，计算基础代谢和热量区间"
  },
  {
    title: "正在匹配可执行饮食场景",
    detail: "根据你的食堂、外卖和口味偏好，筛选更容易坚持的搭配"
  },
  {
    title: "正在生成今日平衡方案",
    detail: "平衡蛋白质、碳水与饱腹感，输出早餐、午餐、晚餐和加餐建议"
  }
] as const;

const generationThoughts = [
  "正在根据你的基础代谢计算更合适的热量缺口...",
  "正在结合你的就餐习惯筛选更容易执行的菜品...",
  "正在平衡蛋白质、主食和饱腹感，让计划更好坚持...",
  "正在为今天可能出现的变化预留动态调整空间..."
] as const;

const generationTips = [
  "减脂不等于不吃主食，关键是总量和搭配。",
  "先保证蛋白质，再去谈热量控制，执行会更稳。",
  "可执行的饮食计划，比看起来完美的计划更重要。",
  "遇到聚餐或临时变化，后续动态调整比自责更有效。"
] as const;

const IMPORT_FIELD_ALIASES: Record<keyof ProfileFormState, string[]> = {
  goal: ["目标", "goal"],
  age: ["年龄", "age"],
  gender: ["性别", "gender"],
  height_cm: ["身高", "height_cm", "身高cm", "height"],
  weight_kg: ["体重", "weight_kg", "体重kg", "weight"],
  activity_level: ["活动水平", "activity_level", "运动水平"],
  diet_preference: ["饮食偏好", "diet_preference", "偏好"],
  food_restrictions: ["忌口过敏", "忌口", "过敏", "food_restrictions"],
  meal_style: ["就餐方式", "用餐方式", "meal_style"]
};

const DASHBOARD_STORAGE_KEY = "nutrichat-dashboard-state-v1";
const DEFAULT_ADJUSTMENT_TEXT = "输入今天发生的变化，例如聚餐、加班、运动增加，NutriChat 会给你调整建议。";
const ADJUSTMENT_LOADING_TEXT = "NutriChat 正在分析你的情况，并结合当前计划生成调整建议...";

function isTransientAdjustmentText(value: string) {
  return value.trim() === ADJUSTMENT_LOADING_TEXT;
}

function validateProfileBoundary(profile: ProfileFormState) {
  const age = Number(profile.age);
  const height = Number(profile.height_cm);
  const weight = Number(profile.weight_kg);

  if (!Number.isFinite(age) || age < 18 || age > 45) {
    return "NutriChat 当前主要适用于 18-45 岁学生和年轻职场人的日常饮食规划。请确认年龄后再生成计划。";
  }

  if (!Number.isFinite(height) || height < 140 || height > 210) {
    return "身高数值看起来不在常见范围内，请确认是否填写为厘米，例如 165。";
  }

  if (!Number.isFinite(weight) || weight < 35 || weight > 150) {
    return "体重数值看起来不在常见范围内，请确认是否填写为 kg，例如 58。NutriChat 暂不处理极端体重或医疗管理场景。";
  }

  return "";
}

function getFriendlyDynamicError(error: unknown) {
  const message = error instanceof Error ? error.message : "";

  if (/load failed|failed to fetch|network|timeout|timed out|Dify/i.test(message)) {
    return "这次动态调整生成失败，可能是 AI 工作流响应较慢或网络波动。你可以点“发起调整”重试；如果已经吃多了，先按“晚餐清淡、补水、明天正常吃”的简化方案执行。";
  }

  return message || "动态调整调用失败。你可以重试，或先按清淡晚餐和明天恢复正常节奏执行。";
}

function normalizeImportKey(value: string) {
  return value.toLowerCase().replace(/[\s_\-：:，,。.;；（）()]/g, "");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function extractNumber(value: unknown) {
  const text = String(value ?? "").trim();
  const match = text.match(/-?\d+(?:\.\d+)?/);

  if (!match) {
    return Number.NaN;
  }

  return Number(match[0]);
}

function normalizeActivityLevel(value: string) {
  const text = value.trim().replace(/\s+/g, "");
  const compact = text.replace(/[，,。．、·\-_/\\]/g, "");

  if (
    compact.includes("久坐") ||
    compact.includes("少动") ||
    compact.includes("不运动") ||
    compact.includes("极少运动")
  ) {
    return "久坐少动";
  }

  if (
    compact.includes("轻度运动") ||
    compact.includes("轻运动") ||
    compact.includes("轻微运动") ||
    compact.includes("低强度运动")
  ) {
    return "轻度运动";
  }

  if (
    compact.includes("中度运动") ||
    compact.includes("中等运动") ||
    compact.includes("中等活动") ||
    compact.includes("适中") ||
    compact.includes("适量") ||
    compact.includes("中运动") ||
    compact.includes("中强度运动")
  ) {
    return "中度运动";
  }

  if (
    compact.includes("高强度运动") ||
    compact.includes("高运动") ||
    compact.includes("重度运动") ||
    compact.includes("高强度")
  ) {
    return "高强度运动";
  }

  return text || value;
}

function extractFirstMatch(text: string, patterns: RegExp[]) {
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match?.[1]) {
      return match[1].trim();
    }
  }

  return "";
}

function cleanNaturalText(text: string) {
  return text.replace(/\s+/g, " ").replace(/[，,。；;、]/g, "，").trim();
}

function extractNaturalRestriction(text: string) {
  const normalized = cleanNaturalText(text);
  const restriction = extractFirstMatch(normalized, [
    /(不吃[^，。；;,.]*(?:，但[^，。；;,.]*)?)/,
    /(不喝[^，。；;,.]*(?:，但[^，。；;,.]*)?)/,
    /(忌口[^，。；;,.]*(?:，但[^，。；;,.]*)?)/,
    /(过敏[^，。；;,.]*(?:，但[^，。；;,.]*)?)/
  ]);

  return restriction.replace(/^忌口[:：]?/, "").replace(/^过敏[:：]?/, "").trim();
}

function extractNaturalDietPreference(text: string) {
  const normalized = cleanNaturalText(text);
  const preferences: string[] = [];

  if (/高蛋白|蛋白/.test(normalized)) preferences.push("高蛋白");
  if (/清淡/.test(normalized)) preferences.push("清淡");
  if (/甜|甜食|爱吃甜|喜欢吃甜/.test(normalized)) preferences.push("喜欢甜口");
  if (/简单|方便|省事|好执行/.test(normalized)) preferences.push("简单好执行");
  if (/食堂|外卖/.test(normalized)) preferences.push("食堂外卖常见");

  const explicitPreference = extractFirstMatch(normalized, [
    /(?:饮食偏好|偏好|喜欢|爱吃)[:：]?([^，。；;,.]+)/,
    /希望(?:计划)?([^，。；;,.]+)/
  ]);

  if (explicitPreference && !preferences.some((item) => explicitPreference.includes(item))) {
    preferences.push(explicitPreference);
  }

  return Array.from(new Set(preferences)).join("、");
}

function extractNaturalMealStyle(text: string) {
  const normalized = cleanNaturalText(text);

  if (/食堂/.test(normalized) && /外卖/.test(normalized)) {
    return "食堂外卖为主";
  }

  if (/工作日外卖/.test(normalized)) {
    return "工作日外卖";
  }

  if (/外卖/.test(normalized)) {
    return "外卖为主";
  }

  if (/食堂/.test(normalized)) {
    return "食堂为主";
  }

  if (/自己做|自炊|做饭|家里做|晚饭简单做/.test(normalized)) {
    return "自己做饭为主";
  }

  return "";
}

function extractNaturalActivityLevel(text: string) {
  const normalized = cleanNaturalText(text);

  if (/高强度|高运动|重度运动|经常健身/.test(normalized)) return "高强度运动";
  if (/中度|中等|适中|适量|运动适中|运动适量/.test(normalized)) return "中度运动";
  if (/轻度|轻微|低强度|偶尔运动|偶尔跑步/.test(normalized)) return "轻度运动";
  if (/久坐|少动|不运动|很少运动/.test(normalized)) return "久坐少动";

  return "";
}

function parseImportedProfile(raw: string) {
  const text = raw.trim();

  if (!text) {
    return {
      profile: { ...INITIAL_PROFILE },
      matchedFields: 0,
      note: "请先输入或上传测试案例。"
    };
  }

  let source: Record<string, unknown> = {};

  try {
    const parsed = JSON.parse(text);
    if (isRecord(parsed)) {
      source = parsed;
    }
  } catch {
    const normalized = text
      .replace(/\r\n/g, "\n")
      .replace(/[；;]/g, "\n")
      .replace(/^[\s>*\-•]+/gm, "");
    const lines = normalized.split(/\n+/).map((line) => line.trim()).filter(Boolean);
    const pairs: Record<string, unknown> = {};

    for (const line of lines) {
      const match = line.match(/^([^:：]+)\s*[:：]\s*(.+)$/);
      if (match) {
        pairs[match[1].trim()] = match[2].trim();
      }
    }

    source = pairs;
  }

  const nestedSource = isRecord(source.profile)
    ? source.profile
    : isRecord(source.data)
      ? source.data
      : source;
  const profile = { ...INITIAL_PROFILE };
  let matchedFields = 0;
  const matchedKeys = new Set<keyof ProfileFormState>();

  const findValue = (aliases: string[]) => {
    for (const [key, value] of Object.entries(nestedSource)) {
      const normalizedKey = normalizeImportKey(key);
      if (aliases.some((alias) => normalizedKey === normalizeImportKey(alias))) {
        return value;
      }
    }

    return undefined;
  };

  const assignString = (field: keyof ProfileFormState, aliases: string[]) => {
    const value = findValue(aliases);
    if (value == null || String(value).trim() === "") {
      return;
    }

    const text = String(value).trim();
    if (field === "goal") profile.goal = text;
    if (field === "gender") profile.gender = text;
    if (field === "activity_level") profile.activity_level = normalizeActivityLevel(text);
    if (field === "diet_preference") profile.diet_preference = text;
    if (field === "food_restrictions") profile.food_restrictions = text;
    if (field === "meal_style") profile.meal_style = text;
    matchedKeys.add(field);
    matchedFields += 1;
  };

  const assignNumber = (field: keyof ProfileFormState, aliases: string[]) => {
    const value = findValue(aliases);
    if (value == null) {
      return;
    }

    const parsed = extractNumber(value);
    if (Number.isNaN(parsed)) {
      return;
    }

    if (field === "age") profile.age = parsed;
    if (field === "height_cm") profile.height_cm = parsed;
    if (field === "weight_kg") profile.weight_kg = parsed;
    matchedKeys.add(field);
    matchedFields += 1;
  };

  const assignNaturalString = (field: keyof ProfileFormState, value: string) => {
    if (!value || matchedKeys.has(field)) {
      return;
    }

    if (field === "goal") profile.goal = value;
    if (field === "gender") profile.gender = value;
    if (field === "activity_level") profile.activity_level = normalizeActivityLevel(value);
    if (field === "diet_preference") profile.diet_preference = value;
    if (field === "food_restrictions") profile.food_restrictions = value;
    if (field === "meal_style") profile.meal_style = value;
    matchedKeys.add(field);
    matchedFields += 1;
  };

  const assignNaturalNumber = (field: keyof ProfileFormState, value: string, unit?: "jin") => {
    if (!value || matchedKeys.has(field)) {
      return;
    }

    const parsed = Number(value);
    if (!Number.isFinite(parsed)) {
      return;
    }

    const normalizedValue = unit === "jin" ? Math.round((parsed / 2) * 10) / 10 : parsed;
    if (field === "age") profile.age = normalizedValue;
    if (field === "height_cm") profile.height_cm = normalizedValue;
    if (field === "weight_kg") profile.weight_kg = normalizedValue;
    matchedKeys.add(field);
    matchedFields += 1;
  };

  assignString("goal", IMPORT_FIELD_ALIASES.goal);
  assignNumber("age", IMPORT_FIELD_ALIASES.age);
  assignString("gender", IMPORT_FIELD_ALIASES.gender);
  assignNumber("height_cm", IMPORT_FIELD_ALIASES.height_cm);
  assignNumber("weight_kg", IMPORT_FIELD_ALIASES.weight_kg);
  assignString("activity_level", IMPORT_FIELD_ALIASES.activity_level);
  assignString("diet_preference", IMPORT_FIELD_ALIASES.diet_preference);
  assignString("food_restrictions", IMPORT_FIELD_ALIASES.food_restrictions);
  assignString("meal_style", IMPORT_FIELD_ALIASES.meal_style);

  const naturalText = text;
  assignNaturalString(
    "goal",
    /增肌|增重|长肌肉/.test(naturalText)
      ? "增肌"
      : /维持|保持/.test(naturalText)
        ? "维持"
        : /减脂|减肥|减重|瘦/.test(naturalText)
          ? "减脂"
          : ""
  );
  assignNaturalNumber("age", extractFirstMatch(naturalText, [/(\d{1,3})\s*岁/, /年龄\s*[:：]?\s*(\d{1,3})/]));
  assignNaturalString("gender", /女生|女性|女\b|女，|女。|女孩/.test(naturalText) ? "女" : /男生|男性|男\b|男，|男。|男孩/.test(naturalText) ? "男" : "");
  assignNaturalNumber(
    "height_cm",
    extractFirstMatch(naturalText, [/身高\s*[:：]?\s*(\d{2,3}(?:\.\d+)?)\s*(?:cm|厘米|公分)?/i, /(\d{2,3}(?:\.\d+)?)\s*(?:cm|厘米|公分)/i])
  );
  const weightKg = extractFirstMatch(naturalText, [/体重\s*[:：]?\s*(\d{2,3}(?:\.\d+)?)\s*(?:kg|公斤|千克)?/i, /(\d{2,3}(?:\.\d+)?)\s*(?:kg|公斤|千克)/i]);
  const weightJin = extractFirstMatch(naturalText, [/体重\s*[:：]?\s*(\d{2,3}(?:\.\d+)?)\s*斤/i, /(\d{2,3}(?:\.\d+)?)\s*斤/i]);
  assignNaturalNumber("weight_kg", weightKg || weightJin, weightKg ? undefined : "jin");
  assignNaturalString("activity_level", extractNaturalActivityLevel(naturalText));
  assignNaturalString("diet_preference", extractNaturalDietPreference(naturalText));
  assignNaturalString("food_restrictions", extractNaturalRestriction(naturalText));
  assignNaturalString("meal_style", extractNaturalMealStyle(naturalText));

  return {
    profile,
    matchedFields,
    note:
      matchedFields > 0
        ? `已解析到 ${matchedFields} 个字段，点击“一键导入并填入”即可。`
        : "没有识别到可填入的字段，请检查格式是否为“字段：内容”或 JSON。"
  };
}

export function DashboardShell() {
  const pathname = usePathname();
  const router = useRouter();
  const [stage, setStage] = useState<Stage>("profile");
  const [profile, setProfile] = useState<ProfileFormState>(INITIAL_PROFILE);
  const [plan, setPlan] = useState<MealPlan | null>(null);
  const [notice, setNotice] = useState("请先完成建档，NutriChat 会为你生成今日饮食计划。");
  const [eventText, setEventText] = useState("");
  const [adjustmentText, setAdjustmentText] = useState(DEFAULT_ADJUSTMENT_TEXT);
  const [lastUserEvent, setLastUserEvent] = useState("");
  const [lastPlanEvent, setLastPlanEvent] = useState("");
  const [lastAdjustment, setLastAdjustment] = useState<AdjustmentResult | null>(null);
  const [adjustmentCount, setAdjustmentCount] = useState(0);
  const [taskStates, setTaskStates] = useState([false, false, false, false]);
  const [completedMeals, setCompletedMeals] = useState([false, false, false, false]);
  const [importText, setImportText] = useState("");
  const [importNote, setImportNote] = useState("你可以直接粘贴测试案例文本，也可以上传 .txt / .md / .json 文件。");
  const [importFileName, setImportFileName] = useState("");
  const [showImportPanel, setShowImportPanel] = useState(false);
  const [isSubmittingPlan, setIsSubmittingPlan] = useState(false);
  const [isSubmittingAdjust, setIsSubmittingAdjust] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const isTransitioning = stage === "generating" || isSubmittingPlan;

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(DASHBOARD_STORAGE_KEY);
      if (!raw) {
        setHydrated(true);
        return;
      }

      const saved = JSON.parse(raw) as {
        stage?: Stage;
        profile?: ProfileFormState;
        plan?: MealPlan | null;
        notice?: string;
        adjustmentText?: string;
        lastUserEvent?: string;
        lastPlanEvent?: string;
        lastAdjustment?: AdjustmentResult | null;
        adjustmentCount?: number;
        taskStates?: boolean[];
        completedMeals?: boolean[];
      };

      if (saved.profile) {
        setProfile(saved.profile);
      }

      if (saved.plan) {
        setPlan(saved.plan);
      }

      if (saved.notice) {
        setNotice(saved.notice);
      }

      if (saved.adjustmentText && !isTransientAdjustmentText(saved.adjustmentText)) {
        setAdjustmentText(saved.adjustmentText);
      }

      if (saved.lastUserEvent) {
        setLastUserEvent(saved.lastUserEvent);
      }

      if (saved.lastPlanEvent) {
        setLastPlanEvent(saved.lastPlanEvent);
      }

      if (saved.lastAdjustment) {
        setLastAdjustment(saved.lastAdjustment);
      }

      if (Number.isFinite(saved.adjustmentCount)) {
        setAdjustmentCount(Math.max(0, Number(saved.adjustmentCount)));
      }

      if (Array.isArray(saved.taskStates)) {
        setTaskStates(saved.taskStates.slice(0, 4).map(Boolean).concat([false, false, false, false]).slice(0, 4));
      }

      if (Array.isArray(saved.completedMeals)) {
        setCompletedMeals(saved.completedMeals.slice(0, 4).map(Boolean).concat([false, false, false, false]).slice(0, 4));
      }

      if (saved.stage === "dashboard" && saved.plan) {
        setStage("dashboard");
      } else if (saved.stage === "profile") {
        setStage(saved.stage);
      }
    } catch {
      window.localStorage.removeItem(DASHBOARD_STORAGE_KEY);
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated || stage === "generating") {
      return;
    }

    const payload = {
      stage,
      profile,
      plan,
      notice,
      adjustmentText: isTransientAdjustmentText(adjustmentText) ? DEFAULT_ADJUSTMENT_TEXT : adjustmentText,
      lastUserEvent,
      lastPlanEvent,
      lastAdjustment,
      adjustmentCount,
      taskStates,
      completedMeals
    };

    window.localStorage.setItem(DASHBOARD_STORAGE_KEY, JSON.stringify(payload));
  }, [hydrated, stage, profile, plan, notice, adjustmentText, lastUserEvent, lastPlanEvent, lastAdjustment, adjustmentCount, taskStates, completedMeals]);

  const handleReset = () => {
    setProfile(INITIAL_PROFILE);
    setPlan(null);
    setEventText("");
    setLastUserEvent("");
    setLastPlanEvent("");
    setLastAdjustment(null);
    setAdjustmentCount(0);
    setTaskStates([false, false, false, false]);
    setCompletedMeals([false, false, false, false]);
    setImportText("");
    setImportFileName("");
    setImportNote("你可以直接粘贴测试案例文本，也可以上传 .txt / .md / .json 文件。");
    setShowImportPanel(false);
    setAdjustmentText(DEFAULT_ADJUSTMENT_TEXT);
    setNotice("已清空当前档案，请重新完成建档。");
    setStage("profile");
    window.localStorage.removeItem(DASHBOARD_STORAGE_KEY);
    router.push("/profile");
  };

  const handleEditProfile = () => {
    setStage("profile");
    router.push("/profile");
  };

  const handleClearAdjustment = () => {
    setEventText("");
    setLastUserEvent("");
    setAdjustmentText(DEFAULT_ADJUSTMENT_TEXT);
    setLastAdjustment(null);
    setNotice("动态调整对话已清空，可以重新输入今天的新变化。");
  };

  const handleImportProfile = () => {
    const result = parseImportedProfile(importText);
    setProfile(result.profile);
    setImportNote(result.note);
    setNotice(result.note);
  };

  const handleImportFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];

    if (!file) {
      return;
    }

    const text = await file.text();
    setImportText(text);
    setImportFileName(file.name);
    const result = parseImportedProfile(text);
    setImportNote(`${file.name} 已读取。${result.note}`);
    setNotice(`${file.name} 已读取。${result.note}`);
  };

  const handleSubmit = async () => {
    const validationError = validateProfileBoundary(profile);

    if (validationError) {
      setNotice(validationError);
      return;
    }

    setIsSubmittingPlan(true);
    setStage("generating");
    setNotice("正在生成你的今日饮食计划...");

    try {
      const response = await fetch("/api/profile-plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(profile)
      });
      const result = (await response.json()) as ProfilePlanApiResult;

      if (!response.ok || !result.ok) {
        throw new Error("error" in result && result.error ? result.error : "建档计划调用失败。");
      }

      setPlan(result.plan);
      setLastUserEvent("");
      setLastPlanEvent("");
      setLastAdjustment(null);
      setAdjustmentCount(0);
      setTaskStates([false, false, false, false]);
      setCompletedMeals([false, false, false, false]);
      setAdjustmentText(DEFAULT_ADJUSTMENT_TEXT);
      setStage("dashboard");
      setNotice(`建档完成，已生成今日计划。工作流状态：${result.status || "completed"}。`);
      router.push("/dashboard");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "建档计划调用失败。");
      setStage("profile");
    } finally {
      setIsSubmittingPlan(false);
    }
  };

  const handleAdjust = async (preset?: string) => {
    const trimmedEvent = (preset || eventText).trim();

    if (!trimmedEvent) {
      setAdjustmentText("先告诉我今天发生了什么，例如：中午吃了炸鸡和奶茶，或者今晚要吃火锅。");
      return;
    }

    if (!plan) {
      setAdjustmentText("请先完成建档并生成今日计划，再进行动态调整。");
      return;
    }

    setIsSubmittingAdjust(true);
    setLastUserEvent(trimmedEvent);
    setEventText("");
    setAdjustmentText(ADJUSTMENT_LOADING_TEXT);

    try {
      const response = await fetch("/api/dynamic-adjust", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          user_profile_summary: plan.userProfileSummary,
          goal: profile.goal,
          target_calories: plan.targetCalories,
          breakfast_plan: plan.breakfastPlan,
          lunch_plan: plan.lunchPlan,
          dinner_plan: plan.dinnerPlan,
          snack_plan: plan.snackPlan,
          user_event: trimmedEvent,
          meal_style: profile.meal_style,
          diet_preference: profile.diet_preference,
          food_restrictions: profile.food_restrictions
        })
      });
      const result = (await response.json()) as DynamicAdjustApiResult;

      if (!response.ok || !result.ok) {
        const detailText =
          !result.ok && "detail" in result && result.detail
            ? typeof result.detail === "string"
              ? result.detail
              : JSON.stringify(result.detail)
            : "";
        const statusText = !result.ok && "status" in result && result.status ? `（HTTP ${result.status}）` : "";
        const baseError = "error" in result && result.error ? result.error : "动态调整调用失败。";
        throw new Error(detailText ? `${baseError}${statusText}：${detailText}` : `${baseError}${statusText}`);
      }

      const adjustment = result.adjustment;
      const isSafetyBoundary =
        adjustment.eventType === "高风险饮食问题" || adjustment.adjustmentScope === "安全边界";
      const pastDinnerAdjustment = isPastDinnerAdjustment(
        [
          trimmedEvent,
          adjustment.adjustmentReason,
          adjustment.updatedDinnerPlan,
          adjustment.updatedSnackPlan,
          adjustment.coachMessage
        ].join("\n")
      );
      if (!isSafetyBoundary) {
        const updatedPlan: MealPlan = {
          ...plan,
          planSummary: pastDinnerAdjustment
            ? `已根据“${trimmedEvent}”生成恢复方案。今天不再强行补偿，明天回到稳定节奏。`
            : `已根据“${trimmedEvent}”生成 Plan B。今天先按更新后的晚餐和加餐执行，明天再回到稳定节奏。`,
          breakfastPlan: getUpdatedPlanField(adjustment.updatedBreakfastPlan, plan.breakfastPlan),
          lunchPlan: getUpdatedPlanField(adjustment.updatedLunchPlan, plan.lunchPlan),
          dinnerPlan: pastDinnerAdjustment ? plan.dinnerPlan : getUpdatedPlanField(adjustment.updatedDinnerPlan, plan.dinnerPlan),
          snackPlan: pastDinnerAdjustment
            ? "今晚不强制加餐；如果已经吃饱，可以直接结束进食，明天按恢复方案执行。"
            : getUpdatedPlanField(adjustment.updatedSnackPlan, plan.snackPlan)
        };

        setPlan(updatedPlan);
        setLastPlanEvent(trimmedEvent);
        setAdjustmentCount((current) => current + 1);
      }
      setLastAdjustment({
        ...adjustment,
        source: result.source,
        status: result.status
      });
      setAdjustmentText(
        [
          adjustment.adjustmentReason,
          adjustment.updatedBreakfastPlan && `早餐：${formatAdjustmentField(adjustment.updatedBreakfastPlan)}`,
          adjustment.updatedLunchPlan && `午餐：${formatAdjustmentField(adjustment.updatedLunchPlan)}`,
          adjustment.updatedDinnerPlan && `晚餐：${formatAdjustmentField(adjustment.updatedDinnerPlan)}`,
          adjustment.updatedSnackPlan && `加餐：${formatAdjustmentField(adjustment.updatedSnackPlan)}`,
          adjustment.coachMessage
        ]
          .filter(Boolean)
          .join("\n\n")
      );
      setNotice(
        isSafetyBoundary
          ? `已返回安全提醒，原今日计划未改动。工作流状态：${result.status || "completed"}。`
          : `动态调整已完成，Plan B 已同步到今日计划。工作流状态：${result.status || "completed"}。`
      );
    } catch (error) {
      setAdjustmentText(getFriendlyDynamicError(error));
    } finally {
      setIsSubmittingAdjust(false);
    }
  };

  if (!hydrated) {
    return null;
  }

  const isWorkspacePage = ["/dashboard", "/adjustment", "/progress", "/nutrition", "/profile"].includes(pathname);

  return (
    <main className="dashboard-page">
      <section className={stage === "dashboard" ? "dashboard-shell" : "dashboard-shell onboarding-shell"}>
        {stage === "dashboard" && plan ? <ProductSidebar pathname={pathname} /> : null}
        {stage === "profile" ? (
          isWorkspacePage && (pathname === "/dashboard" || pathname === "/profile") ? (
            <ProfileStage
              profile={profile}
              setProfile={setProfile}
              onSubmit={handleSubmit}
              onReset={handleReset}
              importText={importText}
              importNote={importNote}
              importFileName={importFileName}
              showImportPanel={showImportPanel}
              setShowImportPanel={setShowImportPanel}
              onImportTextChange={setImportText}
              onImportFileChange={handleImportFileChange}
              onImportProfile={handleImportProfile}
              isSubmitting={isSubmittingPlan}
              notice={notice}
              isTransitioning={isTransitioning}
            />
          ) : (
            <EmptyProductState title="先完成建档，才能使用这项功能" detail="生成今日计划后，NutriChat 才能根据你的真实目标、偏好和餐次提供对应信息。" />
          )
        ) : null}

        {stage === "generating" ? <GeneratingStageView profile={profile} notice={notice} /> : null}

        {stage === "dashboard" && plan ? (
          <>
            {pathname === "/dashboard" ? <DashboardHomeView profile={profile} plan={plan} lastPlanEvent={lastPlanEvent} adjustmentCount={adjustmentCount} isSubmittingAdjust={isSubmittingAdjust} handleAdjust={handleAdjust} /> : null}
            {pathname === "/adjustment" ? <AdjustmentView profile={profile} plan={plan} eventText={eventText} adjustmentText={adjustmentText} lastUserEvent={lastUserEvent} lastAdjustment={lastAdjustment} isSubmittingAdjust={isSubmittingAdjust} setEventText={setEventText} handleAdjust={handleAdjust} handleClearAdjustment={handleClearAdjustment} /> : null}
            {pathname === "/progress" ? <ProgressView plan={plan} taskStates={taskStates} completedMeals={completedMeals} adjustmentCount={adjustmentCount} setTaskStates={setTaskStates} setCompletedMeals={setCompletedMeals} /> : null}
            {pathname === "/nutrition" ? <NutritionView profile={profile} plan={plan} /> : null}
            {pathname === "/profile" ? <ProfileView profile={profile} plan={plan} onEdit={handleEditProfile} /> : null}
          </>
        ) : null}
      </section>
    </main>
  );
}

function Sidebar() {
  return (
    <aside className="sidebar">
      <div className="sidebar-brand">
        <div className="brand-circle">N</div>
        <span>NutriChat</span>
      </div>

      <nav className="sidebar-nav" aria-label="主导航">
        {[
          { icon: "今日", label: "今日计划", href: "#plan" },
          { icon: "调整", label: "AI 动态调整", href: "#adjustment" },
          { icon: "任务", label: "今日任务", href: "#tasks" },
          { icon: "菜库", label: "轻量菜品库", href: "#habits" },
          { icon: "设置", label: "设置", href: "#settings" }
        ].map((item, index) => (
          <a key={item.label} href={item.href} className={`nav-item ${index === 0 ? "active" : ""}`} aria-label={item.label} title={item.label}>
            <span>{item.icon}</span>
          </a>
        ))}
      </nav>

      <div className="sidebar-footer" id="settings">
        <div className="tiny-badge">AI</div>
        <p>API Key 仅保存在服务端环境变量中。</p>
      </div>
    </aside>
  );
}

function ProfileStage({
  profile,
  setProfile,
  onSubmit,
  onReset,
  importText,
  importNote,
  importFileName,
  showImportPanel,
  setShowImportPanel,
  onImportTextChange,
  onImportFileChange,
  onImportProfile,
  isSubmitting,
  notice,
  isTransitioning
}: {
  profile: ProfileFormState;
  setProfile: React.Dispatch<React.SetStateAction<ProfileFormState>>;
  onSubmit: () => void;
  onReset: () => void;
  importText: string;
  importNote: string;
  importFileName: string;
  showImportPanel: boolean;
  setShowImportPanel: React.Dispatch<React.SetStateAction<boolean>>;
  onImportTextChange: (value: string) => void;
  onImportFileChange: (event: ChangeEvent<HTMLInputElement>) => void;
  onImportProfile: () => void;
  isSubmitting: boolean;
  notice: string;
  isTransitioning: boolean;
}) {
  return (
    <>
      <main className={`main-column ${isTransitioning ? "main-column-transitioning" : ""}`}>
        <section className="hero-banner" id="overview">
          <div className="hero-copy">
            <p className="eyebrow">Step 01 · 建档</p>
            <h1>先聊聊你的目标与习惯。</h1>
            <p>填写基础信息后，NutriChat 会结合你的目标、忌口、食堂或外卖习惯生成今日饮食计划。</p>
            <div className="hero-actions">
              <Link href="/" className="ghost-button">
                返回首页
              </Link>
              <a href="#profile" className="primary-button">
                填写建档
              </a>
            </div>
          </div>
          <HeroArt />
        </section>

        <section className={`workflow-card profile-card setup-card ${isTransitioning ? "is-transitioning" : ""}`} id="profile">
          <div className="card-head">
            <div>
              <p className="card-kicker">用户建档</p>
              <h3>生成今日计划前，需要先完成这些信息</h3>
            </div>
            <span className="status-pill">第一步</span>
          </div>
          <div className="import-summary">
            <div>
              <strong>快速导入资料</strong>
              <p>你可以一句话描述自己，我帮你自动填表。</p>
              {importFileName ? <p>当前文件：{importFileName}</p> : null}
            </div>
            <button type="button" className="secondary-mini" onClick={() => setShowImportPanel((value) => !value)}>
              {showImportPanel ? "收起导入" : "展开导入"}
            </button>
          </div>
          {showImportPanel ? (
            <div className="import-panel">
              <textarea
                value={importText}
                onChange={(event) => onImportTextChange(event.target.value)}
                placeholder={`可直接粘贴格式，例如：\n我是一个26岁的女生，想减脂，平时上班吃外卖，不吃香菜，周末会自己做一点简单晚饭。`}
                rows={6}
              />
              <div className="import-actions">
                <label className="file-picker">
                  <input type="file" accept=".txt,.md,.json,.csv" onChange={onImportFileChange} />
                  上传文档
                </label>
                <button type="button" className="secondary-mini" onClick={onImportProfile} disabled={isSubmitting}>
                  一键导入并填入
                </button>
              </div>
            </div>
          ) : null}
          <ProfileForm value={profile} onChange={setProfile} onSubmit={onSubmit} onReset={onReset} isSubmitting={isSubmitting} />
          <p className="status-text">{notice}</p>
        </section>
      </main>

      <aside className="analytics-panel">
        <article className="analytics-card sticky-analytics-card">
          <p className="card-kicker">生成后你会看到</p>
          <h3>今日饮食主页面</h3>
          <div className="habit-list preview-list">
            {[
              ["今日推荐饮食", "早餐、午餐、晚餐、加餐分块展示"],
              ["AI 动态调整", "聚餐、超标、运动变化都能继续调整"],
              ["今日任务", "喝水、蛋白质、按计划吃饭等完成情况"],
              ["营养目标", "查看目标热量与三大营养素"]
            ].map(([name, value]) => (
              <div key={name} className="habit-item">
                <span className="habit-mark">{name.slice(0, 1)}</span>
                <div>
                  <strong>{name}</strong>
                  <p>{value}</p>
                </div>
              </div>
            ))}
          </div>
          <div className="forecast-box">
            <strong>实时预估</strong>
            <p>填完基础数据后，可以先看到大致热量区间和目标值。</p>
          </div>
        </article>
      </aside>
    </>
  );
}

function GeneratingStage({ profile, notice }: { profile: ProfileFormState; notice: string }) {
  return (
    <>
      <main className="main-column generating-main-column">
        <section className="generating-panel">
          <div className="spinner-ring" aria-hidden="true" />
          <p className="eyebrow">Step 02 · AI 生成中</p>
          <h1>正在为你生成今日饮食计划</h1>
          <p>{notice}</p>
          <div className="generation-steps">
            {generationSteps.map((step, index) => (
              <div key={step} className="generation-step">
                <span>{index + 1}</span>
                <strong>{step}</strong>
              </div>
            ))}
          </div>
        </section>
      </main>

      <aside className="analytics-panel">
        <article className="analytics-card">
          <p className="card-kicker">你的建档摘要</p>
          <h3>{profile.goal} · {profile.activity_level}</h3>
          <p className="analytics-copy">{profile.meal_style || "尚未填写就餐方式"}</p>
          <p className="analytics-copy">{profile.diet_preference || "尚未填写饮食偏好"}</p>
        </article>
      </aside>
    </>
  );
}

function HeroArt() {
  return (
    <div className="hero-art" aria-hidden="true">
      <div className="hero-overlay" />
      <div className="salad leaf-a" />
      <div className="salad leaf-b" />
      <div className="salad leaf-c" />
      <div className="salad tomato-a" />
      <div className="salad tomato-b" />
      <div className="salad bowl" />
      <div className="hero-script">Tasty</div>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return (
    <div className="metric-block">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function MealBlock({ title, content }: { title: string; content: string }) {
  return (
    <div className="plan-snippet">
      <strong>{title}</strong>
      <p>{content}</p>
    </div>
  );
}
