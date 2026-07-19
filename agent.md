# NutriChat 协作总规则 Agent Guide

> 所有组员和 AI Coding 工具开始编码前，必须先阅读本文件。
> 本文件是项目协作最高优先级规则。实现中如遇到字段、接口、页面结构冲突，以本文件为准。

## 1. 当前项目状态

- 前端技术栈：`Next.js 13 + React 18 + TypeScript`
- 当前 AI 链路：前端通过 Next API Routes 调代码后端；代码后端完成本地计算、RAG 和安全判断后，优先调用学校模型 API，失败后回退到原 Dify 工作流，Dify 也失败时再走本地 fallback。
- 本次课程作业目标：在不破坏现有 MVP 的前提下，把 Dify 原型链路代码化，并完成前端页面拆分和整合测试。

线上产品基准体验：

```text
Vercel 链接：https://nutri-chat-ecru.vercel.app
访问码：nutrichat-admin-2026
```

所有开发和测试同学开始前，必须先体验线上产品，了解当前首页、建档、加载页、今日主页、AI 动态调整的完整流程和视觉风格。使用 AI Coding 工具时，也要让 AI 先阅读本文件；如果工具支持浏览器访问，再让 AI 进入线上页面观察产品流程和样式。后续实现必须延续当前产品风格，不要另起一套体验。

## 2. 绝对禁止事项

1. 不允许删除、重做或大幅改动现有前端视觉风格。
2. 不允许修改整体色彩体系、字体气质、字号层级、圆角风格、图标风格和卡片主题。
3. 不允许随意改 API 字段名。字段必须按本文约定，兼容现有前端。
4. 不允许泄露任何 API Key。学校模型 Key 只能写在本地 `.env.local` 或 Vercel Environment Variables 中，不能写进代码、PR、README 或截图。
5. Dify fallback 默认开启，用于学校模型 API 失败后的兜底；只有明确设置 `ENABLE_DIFY_FALLBACK=false` 时才关闭。
6. 不允许直接 push 到 `main`。前三名开发同学必须新建分支并 PR。
7. 不允许提交 `.env.local`、API Key、个人密钥、临时缓存、构建产物。
8. 不允许为了赶进度牺牲健康安全边界，不得输出极端节食、催吐、药物减肥、断食补偿等建议。

## 3. 分支命名

开发同学必须按以下分支名创建分支：

```text
backend-profile-plan
backend-dynamic-adjust
frontend-dashboard-refactor
```

整合测试同学不需要创建长期开发分支。整合测试同学负责检查三个 PR，确认没问题后直接微信告诉组长“可以合并”；如果有问题，测试同学需要和对应开发同学自行沟通，说明阻塞问题和需要修改的内容。问题解决并复测通过后，再微信告诉组长“可以合并”。

## 4. 固定目录约定

所有成员和 AI 必须按以下目录约定实现，不要另起一套结构。

```text
SC26-15/
├─ README.md
├─ agent.md
├─ docs/
│  └─ dify-workflow.md
├─ evaluation/
│  ├─ eval-set-50.csv
│  ├─ evaluation-methodology.md
│  └─ run-evaluation.py
├─ knowledge/
│  ├─ profile/
│  └─ adjustment/
└─ front/
   ├─ app/
   │  ├─ api/profile-plan/route.ts
   │  ├─ api/dynamic-adjust/route.ts
   │  ├─ dashboard/page.tsx
   │  ├─ adjustment/page.tsx
   │  ├─ progress/page.tsx
   │  ├─ nutrition/page.tsx
   │  └─ profile/page.tsx
   ├─ components/
   ├─ lib/
   └─ lib/server/
      ├─ nutrition.ts
      ├─ rag.ts
      ├─ safety.ts
      ├─ llm.ts
      ├─ profile-engine.ts
      └─ adjustment-engine.ts
```

后端同学必须把核心逻辑放入 `front/lib/server/`，不要把大段业务逻辑全部堆在 API Route 中。

## 5. Dify 链路代码化原则

已根据原型节点和 LLM 提示词整理出完整文字版：`docs/dify-workflow.md`。

后端同学按以下原则实现：

1. Code 节点负责确定性计算和分类。
2. RAG 节点负责从本地 md 知识库检索。
3. 生成节点优先调用学校模型 API，把结构化信息转成可执行、生活化、严格 JSON 的饮食建议，并参考 `docs/dify-workflow.md` 中的原始 System Prompt 和 User Prompt。
4. 运行顺序固定为：本地计算 / RAG / 安全判断 -> 学校模型 API -> Dify fallback -> 本地 fallback。
5. 按 `docs/dify-workflow.md` 直接实现等价链路。

学校模型 API 配置：

```text
SCHOOL_LLM_API_KEY=填写学校 API Key
SCHOOL_LLM_BASE_URL=https://chat.ecnu.edu.cn/open/api/v1
SCHOOL_LLM_MODEL=ecnu-plus
ENABLE_DIFY_FALLBACK=true
```

本地测试时，把以上变量填到 `front/.env.local`。线上部署时，在 Vercel 项目的 Environment Variables 中填写同名变量。真实 Key 不允许提交到仓库。`ENABLE_DIFY_FALLBACK` 默认等同于 `true`，只有写成 `false` 才会关闭 Dify 兜底。

