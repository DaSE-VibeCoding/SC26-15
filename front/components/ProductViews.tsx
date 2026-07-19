"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { FormEvent, ReactNode } from "react";
import type { MealPlan, ProfileFormState } from "@/lib/profile-types";
import type { AdjustmentResult } from "@/lib/dashboard-types";

type MealKey = "breakfast" | "lunch" | "dinner" | "snack";
type MealVariant = "past" | "current" | "upcoming";

const navItems = [
  { icon: "今日", label: "今日计划", href: "/dashboard" },
  { icon: "调整", label: "AI 动态调整", href: "/adjustment" },
  { icon: "任务", label: "完成情况", href: "/progress" },
  { icon: "目标", label: "营养目标", href: "/nutrition" },
  { icon: "档案", label: "个人档案", href: "/profile" }
] as const;

const quickPrompts = ["我中午吃多了", "今晚要聚餐", "今天练腿了", "我早餐没吃"];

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

function formatMealTitle(meal: MealKey) {
  return meal === "breakfast" ? "早餐" : meal === "lunch" ? "午餐" : meal === "dinner" ? "晚餐" : "加餐";
}

function getPlanMeals(plan: MealPlan): Array<[MealKey, string, string]> {
  return [
    ["breakfast", "早餐", plan.breakfastPlan],
    ["lunch", "午餐", plan.lunchPlan],
    ["dinner", "晚餐", plan.dinnerPlan],
    ["snack", "加餐", plan.snackPlan]
  ];
}

export function ProductSidebar({ pathname }: { pathname: string }) {
  return (
    <aside className="sidebar">
      <Link href="/dashboard" className="sidebar-brand" aria-label="回到今日计划">
        <div className="brand-circle">N</div>
        <span>NutriChat</span>
      </Link>

      <nav className="sidebar-nav" aria-label="主导航">
        {navItems.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className={`nav-item ${pathname === item.href ? "active" : ""}`}
            aria-label={item.label}
            title={item.label}
          >
            <span>{item.icon}</span>
          </Link>
        ))}
      </nav>

      <div className="sidebar-footer">
        <div className="tiny-badge">AI</div>
        <p>API Key 仅保存在服务端环境变量中。</p>
      </div>
    </aside>
  );
}

export function EmptyProductState({ title, detail, href = "/profile", action = "先完成建档" }: { title: string; detail: string; href?: string; action?: string }) {
  return (
    <main className="main-column">
      <section className="today-header product-empty-state">
        <p className="eyebrow">NutriChat</p>
        <h1>{title}</h1>
        <p>{detail}</p>
        <div className="hero-actions">
          <Link href={href} className="primary-mini">
            {action}
          </Link>
          <Link href="/" className="secondary-mini">
            返回首页
          </Link>
        </div>
      </section>
    </main>
  );
}

function Metric({ label, value, note }: { label: string; value: number | string; note?: string }) {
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
      {variant === "current" ? <p className="meal-note">当前时段优先看这一餐；如果已经吃过，可以到动态调整页告诉 NutriChat。</p> : null}
    </section>
  );
}

function ProductHeader({ eyebrow, title, detail, children }: { eyebrow: string; title: string; detail: string; children?: ReactNode }) {
  return (
    <section className="today-header product-page-header">
      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        <p>{detail}</p>
      </div>
      {children ? <div className="hero-actions">{children}</div> : null}
    </section>
  );
}

