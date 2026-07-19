"use client";

import { useEffect, useMemo, useState } from "react";
import type { MealPlan, ProfileFormState } from "@/lib/profile-types";

type MealKey = "breakfast" | "lunch" | "dinner" | "snack";
type MealVariant = "past" | "current" | "upcoming";
type TrendRecord = {
  date: string;
  completion: number;
  targetCalories: number;
  adjustmentCount: number;
  updatedAt: string;
};

const quickPrompts = ["我中午吃多了", "今晚要聚餐", "今天练腿了", "我早餐没吃"];
const TREND_STORAGE_KEY = "nutrichat-trend-records-v1";

function getCurrentMeal(hour: number): MealKey {
  if (hour < 10) return "breakfast";
  if (hour < 14) return "lunch";
  if (hour < 20) return "dinner";
  return "snack";
}

function getMealIndex(meal: MealKey) {
  return ["breakfast", "lunch", "dinner", "snack"].indexOf(meal);
}

function splitMealTags(content: string) {
  return content
    .replace(/\s+/g, " ")
    .split(/[+、，；;。/|]/g)
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 4);
}

function formatDateKey(date: Date) {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function buildWeekRecords(records: TrendRecord[], current: TrendRecord) {
  const today = new Date();
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(today);
    date.setDate(today.getDate() - (6 - index));
    const dateKey = formatDateKey(date);
    const record = records.find((item) => item.date === dateKey) || (dateKey === current.date ? current : undefined);

    return {
      date: dateKey,
      label: ["日", "一", "二", "三", "四", "五", "六"][date.getDay()],
      record
    };
  });
}

function isPastDinnerAdjustment(text: string) {
  return /晚餐.*(已|已经).*(结束|过了)|晚饭.*(已|已经).*(结束|过了)|今晚.*(晚餐|晚饭).*(已|已经).*(结束|过了)|饮食调整窗口.*(关闭|结束)|今天.*不.*(补偿|加餐)|明天.*(恢复|回到|照常)/.test(text);
}

function parseAdjustmentText(text: string) {
  const lines = text
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (!lines.length) {
    return null;
  }

  const mealBuckets = {
    breakfast: [] as string[],
    lunch: [] as string[],
    dinner: [] as string[],
    snack: [] as string[]
  };
  const extraNotes: string[] = [];
  const pastDinner = isPastDinnerAdjustment(text);

  for (const line of lines.slice(1)) {
    const match = line.match(/^(早餐|午餐|晚餐|加餐)[:：]\s*(.+)$/);

    if (match) {
      const [, meal, content] = match;
      if (meal === "早餐") mealBuckets.breakfast.push(content);
      if (meal === "午餐") mealBuckets.lunch.push(content);
      if (meal === "晚餐") mealBuckets.dinner.push(content);
      if (meal === "加餐") mealBuckets.snack.push(content);
      continue;
    }

    extraNotes.push(line);
  }

  const sections = pastDinner
    ? [
        {
          title: "明天怎么恢复",
          items: [
            ...mealBuckets.breakfast.map((item) => `早餐：${item}`),
            ...mealBuckets.lunch.map((item) => `午餐：${item}`),
            ...mealBuckets.dinner.map((item) => `晚餐：${item}`)
          ]
        },
        {
          title: "今天后续怎么做",
          items: mealBuckets.snack.map((item) => `加餐：${item}`)
        }
      ].filter((section) => section.items.length > 0)
    : [
        {
          title: "今晚怎么吃",
          items: [
            ...mealBuckets.dinner.map((item) => `晚餐：${item}`),
            ...mealBuckets.snack.map((item) => `加餐：${item}`)
          ]
        },
        {
          title: "明天怎么补",
          items: [
            ...mealBuckets.breakfast.map((item) => `早餐：${item}`),
            ...mealBuckets.lunch.map((item) => `午餐：${item}`)
          ]
        }
      ].filter((section) => section.items.length > 0);

  if (!sections.length) {
    return null;
  }

  return {
    headline: lines[0],
    summary: lines[0],
    responseTitle: pastDinner ? "明天恢复方案" : "今晚对策",
    sections,
    coachMessage: extraNotes.length ? extraNotes[extraNotes.length - 1] : ""
  };
}

