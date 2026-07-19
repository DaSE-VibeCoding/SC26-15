"use client";

import { useEffect, useMemo, useState } from "react";
import type { ProfileFormState } from "@/lib/profile-types";

const generationFlow = ["基础信息", "习惯匹配", "生成方案"] as const;

function includesAny(text: string, keywords: string[]) {
  const normalized = text.toLowerCase();
  return keywords.some((keyword) => normalized.includes(keyword.toLowerCase()));
}

function estimateCalories(profile: ProfileFormState) {
  const age = Number(profile.age);
  const height = Number(profile.height_cm);
  const weight = Number(profile.weight_kg);

  if (!age || !height || !weight) {
    return null;
  }

  const isMale = includesAny(profile.gender || "", ["男", "male", "m"]);
  const bmr = Math.round(10 * weight + 6.25 * height - 5 * age + (isMale ? 5 : -161));
  const activityLevel = profile.activity_level || "";
  const activityFactor = includesAny(activityLevel, ["高", "heavy", "high"])
    ? 1.725
    : includesAny(activityLevel, ["中", "适量", "适中", "moderate"])
      ? 1.55
      : includesAny(activityLevel, ["轻", "light"])
        ? 1.375
        : 1.2;
  const tdee = Math.round(bmr * activityFactor);
  const goal = profile.goal || "";
  const targetCalories = includesAny(goal, ["增肌", "muscle", "gain"])
    ? Math.round(tdee + 250)
    : includesAny(goal, ["维持", "保持", "maintain"])
      ? tdee
      : Math.round(Math.max(tdee - 350, 1200));

  return {
    bmr,
    tdee,
    targetCalories
  };
}

function buildProfileLine(profile: ProfileFormState) {
  return [profile.goal, profile.activity_level, profile.gender, profile.age ? `${profile.age}岁` : "", profile.weight_kg ? `${profile.weight_kg}kg` : ""]
    .filter(Boolean)
    .join(" · ");
}

function GeneratingBear() {
  return (
    <div className="minimal-bear-wrap" aria-hidden="true">
      <div className="spinner-ring spinner-ring-soft" />
      <div className="minimal-bear">
        <img src="/bear-original.png" alt="" className="minimal-bear-image" />
      </div>
    </div>
  );
}

export function GeneratingStage({ profile }: { profile: ProfileFormState; notice: string }) {
  const [activeStep, setActiveStep] = useState(1);
  const [thoughtIndex, setThoughtIndex] = useState(0);
  const calorieEstimate = useMemo(() => estimateCalories(profile), [profile]);
  const profileLine = useMemo(() => buildProfileLine(profile), [profile]);
  const liveFacts = [
    {
      label: "基础信息已识别",
      value: profileLine || "正在读取建档信息",
      status: "done"
    },
    {
      label: "目标热量已估算",
      value: calorieEstimate ? `约 ${calorieEstimate.targetCalories} kcal / 天` : "等待身高、体重和年龄信息",
      status: calorieEstimate ? "done" : "pending"
    },
    {
      label: activeStep >= 2 ? "四餐结构生成中" : "正在匹配饮食习惯",
      value: profile.meal_style || profile.diet_preference || "结合偏好、忌口和可执行场景",
      status: activeStep >= 2 ? "active" : "pending"
    }
  ];
  const generationThoughts = [
    calorieEstimate ? `已估算目标热量约 ${calorieEstimate.targetCalories} kcal，正在匹配更容易执行的搭配` : "正在读取你的基础信息",
    profile.food_restrictions ? `已记录忌口：${profile.food_restrictions}` : "正在结合你的目标和饮食偏好筛选方案",
    "正在生成今天的早餐、午餐、晚餐与加餐结构"
  ];

  useEffect(() => {
    const stepTimer = window.setInterval(() => {
      setActiveStep((current) => (current < generationFlow.length - 1 ? current + 1 : current));
    }, 1600);

    const thoughtTimer = window.setInterval(() => {
      setThoughtIndex((current) => (current + 1) % generationThoughts.length);
    }, 1800);

    return () => {
      window.clearInterval(stepTimer);
      window.clearInterval(thoughtTimer);
    };
  }, []);

  return (
    <>
      <main className="main-column generating-main-column">
        <section className="generating-panel generating-panel-minimal">
          <GeneratingBear />
          <h1>正在为你定制今日计划</h1>
          <p className="minimal-generating-subtitle">{generationThoughts[thoughtIndex]}</p>

          <div className="generation-live-facts" aria-label="已生成的信息">
            {liveFacts.map((item) => (
              <div key={item.label} className={`live-fact live-fact-${item.status}`}>
                <span>{item.label}</span>
                <strong>{item.value}</strong>
              </div>
            ))}
          </div>

          <div className="generation-progress-flow" aria-label="生成进度">
            {generationFlow.map((step, index) => {
              const status = index < activeStep ? "done" : index === activeStep ? "active" : "pending";

              return (
                <div key={step} className={`progress-node ${status}`}>
                  <span>{status === "done" ? "✓" : index + 1}</span>
                  <strong>{step}</strong>
                </div>
              );
            })}
          </div>

          <div className="generation-skeleton-board" aria-hidden="true">
            {["早餐", "午餐", "晚餐", "加餐"].map((label, index) => (
              <div key={label} className="skeleton-meal-card">
                <div className="skeleton-meal-icon">{label.slice(0, 1)}</div>
                <div className="skeleton-meal-content">
                  <span>{label}</span>
                  <small>{activeStep >= 2 ? "正在写入具体搭配" : "等待方案生成"}</small>
                  <i style={{ width: `${70 - index * 7}%` }} />
                  <i style={{ width: `${48 + index * 8}%` }} />
                </div>
              </div>
            ))}
          </div>
        </section>
      </main>

      <aside className="analytics-panel generating-side-panel-minimal">
        <article className="analytics-card generating-summary-card">
          <p className="card-kicker">建档摘要</p>
          <h3>
            {profile.goal} · {profile.activity_level}
          </h3>
          <p className="analytics-copy">{profile.meal_style || "就餐方式待补充"}</p>
          <p className="analytics-copy">{profile.diet_preference || "饮食偏好待补充"}</p>
          {calorieEstimate ? (
            <div className="generating-calorie-box">
              <span>目标热量</span>
              <strong>{calorieEstimate.targetCalories} kcal</strong>
              <p>
                BMR {calorieEstimate.bmr} · TDEE {calorieEstimate.tdee}
              </p>
            </div>
          ) : null}
          <div className="generating-profile-pills">
            <span>{profile.gender || "未填写性别"}</span>
            <span>{profile.age ? `${profile.age} 岁` : "年龄待确认"}</span>
            <span>{profile.weight_kg ? `${profile.weight_kg} kg` : "体重待确认"}</span>
          </div>
        </article>
      </aside>
    </>
  );
}