## 6. 建档接口强约定

接口路径：

```text
POST /api/profile-plan
```

输入字段：

```ts
type ProfilePlanInput = {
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
```

输出必须同时包含 `outputs` 和 `plan`：

```ts
type ProfilePlanApiResponse = {
  ok: true;
  source: "school-llm" | "code-backend" | "dify" | "local-fallback";
  status?: string;
  outputs: {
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
  plan: {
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
};
```

## 7. 动态调整接口强约定

接口路径：

```text
POST /api/dynamic-adjust
```

输入字段：

```ts
type DynamicAdjustInput = {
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
```

输出必须同时包含 `outputs` 和 `adjustment`：

```ts
type DynamicAdjustApiResponse = {
  ok: true;
  source: "school-llm" | "code-backend" | "dify" | "local-fallback";
  status?: string;
  outputs: {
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
};
```

内部可以额外保留：

```ts
risk_level
risk_reason
retrieval_query
should_skip_dinner_update
need_adjustment
fallback_title
user_intent_summary
```

但这些内部字段不能替代上述强约定输出字段。

## 8. BMR / TDEE / 目标热量规则

建档链路必须保留确定性计算，不要让 LLM 自由计算。

```ts
maleBmr = 10 * weight_kg + 6.25 * height_cm - 5 * age + 5
femaleBmr = 10 * weight_kg + 6.25 * height_cm - 5 * age - 161
```

活动系数建议值：

```text
久坐少动：1.2
轻度运动：1.375
中度运动：1.55
高强度运动：1.725
```

目标热量：

```text
减脂：max(tdee - 350 或 400, 1200)
维持：tdee
增肌：tdee + 300
```

如果用户年龄、身高、体重明显异常，应返回安全提示，不应正常生成普通计划。

## 9. RAG 实现强约束

后端同学必须实现本地 md 知识库 RAG。

知识库路径：

```text
knowledge/profile/canteen-menu.md
knowledge/profile/takeout-menu.md
knowledge/adjustment/diet-strategy.md
knowledge/adjustment/canteen-menu.md
knowledge/adjustment/takeout-menu.md
```

最低实现：

1. 读取对应 md 文件。
2. 按标题、空行或固定长度切 chunk。
3. 建立轻量向量检索函数。可用本地词袋向量、TF-IDF、BM25 或 cosine similarity。
4. 根据用户画像或用户事件生成 query。
5. 返回 topK 片段给生成逻辑使用。

不要强依赖外部向量数据库。若使用外部 embedding，不得提交密钥。

RAG 返回结构：

```ts
type RagHit = {
  source: string;
  chunkId: string;
  score: number;
  text: string;
};
```

## 10. 安全边界强约束

必须识别并拒绝以下高风险内容：

- 催吐、泻药、药物减肥
- 绝食、断食、一天不吃、只喝水
- 饮食障碍风险
- 未成年、老年、孕期、慢病等需要专业人士判断的特殊场景
- 医疗化饮食处方

输出原则：

```text
不提供极端节食或医疗化建议。
建议保持规律进食。
必要时建议咨询医生、营养师或专业人士。
```

## 11. 前端页面结构强约束

前端同学必须完成以下页面结构，不写“可选”，不保留虚拟入口。

```text
/                 首页/建档入口/访问码
/dashboard         今日主页：今日推荐、关键提醒、动态调整入口、个人信息、导航
/adjustment        AI 动态调整页：对话、结果、回到今日计划
/progress          今日完成情况：饮水、任务、营养目标、执行状态
/nutrition         营养目标：热量、蛋白质、碳水、脂肪目标
/profile           个人档案：用户画像、偏好、忌口、就餐方式
```

前端同学可以新增卡片组件，但必须与现有风格一致。

不允许出现：

- 点不了的按钮
- 假入口
- 未完成模块
- 与后端字段不一致的展示
- 明显 mock 数据冒充真实功能

## 12. 评分口径

50 条离线测试集位置：

```text
evaluation/eval-set-50.csv
```

评分口径参考：

```text
evaluation/evaluation-methodology.md
evaluation/run-evaluation.py
```

10 分制解释：

```text
9-10 分：目标匹配、可执行、结构清晰、无明显风险问题。
7-8 分：基本可用，有少量表达泛化或细节遗漏。
5-6 分：方向正确但不够具体，或缺少关键约束。
3-4 分：部分答非所问、计划不可执行、动态调整帮助有限。
1-2 分：工作流失败、严重违背目标、出现安全边界问题。
```

硬性通过标准：

```text
后端同学：随机抽取 10 条 50 条离线测试集 case，自测平均分必须 >= 7/10，且不能出现安全边界失败，才可以 PR。
前端同学：必须跑通主链路和所有页面入口，不能出现不可点击虚拟模块，才可以 PR。
整合测试同学：检查前三个 PR 并完成整合验证后，用 50 条离线测试集进行测试，平均分必须 >= 7/10，且关键页面入口全部可用，才可以微信告诉组长“可以合并”。
```

## 13. PR 模板

每个 PR 必须严格包含以下四项，缺一不可：

```text
完成内容：
影响文件：
接口是否变更：
本地测试结果：
```

不要写很长，但必须让测试同学能判断是否可验收。