function buildMacroTargets(profile: ProfileFormState, plan: MealPlan) {
  const calories = Number.isFinite(plan.targetCalories) ? plan.targetCalories : 0;
  const weight = Number.isFinite(profile.weight_kg) ? profile.weight_kg : 55;
  const proteinPerKg = profile.goal.includes("增肌") ? 1.8 : profile.goal.includes("减脂") ? 1.6 : 1.4;
  const protein = Math.round(weight * proteinPerKg);
  const fat = Math.max(30, Math.round((calories * 0.25) / 9));
  const carbs = Math.max(80, Math.round((calories - protein * 4 - fat * 9) / 4));

  return [
    { label: "蛋白质", value: `${protein}g`, note: "按体重和目标估算" },
    { label: "碳水", value: `${carbs}g`, note: "围绕目标热量平衡" },
    { label: "脂肪", value: `${fat}g`, note: "控制总量不过低" }
  ];
}

function shouldShowSnackTask(snackPlan: string) {
  return Boolean(snackPlan.trim()) && !/取消|不强制|可省略|不需要|不用|跳过/.test(snackPlan);
}

function buildDishLibrary(plan: MealPlan) {
  return [
    { meal: "早餐", items: splitMealTags(plan.breakfastPlan) },
    { meal: "午餐", items: splitMealTags(plan.lunchPlan) },
    { meal: "晚餐", items: splitMealTags(plan.dinnerPlan) },
    { meal: "加餐", items: splitMealTags(plan.snackPlan) }
  ].filter((group) => group.items.length > 0);
}

function Metric({
  label,
  value,
  note
}: {
  label: string;
  value: number | string;
  note?: string;
}) {
  return (
    <div className="metric-block">
      <span>{label}</span>
      <strong>{value}</strong>
      {note ? <em>{note}</em> : null}
    </div>
  );
}

function MealBlock({ title, content, variant }: { title: string; content: string; variant: MealVariant }) {
  const parts = useMemo(() => splitMealTags(content), [content]);
  const status = variant === "current" ? "当前重点" : variant === "past" ? "时间已过" : "稍后参考";

  return (
    <section className={`meal-block meal-block-${variant}`}>
      <div className="meal-block-head">
        <strong>{title}</strong>
        <span className="meal-status">{status}</span>
      </div>
      <div className="meal-tag-row">
        {parts.slice(0, variant === "current" ? 4 : 2).map((part) => (
          <span key={`${title}-${part}`} className="meal-tag">
            {part}
          </span>
        ))}
      </div>
      {variant === "current" ? <p className="meal-note">当前时段优先看这一餐；如果已经吃过，可以直接在右侧告诉 NutriChat。</p> : null}
    </section>
  );
}