export function DashboardHomeView({ profile, plan, lastPlanEvent, adjustmentCount, isSubmittingAdjust, handleAdjust }: { profile: ProfileFormState; plan: MealPlan; lastPlanEvent: string; adjustmentCount: number; isSubmittingAdjust: boolean; handleAdjust: (preset?: string) => Promise<void> }) {
  const router = useRouter();
  const [quickAdjustText, setQuickAdjustText] = useState("");
  const [quickAdjustError, setQuickAdjustError] = useState("");
  const currentMeal = getCurrentMeal(new Date().getHours());
  const currentMealIndex = getMealIndex(currentMeal);
  const mealLabel = formatMealTitle(currentMeal);
  const favoriteHint = profile.food_restrictions && profile.food_restrictions !== "无" ? `已过滤：${profile.food_restrictions}` : "当前没有明确忌口";
  const reminder = lastPlanEvent ? `已根据“${lastPlanEvent}”同步 Plan B，下一步按更新后的方案执行。` : "先完成当前时段这一餐，遇到聚餐、漏餐或食材变化再进行动态调整。";

  const submitQuickAdjustment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = quickAdjustText.trim();

    if (!trimmed) {
      setQuickAdjustError("先输入今天发生的变化，再开始调整。");
      return;
    }

    setQuickAdjustError("");
    await handleAdjust(trimmed);
    router.push("/adjustment");
  };

  return (
    <main className="main-column">
      <ProductHeader eyebrow="Step 03 · 今日主页" title={`先看${mealLabel}`} detail={`${mealLabel}会放在当前重点位置；今天的变化可以随时同步到计划。`}>
        <Link href="/adjustment" className="primary-mini">
          进入动态调整
        </Link>
        <form className="dashboard-quick-adjust" onSubmit={submitQuickAdjustment}>
          <div className="dashboard-quick-adjust-label">
            <span className="dashboard-quick-adjust-badge">AI</span>
            <div>
              <strong>今天有变化？</strong>
              <small>请在这里输入今日调整</small>
            </div>
          </div>
          <div className="dashboard-quick-adjust-input-wrap">
            <input
              value={quickAdjustText}
              onChange={(event) => {
                setQuickAdjustText(event.target.value);
                if (quickAdjustError) setQuickAdjustError("");
              }}
              placeholder="例如：今晚要聚餐、午餐吃多了"
              aria-label="输入今日饮食变化"
              disabled={isSubmittingAdjust}
            />
            <button type="submit" className="quick-adjust-submit" disabled={isSubmittingAdjust}>
              {isSubmittingAdjust ? "分析中" : "开始调整"}
            </button>
          </div>
          {quickAdjustError ? <span className="dashboard-quick-adjust-error">{quickAdjustError}</span> : null}
        </form>
        <Link href="/profile" className="secondary-mini">
          查看个人档案
        </Link>
      </ProductHeader>

      <section className="workflow-grid dashboard-focus-grid">
        <article className="workflow-card plan-card plan-card-highlight">
          <div className="card-head">
            <div>
              <p className="card-kicker">今日推荐饮食</p>
              <h3>一眼看懂今天怎么吃</h3>
            </div>
            <span className={`status-pill ${lastPlanEvent ? "plan-sync-pill" : ""}`}>{lastPlanEvent ? "Plan B 已同步" : "今日计划"}</span>
          </div>

          <div className="plan-metrics">
            <Metric label="BMR" note="基础代谢" value={plan.bmr} />
            <Metric label="TDEE" note="每日消耗" value={plan.tdee} />
            <Metric label="目标 kcal" note="今日目标热量" value={plan.targetCalories} />
          </div>

          <div className="plan-hint-row">
            {lastPlanEvent ? <span className="plan-b-sync-note">{`已根据“${lastPlanEvent}”更新今日计划`}</span> : null}
            <span>{profile.meal_style || "就餐方式未填写"}</span>
            <span>{favoriteHint}</span>
          </div>

          {getPlanMeals(plan).map(([key, title, content], index) => (
            <MealBlock key={key} title={title} content={content} variant={index < currentMealIndex ? "past" : index === currentMealIndex ? "current" : "upcoming"} />
          ))}
        </article>

        <div className="dashboard-side-stack">
          <article className="workflow-card reminder-card">
            <div className="card-head">
              <div>
                <p className="card-kicker">今日关键提醒</p>
                <h3>按节奏执行就好</h3>
              </div>
              <span className="status-pill">{adjustmentCount} 次调整</span>
            </div>
            <p className="dashboard-reminder">{reminder}</p>
            <div className="reminder-list">
              <span>饮水：今天分次补充，不必一次喝完。</span>
              <span>蛋白质：三餐优先安排蛋白质来源。</span>
              <span>主食与蔬菜：保留适量主食，搭配蔬菜。</span>
            </div>
          </article>

          <article className="workflow-card dashboard-links-card">
            <div className="card-head">
              <div>
                <p className="card-kicker">继续查看</p>
                <h3>把计划用起来</h3>
              </div>
            </div>
            <div className="product-link-grid">
              <Link href="/progress"><strong>完成情况</strong><span>记录今天的执行状态</span></Link>
              <Link href="/nutrition"><strong>营养目标</strong><span>查看热量与三大营养素</span></Link>
              <Link href="/profile"><strong>个人档案</strong><span>确认偏好、忌口与就餐方式</span></Link>
              <Link href="/adjustment"><strong>动态调整</strong><span>处理今天临时发生的变化</span></Link>
            </div>
          </article>
        </div>
      </section>
    </main>
  );
}

