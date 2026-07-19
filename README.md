# NutriChat

NutriChat 是一款面向日常饮食管理场景的 AI 饮食计划与动态调整应用。产品不只生成一份静态食谱，而是围绕真实生活中的聚餐、吃多、漏餐、运动变化、忌口和执行困难，帮助用户及时调整当天剩余餐次，并保持温和、可执行的饮食节奏。

在线体验：[https://nutri-chat-ecru.vercel.app](https://nutri-chat-ecru.vercel.app)<br>
访问码：`nutrichat-admin-2026`

## Product Background

传统饮食计划的主要问题不是无法生成，而是计划很容易被现实变化打断。用户午餐吃多、晚上临时聚餐或不想吃原计划食物后，往往不知道接下来应该怎么调整，也容易走向断食和过度补偿。

NutriChat 将产品闭环设计为：

```text
用户建档 -> 生成今日计划 -> 记录现实变化 -> 动态调整剩余餐次 -> 同步更新今日计划
```

产品在实现上区分不同能力边界：BMR、TDEE、目标热量和安全规则由确定性代码处理；本地知识库检索提供食堂、外卖和饮食策略依据；LLM 负责理解用户场景并生成自然、具体的表达。这样可以减少幻觉，同时兼顾响应效果、成本和稳定性。

## Core Features

- 个性化建档：记录目标、年龄、身高、体重、活动水平、饮食偏好、忌口和就餐方式。
- 今日饮食计划：生成早餐、午餐、晚餐和加餐建议，并展示 BMR、TDEE 与目标热量。
- AI 动态调整：处理吃多、聚餐、漏餐、运动变化、食材替换、执行困难等现实事件。
- 计划同步：动态调整完成后，只更新需要变化的餐次并同步到今日计划。
- 饮食进度：查看当日任务、饮水、餐次完成情况和调整记录。
- 健康安全边界：识别断食、催吐、药物减重、特殊人群和医疗化建议等高风险场景。
- 多级降级：主模型不可用时依次回退到 Dify 工作流和本地安全方案。

## System Architecture

```text
Next.js Pages / React Components
            |
            v
Next.js API Routes
  |-- POST /api/profile-plan
  |-- POST /api/dynamic-adjust
            |
            v
Deterministic Calculation + Safety Rules + Local RAG
            |
            v
OpenAI-compatible LLM API
            |
            +-- failure -> Dify Workflow
            |
            +-- failure -> Local Safe Fallback
```

技术栈：

- Web：Next.js 13、React 18、TypeScript
- API：Next.js Route Handlers
- Knowledge Retrieval：本地 Markdown 知识库、轻量文本相似度检索
- AI Orchestration：代码工作流、OpenAI-compatible API、Dify fallback
- Deployment：Vercel
- Evaluation：Python、50 条离线评测集

## Repository Structure

```text
SC26-15/
|-- README.md
|-- LICENSE
|-- agent.md
|-- docs/
|   `-- dify-workflow.md
|-- evaluation/
|   |-- eval-set-50.csv
|   |-- evaluation-methodology.md
|   `-- run-evaluation.py
|-- knowledge/
|   |-- profile/
|   |   |-- canteen-menu.md
|   |   `-- takeout-menu.md
|   `-- adjustment/
|       |-- diet-strategy.md
|       |-- canteen-menu.md
|       `-- takeout-menu.md
`-- front/
    |-- app/
    |-- components/
    |-- lib/
    |-- public/
    |-- .env.example
    |-- package.json
    `-- next.config.mjs
```

## Local Development

环境要求：Node.js 18 或更高版本，npm 9 或更高版本。

```bash
git clone https://github.com/DaSE-VibeCoding/SC26-15.git
cd SC26-15/front
npm install
```

根据系统创建本地环境变量文件：

```bash
# macOS / Linux
cp .env.example .env.local

# Windows PowerShell
Copy-Item .env.example .env.local
```

编辑 `front/.env.local` 后启动：

```bash
npm run dev
```

浏览器访问 [http://localhost:3000](http://localhost:3000)。提交或部署前可运行：

```bash
npm run build
npm run start
```

## Environment Variables

真实密钥只能保存在 `front/.env.local` 或部署平台的 Environment Variables 中，不应提交到 Git 仓库。

| Variable | Required | Description |
| --- | --- | --- |
| `NUTRICHAT_ACCESS_CODE` | Yes | 普通访问码 |
| `NUTRICHAT_ADMIN_ACCESS_CODE` | No | 管理员访问码 |
| `NUTRICHAT_ACCESS_COOKIE_SECRET` | Yes | 用于签名访问会话的长随机字符串 |
| `NUTRICHAT_DAILY_API_LIMIT` | No | 单客户端每日 API 调用上限，默认 20 |
| `SCHOOL_LLM_API_KEY` | Recommended | 主模型 API Key |
| `SCHOOL_LLM_BASE_URL` | Recommended | OpenAI-compatible API Base URL |
| `SCHOOL_LLM_MODEL` | Recommended | 主模型名称 |
| `ENABLE_DIFY_FALLBACK` | No | 是否启用 Dify 兜底，默认 `true` |
| `DIFY_API_BASE_URL` | When using Dify | Dify API Base URL |
| `DIFY_BUILD_PLAN_API_KEY` | When using Dify | 建档计划工作流 API Key |
| `DIFY_BUILD_PLAN_URL` | When using Dify | 建档计划工作流运行地址 |
| `DIFY_ADJUST_PLAN_API_KEY` | When using Dify | 动态调整工作流 API Key |
| `DIFY_ADJUST_PLAN_URL` | When using Dify | 动态调整工作流运行地址 |

最低运行配置需要设置访问码和 Cookie Secret。若未配置主模型或 Dify Key，接口仍会返回本地安全兜底结果，但完整 AI 生成能力需要至少配置一个可用模型链路。

## Vercel Deployment

1. 在 Vercel 导入 `DaSE-VibeCoding/SC26-15` 仓库。
2. 将 Root Directory 设置为 `front`。
3. Framework Preset 选择 Next.js，Install Command 使用 `npm install`，Build Command 使用 `npm run build`。
4. 在 Project Settings -> Environment Variables 中配置与 `front/.env.example` 同名的变量。
5. 为 Production、Preview 和 Development 选择所需环境范围，确认变量已保存后再执行首次部署。

部署后若修改环境变量，需要重新 Redeploy 才会生效。

## Evaluation

`evaluation/eval-set-50.csv` 覆盖 5 类用户画像、建档计划与动态调整两条链路。评测从效果、任务、体验、风险和稳定性五个维度检查目标匹配度、可执行度、动态调整成功率、安全边界和工作流跑通情况。

对已部署应用运行评测：

```bash
cd evaluation
python run-evaluation.py --via-web --app-url https://your-domain.vercel.app
```

脚本默认从 `front/.env.local` 读取访问码。也可直接调用 Dify 工作流，详细指标定义见 [evaluation/evaluation-methodology.md](evaluation/evaluation-methodology.md)。生成的结果文件默认写入 `evaluation/eval-result-50.csv`，该文件已加入 `.gitignore`。

## Team

| Task | Member | Responsibility |
| --- | --- | --- |
| T0 | [@zhoucaichun](https://github.com/zhoucaichun) | 总体产品规划、需求与 MVP 定义、Dify 原型链路、接口约定、任务拆解、最终验收与部署 |
| T1 | [@zeyu-Yan](https://github.com/zeyu-Yan) | 建档计划代码后端、确定性热量计算、本地 RAG、建档接口实现 |
| T2 | [@sdfhjisd](https://github.com/sdfhjisd) | 动态调整代码后端、事件分类、安全边界、本地 RAG、调整接口实现 |
| T3 | [@ReXT9527](https://github.com/ReXT9527) | 前端信息架构拆分、多页面体验、前后端联调与响应式适配 |
| T4 | [@MAIPower](https://github.com/MAIPower) | PR 审核、接口与构建验证、完整链路回归、50 条离线评测验收 |

## Safety Notice

NutriChat 用于一般饮食规划与生活方式辅助，不提供疾病诊断、医疗处方或专业营养治疗。涉及未成年人、孕期、慢性病、饮食障碍或其他高风险健康情况时，应咨询医生、注册营养师或其他专业人士。

## License

This project is released under the [MIT License](LICENSE).
