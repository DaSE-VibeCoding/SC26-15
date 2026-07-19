import type { MealPlan } from "@/lib/profile-types";

type Props = {
  plan: MealPlan;
};

export function PlanOverview({ plan }: Props) {
  return (
    <section className="plan-layout">
      <div className="metric-grid">
        <Metric label="BMR" value={plan.bmr} unit="kcal" />
        <Metric label="TDEE" value={plan.tdee} unit="kcal" />
        <Metric label="目标热量" value={plan.targetCalories} unit="kcal" />
      </div>

      <div className="summary-box">
        <div className="box-badge">用户摘要</div>
        <h3>建档摘要</h3>
        <p>{plan.userProfileSummary}</p>
      </div>

      <div className="summary-box">
        <div className="box-badge">计划摘要</div>
        <h3>饮食计划说明</h3>
        <p>{plan.planSummary}</p>
      </div>

      <div className="meal-grid">
        <MealCard title="早餐" text={plan.breakfastPlan} emoji="🍳" />
        <MealCard title="午餐" text={plan.lunchPlan} emoji="🥗" />
        <MealCard title="晚餐" text={plan.dinnerPlan} emoji="🍲" />
        <MealCard title="加餐" text={plan.snackPlan} emoji="🍎" />
      </div>
    </section>
  );
}

function Metric({ label, value, unit }: { label: string; value: number; unit: string }) {
  return (
    <div className="metric-card">
      <span>{label}</span>
      <strong>
        {value}
        <small>{unit}</small>
      </strong>
    </div>
  );
}

function MealCard({ title, text, emoji }: { title: string; text: string; emoji: string }) {
  return (
    <article className="meal-card">
      <div className="meal-top">
        <span className="meal-emoji">{emoji}</span>
        <h4>{title}</h4>
      </div>
      <p>{text}</p>
    </article>
  );
}