type AdjustmentPageProps = {
  profile: ProfileFormState;
  plan: MealPlan;
  eventText: string;
  adjustmentText: string;
  lastUserEvent: string;
  lastAdjustment: AdjustmentResult | null;
  isSubmittingAdjust: boolean;
  setEventText: (value: string) => void;
  handleAdjust: (preset?: string) => void;
  handleClearAdjustment: () => void;
};

function AdjustmentDetails({ result }: { result: AdjustmentResult }) {
  const isSafetyBoundary = result.eventType === "高风险饮食问题" || result.adjustmentScope === "安全边界";
  const updatedMeals = [
    ["早餐", result.updatedBreakfastPlan],
    ["午餐", result.updatedLunchPlan],
    ["晚餐", result.updatedDinnerPlan],
    ["加餐", result.updatedSnackPlan]
  ].filter(([, value]) => Boolean(value.trim()));

  return (
    <section className="adjustment-response-card">
      <div className="response-card-head">
        <div>
          <p className="card-kicker">动态调整结果</p>
          <h4>{result.eventType || "今日饮食调整"}</h4>
        </div>
        <span className="status-pill">{isSafetyBoundary ? "安全提醒" : "已同步"}</span>
      </div>
      <div className="adjustment-detail-grid">
        {[
          ["判断", result.shortReason],
          ["影响", result.impactSummary],
          ["调整范围", result.adjustmentScope],
          ["执行原则", result.adjustmentPrinciple],
          ["调整说明", result.adjustmentReason]
        ].filter(([, value]) => Boolean(value.trim())).map(([label, value]) => (
          <div key={label} className="adjustment-detail-row"><span>{label}</span><strong>{value}</strong></div>
        ))}
      </div>
      {updatedMeals.length ? (
        <div className="response-stack">
          {updatedMeals.map(([meal, content]) => (
            <article key={meal} className="response-mini-card">
              <strong>{meal}</strong>
              <p>{content}</p>
            </article>
          ))}
        </div>
      ) : null}
      {result.coachMessage ? <p className="response-note">{result.coachMessage}</p> : null}
    </section>
  );
}

export function AdjustmentView({ profile, plan, eventText, adjustmentText, lastUserEvent, lastAdjustment, isSubmittingAdjust, setEventText, handleAdjust, handleClearAdjustment }: AdjustmentPageProps) {
  const fallbackText = adjustmentText || "告诉我今天发生了什么，NutriChat 会结合当前计划给出下一步建议。";

  return (
    <main className="main-column">
      <ProductHeader eyebrow="Step 04 · AI 动态调整" title="今天有变化就直接说" detail="聚餐、吃多、漏餐、食材替换或晚餐已过，都可以交给 NutriChat 处理。">
        <Link href="/dashboard" className="secondary-mini">回到今日计划</Link>
      </ProductHeader>

      <section className="workflow-card adjustment-page-card">
        <div className="card-head">
          <div>
            <p className="card-kicker">AI 动态调整</p>
            <h3>基于当前真实计划继续对话</h3>
          </div>
          <span className="status-pill">{profile.goal} · {plan.targetCalories} kcal</span>
        </div>
        <div className="quick-chip-row">
          {quickPrompts.map((prompt) => <button key={prompt} type="button" className="quick-chip" onClick={() => handleAdjust(prompt)}>{prompt}</button>)}
        </div>
        <div className="ai-chat-box">
          <div className="chat-meta">
            <span>NutriChat 聊天助手</span>
            <div className="chat-meta-actions"><span>正在在线</span><button type="button" className="clear-chat-button" onClick={handleClearAdjustment} disabled={isSubmittingAdjust || !lastUserEvent}>{lastUserEvent ? "清空对话" : "暂无对话"}</button></div>
          </div>
          <div className="chat-thread">
            {lastUserEvent ? <div className="chat-row chat-row-user"><div className="chat-role chat-role-user">你</div><div className="chat-bubble user-bubble"><p>{lastUserEvent}</p></div></div> : null}
            <div className="chat-row chat-row-ai"><div className="chat-role chat-role-ai">AI</div><div className="chat-bubble assistant-bubble"><span>NutriChat</span><p>{isSubmittingAdjust ? "正在分析今天的变化，并检查是否需要调整..." : fallbackText}</p></div></div>
          </div>
          {isSubmittingAdjust ? <div className="plan-b-preview plan-b-preview-loading"><strong>AI 正在准备调整方案</strong><div className="loading-bars" aria-hidden="true"><span /><span /><span /></div><p>先判断今天是否还需要调整，再给出后续执行方案。</p></div> : lastAdjustment ? <AdjustmentDetails result={lastAdjustment} /> : null}
          <div className="chat-composer">
            <textarea value={eventText} onChange={(event) => setEventText(event.target.value)} placeholder="例如：中午吃多了、今晚要聚餐、今天练腿了。" rows={4} />
            <button type="button" className="primary-mini" onClick={() => handleAdjust()} disabled={isSubmittingAdjust}>{isSubmittingAdjust ? "分析中..." : "发起调整"}</button>
          </div>
        </div>
      </section>

      <section className="workflow-card adjustment-sync-card">
        <p className="card-kicker">计划同步</p>
        <h3>生成成功后会同步到今日计划</h3>
        <p className="task-note">调整结果中的早餐、午餐、晚餐和加餐字段会直接更新当前计划；如果晚餐时段已经结束，系统会保留已发生的餐次，并给出恢复建议。</p>
        <Link href="/dashboard" className="primary-mini">查看今日计划</Link>
      </section>
    </main>
  );
}