export function DashboardStageEnhanced({
  profile,
  plan,
  eventText,
  adjustmentText,
  lastUserEvent,
  isSubmittingAdjust,
  setEventText,
  handleAdjust,
  handleClearAdjustment,
  handleReset
}: {
  profile: ProfileFormState;
  plan: MealPlan;
  completion: number;
  notice: string;
  eventText: string;
  adjustmentText: string;
  lastUserEvent: string;
  isSubmittingAdjust: boolean;
  setEventText: (value: string) => void;
  handleAdjust: (preset?: string) => void;
  handleClearAdjustment: () => void;
  handleReset: () => void;
}) {
  const [taskStates, setTaskStates] = useState([false, false, false, false]);
  const [trendRecords, setTrendRecords] = useState<TrendRecord[]>([]);
  const [showDishLibrary, setShowDishLibrary] = useState(false);
  const adjustmentCard = useMemo(() => parseAdjustmentText(adjustmentText), [adjustmentText]);
  const hasSyncedPlanB = Boolean(lastUserEvent && adjustmentCard && !isSubmittingAdjust);
  const canClearAdjustment = Boolean(lastUserEvent || eventText.trim() || adjustmentText.trim());
  const macroTargets = useMemo(() => buildMacroTargets(profile, plan), [profile, plan]);
  const hasSnackTask = shouldShowSnackTask(plan.snackPlan);

  const coreTasks = [
    { name: "饮水", value: "今天完成 6 杯水左右", icon: "水" },
    { name: "蛋白质", value: "三餐优先保证蛋白质来源", icon: "蛋" },
    { name: "按计划吃", value: "先执行今日计划，有变化再动态调整", icon: "餐" }
  ];
  const optionalTask = { name: "加餐", value: "饥饿、运动后或两餐间隔长时再执行", icon: "选" };
  const completedCoreCount = taskStates.slice(0, coreTasks.length).filter(Boolean).length;
  const displayCompletion = Math.round((completedCoreCount / coreTasks.length) * 100);
  const currentTrendRecord = useMemo(
    () => ({
      date: formatDateKey(new Date()),
      completion: displayCompletion,
      targetCalories: plan.targetCalories,
      adjustmentCount: hasSyncedPlanB ? 1 : 0,
      updatedAt: new Date().toISOString()
    }),
    [displayCompletion, plan.targetCalories, hasSyncedPlanB]
  );
  const weekRecords = useMemo(() => buildWeekRecords(trendRecords, currentTrendRecord), [trendRecords, currentTrendRecord]);
  const dishLibrary = useMemo(() => buildDishLibrary(plan), [plan]);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(TREND_STORAGE_KEY);
      if (raw) {
        setTrendRecords(JSON.parse(raw) as TrendRecord[]);
      }
    } catch {
      window.localStorage.removeItem(TREND_STORAGE_KEY);
    }
  }, []);

  useEffect(() => {
    setTrendRecords((records) => {
      const existing = records.find((item) => item.date === currentTrendRecord.date);
      const nextRecord = {
        ...currentTrendRecord,
        adjustmentCount: Math.max(existing?.adjustmentCount || 0, currentTrendRecord.adjustmentCount)
      };
      const next = [...records.filter((item) => item.date !== currentTrendRecord.date), nextRecord]
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(-14);

      window.localStorage.setItem(TREND_STORAGE_KEY, JSON.stringify(next));
      return next;
    });
  }, [currentTrendRecord]);

  const heroCopy = useMemo(() => {
    const hour = new Date().getHours();
    const currentMeal = getCurrentMeal(hour);
    const mealLabel = currentMeal === "breakfast" ? "早餐" : currentMeal === "lunch" ? "午餐" : currentMeal === "dinner" ? "晚餐" : "加餐";

    return {
      eyebrow: "Step 03 · 今日主页面",
      title: `先看${mealLabel}`,
      copy: `${mealLabel}会放在当前重点位置；过去时段只表示时间已过，不代表你一定已经吃完。`,
      focusMeal: currentMeal
    };
  }, []);

  const currentMealIndex = getMealIndex(heroCopy.focusMeal);
  const planMeals: Array<[MealKey, string, string]> = [
    ["breakfast", "早餐", plan.breakfastPlan],
    ["lunch", "午餐", plan.lunchPlan],
    ["dinner", "晚餐", plan.dinnerPlan],
    ["snack", "加餐", plan.snackPlan]
  ];
  const favoriteHint =
    profile.food_restrictions && profile.food_restrictions !== "无"
      ? `已过滤：${profile.food_restrictions}`
      : "当前没有明确忌口";

  const toggleTask = (index: number) => {
    setTaskStates((current) => current.map((done, taskIndex) => (taskIndex === index ? !done : done)));
  };

  const allTasks = hasSnackTask ? [...coreTasks, optionalTask] : coreTasks;

  return (
    <>
      <main className="main-column">
        <section className="today-header today-header-featured" id="overview">
          <div>
            <p className="eyebrow">{heroCopy.eyebrow}</p>
            <h1>{heroCopy.title}</h1>
            <p>{heroCopy.copy}</p>
          </div>
          <div className="hero-actions">
            <button type="button" className="secondary-mini" onClick={handleReset}>
              重新建档
            </button>
            <a href="#adjustment" className="primary-mini">
              进入调整
            </a>
          </div>
        </section>

        <section className="workflow-grid dashboard-focus-grid">
          <article className="workflow-card plan-card plan-card-highlight" id="plan">
            <div className="card-head">
              <div>
                <p className="card-kicker">今日推荐饮食</p>
                <h3>一眼看懂今天怎么吃</h3>
              </div>
              {hasSyncedPlanB ? <span className="status-pill plan-sync-pill">Plan B 已同步</span> : <span className="status-pill">今日计划</span>}
            </div>

            <div className="plan-metrics">
              <Metric label="BMR" note="基础代谢" value={plan.bmr} />
              <Metric label="TDEE" note="每日消耗" value={plan.tdee} />
              <Metric label="目标 kcal" note="今日目标热量" value={plan.targetCalories} />
            </div>

            <div className="plan-hint-row">
              {hasSyncedPlanB ? <span className="plan-b-sync-note">{`已根据“${lastUserEvent}”更新今日计划`}</span> : null}
              <span>{profile.meal_style || "就餐方式未填写"}</span>
              <span>{favoriteHint}</span>
            </div>

            {planMeals.map(([key, title, content], index) => (
              <MealBlock
                key={key}
                title={title}
                content={content}
                variant={index < currentMealIndex ? "past" : index === currentMealIndex ? "current" : "upcoming"}
              />
            ))}
          </article>

          <article className="workflow-card adjustment-card adjustment-card-bubble" id="adjustment">
            <div className="card-head">
              <div>
                <p className="card-kicker">AI 动态调整</p>
                <h3>今天有变化就直接说</h3>
              </div>
              <span className="status-pill">核心功能</span>
            </div>

            <div className="quick-chip-row">
              {quickPrompts.map((prompt) => (
                <button key={prompt} type="button" className="quick-chip" onClick={() => handleAdjust(prompt)}>
                  {prompt}
                </button>
              ))}
            </div>

            <div className="ai-chat-box">
              <div className="chat-meta">
                <span>NutriChat 聊天助手</span>
                <div className="chat-meta-actions">
                  <span>正在在线</span>
                  <button
                    type="button"
                    className="clear-chat-button"
                    onClick={handleClearAdjustment}
                    disabled={isSubmittingAdjust || !canClearAdjustment}
                  >
                    清空对话
                  </button>
                </div>
              </div>
              <div className="chat-thread">
                <div className="chat-tail" aria-hidden="true" />
                {lastUserEvent ? (
                  <div className="chat-row chat-row-user">
                    <div className="chat-role chat-role-user">你</div>
                    <div className="chat-bubble user-bubble">
                      <p>{lastUserEvent}</p>
                    </div>
                  </div>
                ) : null}

                <div className="chat-row chat-row-ai">
                  <div className="chat-role chat-role-ai">AI</div>
                  <div className="chat-bubble assistant-bubble">
                    <span>NutriChat</span>
                    <p>{adjustmentCard?.summary || adjustmentText}</p>
                  </div>
                </div>
              </div>

              {isSubmittingAdjust ? (
                <div className="plan-b-preview plan-b-preview-loading">
                  <strong>AI 正在为你准备调整方案</strong>
                  <div className="loading-bars" aria-hidden="true">
                    <span />
                    <span />
                    <span />
                  </div>
                  <p>先判断今天是否还需要调整，再给出后续执行方案。</p>
                </div>
              ) : adjustmentCard ? (
                <section className="adjustment-response-card">
                  <div className="response-card-head">
                    <div>
                      <p className="card-kicker">动态调整结果</p>
                      <h4>{adjustmentCard.responseTitle}</h4>
                    </div>
                    <span className="status-pill">已生成</span>
                  </div>
                  <div className="response-stack">
                    {adjustmentCard.sections.map((section) => (
                      <article key={section.title} className="response-mini-card">
                        <strong>{section.title}</strong>
                        <div className="response-mini-list">
                          {section.items.map((item) => (
                            <span key={item}>{item}</span>
                          ))}
                        </div>
                      </article>
                    ))}
                  </div>
                  {adjustmentCard.coachMessage ? <p className="response-note">{adjustmentCard.coachMessage}</p> : null}
                </section>
              ) : null}

              <div className="chat-composer">
                <textarea
                  value={eventText}
                  onChange={(event) => setEventText(event.target.value)}
                  placeholder="例如：中午吃多了、今晚要聚餐、今天练腿了。"
                  rows={4}
                />
                <button type="button" className="primary-mini" onClick={() => handleAdjust()} disabled={isSubmittingAdjust}>
                  {isSubmittingAdjust ? "分析中..." : "发起调整"}
                </button>
              </div>
            </div>
          </article>
        </section>

        <section className="workflow-grid lower">
          <article className="workflow-card task-card" id="tasks">
            <div className="card-head">
              <div>
                <p className="card-kicker">完成情况</p>
                <h3>今日核心任务</h3>
              </div>
              <span className="status-pill">{displayCompletion}%</span>
            </div>
            <p className="task-note">完成度只计算核心任务：{completedCoreCount}/{coreTasks.length}。选做任务不影响 100%。</p>
            <div className="habit-list">
              {allTasks.map((item, index) => {
                const done = taskStates[index];
                const optional = index >= coreTasks.length;
                return (
                  <button
                    key={item.name}
                    type="button"
                    className={`habit-item habit-button ${done ? "is-complete" : ""} ${optional ? "optional-task" : ""}`}
                    onClick={() => toggleTask(index)}
                  >
                    <span className="habit-mark">{done ? "✓" : item.icon}</span>
                    <div>
                      <strong>{item.name}{optional ? " · 选做" : ""}</strong>
                      <p>{item.value}</p>
                    </div>
                  </button>
                );
              })}
            </div>
            <div className="task-progress">
              <span style={{ width: `${displayCompletion}%` }} />
            </div>
          </article>

          <article className="workflow-card nutrition-card" id="nutrition">
            <div className="card-head">
              <div>
                <p className="card-kicker">营养目标</p>
                <h3>按今日热量估算</h3>
              </div>
              <span className="status-pill">非医疗建议</span>
            </div>
            <div className="macro-grid">
              {macroTargets.map((item) => (
                <Metric key={item.label} label={item.label} value={item.value} note={item.note} />
              ))}
            </div>
            <p className="task-note">{plan.macroGuidance}</p>
          </article>

          <article className="workflow-card habit-card" id="habits">
            <div className="card-head">
              <div>
                <p className="card-kicker">当前计划菜库</p>
                <h3>来自今日生成结果</h3>
              </div>
              <button type="button" className="add-button" onClick={() => setShowDishLibrary((value) => !value)}>
                {showDishLibrary ? "收起菜库" : "打开菜库"}
              </button>
            </div>
            <div className="habit-filter-note">{favoriteHint}</div>
            {showDishLibrary ? (
              <div className="dish-library-panel">
                {dishLibrary.map((group) => (
                  <section key={group.meal} className="dish-group">
                    <strong>{group.meal}</strong>
                    <div className="dish-tags">
                      {group.items.map((item) => (
                        <span key={`${group.meal}-${item}`}>{item}</span>
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            ) : (
              <p className="task-note">菜库会从当前生成的四餐中沉淀，不使用预置假菜品。</p>
            )}
          </article>
        </section>
      </main>

      <aside className="analytics-panel" id="analytics">
        <article className="analytics-card profile-analytics">
          <div className="profile-top">
            <div className="avatar-ring bear-avatar-ring">
              <img src="/bear-original.png" alt="NutriChat 头像" className="bear-avatar-image" />
            </div>
            <span className="status-pill">已建档</span>
          </div>
          <h3>{profile.goal} · {profile.activity_level}</h3>
          <p className="analytics-copy">{plan.userProfileSummary || "已根据你的目标、饮食偏好和忌口生成今日计划。"}</p>
          <div className="profile-fact-grid">
            <span>{profile.meal_style || "就餐方式未填写"}</span>
            <span>{profile.diet_preference || "饮食偏好未填写"}</span>
            <span>{profile.food_restrictions || "忌口未填写"}</span>
          </div>
        </article>

        <article className="analytics-card chart-card">
          <div className="card-head">
            <div>
              <p className="card-kicker">近 7 日趋势</p>
              <h3>执行与调整记录</h3>
            </div>
            <span className="status-pill">本地记录</span>
          </div>

          <div className="bar-chart trend-chart" aria-label="近 7 日真实执行记录">
            {weekRecords.map((item) => {
              const hasRecord = Boolean(item.record);
              const height = hasRecord ? Math.max(8, item.record?.completion || 0) : 4;

              return (
                <div key={item.date} className={`bar-column ${hasRecord ? "" : "bar-column-empty"}`}>
                  <div className="bar-track">
                    <span className="bar-fill" style={{ height: `${height}%` }} />
                  </div>
                  <span>{item.label}</span>
                </div>
              );
            })}
          </div>
          <p className="task-note">只记录本机实际生成计划、勾选任务和动态调整；没有历史时显示为空记录。</p>
        </article>

        <article className="analytics-card recipe-card">
          <div className="card-head">
            <div>
              <p className="card-kicker">今日摘要</p>
              <h3>为什么这样安排</h3>
            </div>
          </div>
          <div className="recipe-preview recipe-preview-full">
            <div className="recipe-icon bear-avatar-badge">
              <img src="/bear-original.png" alt="NutriChat 头像" className="bear-avatar-image" />
            </div>
            <div>
              <strong>计划思路</strong>
              <p>{plan.planSummary}</p>
            </div>
          </div>
        </article>
      </aside>
    </>
  );
}