export function ProgressView({ plan, taskStates, completedMeals, adjustmentCount, setTaskStates, setCompletedMeals }: { plan: MealPlan; taskStates: boolean[]; completedMeals: boolean[]; adjustmentCount: number; setTaskStates: (value: boolean[] | ((current: boolean[]) => boolean[])) => void; setCompletedMeals: (value: boolean[] | ((current: boolean[]) => boolean[])) => void }) {
  const tasks = [
    ["饮水", "今天分次完成约 6 杯水", "水"],
    ["蛋白质", "三餐优先安排蛋白质来源", "蛋"],
    ["主食", "保留适量主食，按目标执行", "主"],
    ["蔬菜", "至少两餐搭配蔬菜", "菜"]
  ];
  const meals = getPlanMeals(plan);
  const completedTaskCount = taskStates.filter(Boolean).length;
  const completion = Math.round((completedTaskCount / tasks.length) * 100);

  return (
    <main className="main-column">
      <ProductHeader eyebrow="Step 05 · 完成情况" title="今天做到哪一步了" detail="这些记录来自你在本机的操作状态，不会用预置数据填充历史。">
        <Link href="/dashboard" className="secondary-mini">回到今日计划</Link>
      </ProductHeader>
      <section className="workflow-grid progress-top-grid">
        <article className="workflow-card progress-summary-card"><div className="card-head"><div><p className="card-kicker">今日任务完成度</p><h3>{completedTaskCount}/{tasks.length} 项核心任务</h3></div><span className="status-pill">{completion}%</span></div><div className="task-progress"><span style={{ width: `${completion}%` }} /></div><p className="task-note">完成度只计算饮水、蛋白质、主食和蔬菜四项核心任务。</p></article>
        <article className="workflow-card progress-summary-card"><div className="card-head"><div><p className="card-kicker">动态调整</p><h3>今天已调整 {adjustmentCount} 次</h3></div><span className="status-pill">本机记录</span></div><p className="task-note">每次成功生成的动态调整都会在这里累计，计划变化会同步到今日主页。</p><Link href="/adjustment" className="primary-mini">去调整计划</Link></article>
      </section>
      <section className="workflow-grid progress-detail-grid">
        <article className="workflow-card"><div className="card-head"><div><p className="card-kicker">执行状态</p><h3>营养习惯</h3></div></div><div className="habit-list">{tasks.map(([name, detail, icon], index) => { const done = Boolean(taskStates[index]); return <button key={name} type="button" className={`habit-item habit-button ${done ? "is-complete" : ""}`} onClick={() => setTaskStates((current) => current.map((value, taskIndex) => taskIndex === index ? !value : value))}><span className="habit-mark">{done ? "✓" : icon}</span><div><strong>{name}</strong><p>{detail}</p></div></button>; })}</div></article>
        <article className="workflow-card"><div className="card-head"><div><p className="card-kicker">已完成餐次</p><h3>{completedMeals.filter(Boolean).length}/4 餐</h3></div><span className="status-pill">按计划记录</span></div><div className="habit-list">{meals.map(([meal, title, content], index) => { const done = Boolean(completedMeals[index]); return <button key={meal} type="button" className={`habit-item habit-button ${done ? "is-complete" : ""}`} onClick={() => setCompletedMeals((current) => current.map((value, mealIndex) => mealIndex === index ? !value : value))}><span className="habit-mark">{done ? "✓" : title.slice(0, 1)}</span><div><strong>{title}</strong><p>{content}</p></div></button>; })}</div></article>
      </section>
    </main>
  );
}

export function NutritionView({ profile, plan }: { profile: ProfileFormState; plan: MealPlan }) {
  const macroTargets = useMemo(() => buildMacroTargets(profile, plan), [profile, plan]);
  return (
    <main className="main-column">
      <ProductHeader eyebrow="Step 06 · 营养目标" title="看懂今天的营养目标" detail="热量来自建档链路的确定性计算，三大营养素用于帮助你理解当前计划。"><Link href="/dashboard" className="secondary-mini">回到今日计划</Link></ProductHeader>
      <section className="workflow-card"><div className="card-head"><div><p className="card-kicker">今日热量</p><h3>目标热量与消耗</h3></div><span className="status-pill">非医疗建议</span></div><div className="plan-metrics"><Metric label="BMR" value={`${plan.bmr} kcal`} note="基础代谢" /><Metric label="TDEE" value={`${plan.tdee} kcal`} note="每日总消耗估算" /><Metric label="目标热量" value={`${plan.targetCalories} kcal`} note={`${profile.goal}目标`} /></div><p className="nutrition-explanation">BMR 是身体在静息状态下的基础消耗，TDEE 是结合活动水平后的每日消耗估算。当前计划以目标热量 {plan.targetCalories} kcal 为锚点，具体餐次由今日真实生成结果决定。</p></section>
      <section className="workflow-card"><div className="card-head"><div><p className="card-kicker">三大营养素</p><h3>目标拆解</h3></div></div><div className="macro-grid">{macroTargets.map((item) => <Metric key={item.label} label={item.label} value={item.value} note={item.note} />)}</div><p className="nutrition-explanation">{plan.macroGuidance}</p></section>
      <section className="workflow-card"><p className="card-kicker">当前计划</p><h3>为什么这样安排</h3><p className="nutrition-explanation">{plan.planSummary}</p><Link href="/dashboard" className="primary-mini">查看四餐安排</Link></section>
    </main>
  );
}

export function ProfileView({ profile, plan, onEdit }: { profile: ProfileFormState; plan: MealPlan; onEdit: () => void }) {
  const rows = [
    ["目标", profile.goal], ["年龄", `${profile.age} 岁`], ["性别", profile.gender], ["身高", `${profile.height_cm} cm`], ["体重", `${profile.weight_kg} kg`], ["活动水平", profile.activity_level], ["饮食偏好", profile.diet_preference || "未填写"], ["忌口和过敏", profile.food_restrictions || "未填写"], ["就餐方式", profile.meal_style || "未填写"]
  ];
  return (
    <main className="main-column">
      <ProductHeader eyebrow="Step 07 · 个人档案" title="这是你的饮食画像" detail="档案信息会参与计划生成和动态调整，你可以随时重新建档。"><button type="button" className="primary-mini" onClick={onEdit}>重新建档</button><Link href="/dashboard" className="secondary-mini">回到今日计划</Link></ProductHeader>
      <section className="workflow-card profile-detail-card"><div className="profile-top"><div className="avatar-ring bear-avatar-ring"><img src="/bear-original.png" alt="NutriChat 头像" className="bear-avatar-image" /></div><span className="status-pill">已建档</span></div><h3>{profile.goal} · {profile.activity_level}</h3><p className="analytics-copy">{plan.userProfileSummary}</p><div className="profile-detail-grid">{rows.map(([label, value]) => <div key={label}><span>{label}</span><strong>{value}</strong></div>)}</div></section>
      <section className="workflow-card"><p className="card-kicker">计划关联</p><h3>当前档案如何影响计划</h3><p className="nutrition-explanation">目标、活动水平决定热量计算；饮食偏好、忌口和就餐方式会参与菜品检索与餐次生成。</p><div className="plan-hint-row"><span>{profile.diet_preference || "饮食偏好未填写"}</span><span>{profile.food_restrictions || "忌口未填写"}</span><span>{profile.meal_style || "就餐方式未填写"}</span></div></section>
    </main>
  );
}
