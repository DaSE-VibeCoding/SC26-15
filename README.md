# NutriChat

NutriChat 是一款面向日常饮食管理场景的 AI 饮食计划与动态调整应用。它不仅生成一份静态食谱，还会根据聚餐、吃多、漏餐、运动变化、忌口和执行困难等真实生活事件，帮助用户调整当天剩余餐次。

## Product Background

饮食计划的主要问题通常不是无法生成，而是很容易被现实变化打断。用户午餐吃多、晚上临时聚餐或不想吃原计划食物后，往往不知道接下来怎么调整，也容易采用断食或过度补偿等不合理方式。

NutriChat 将产品闭环设计为：

```text
用户建档 -> 生成今日计划 -> 记录现实变化 -> 动态调整剩余餐次 -> 同步更新今日计划
```

BMR、TDEE、目标热量和健康安全规则由确定性代码处理；本地知识库提供食堂、外卖和饮食策略依据；LLM 负责理解用户场景并生成自然、具体、可执行的饮食建议。

## Core Features

- 个性化建档：记录目标、年龄、身高、体重、活动水平、饮食偏好、忌口和就餐方式。
- 今日饮食计划：生成早餐、午餐、晚餐和加餐建议，并展示 BMR、TDEE 与目标热量。
- AI 动态调整：处理吃多、聚餐、漏餐、运动变化、食材替换和执行困难等事件。
- 计划同步：动态调整完成后，只更新需要变化的餐次。
- 饮食进度：查看当日任务、饮水、餐次完成情况和调整记录。
- 健康安全边界：识别断食、催吐、药物减重、特殊人群和医疗化建议等高风险场景。
- 本地安全兜底：模型接口暂时不可用时，返回基础且符合健康边界的建议。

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
            +-- failure -> Local Safe Fallback
```

技术栈：

- Web：Next.js 13、React 18、TypeScript
- API：Next.js Route Handlers
- Knowledge Retrieval：本地 Markdown 知识库、轻量文本相似度检索
- Model API：OpenAI-compatible Chat Completions API
- Evaluation：Python、50 条离线评测集

## Repository Structure

```text
SC26-15/
|-- README.md
|-- LICENSE
|-- agent.md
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

## Quick Start

环境要求：Node.js 18 或更高版本，npm 9 或更高版本。

```bash
git clone https://github.com/DaSE-VibeCoding/SC26-15.git
cd SC26-15/front
npm install
```

创建本地环境变量文件：

```bash
# macOS / Linux
cp .env.example .env.local

# Windows PowerShell
Copy-Item .env.example .env.local
```

打开 `front/.env.local`，填写自己的模型 API 信息：

```env
NUTRICHAT_ACCESS_CODE=my-local-access-code
NUTRICHAT_ADMIN_ACCESS_CODE=my-local-admin-code
NUTRICHAT_ACCESS_COOKIE_SECRET=replace-with-a-long-random-string
NUTRICHAT_DAILY_API_LIMIT=20

LLM_API_KEY=your-api-key
LLM_BASE_URL=https://api.openai.com/v1
LLM_MODEL=gpt-4o-mini
```

然后启动项目：

```bash
npm run dev
```

浏览器打开 [http://localhost:3000](http://localhost:3000)，输入自己设置的 `NUTRICHAT_ACCESS_CODE` 即可使用。

## Model API Configuration

NutriChat 支持遵循 OpenAI Chat Completions 格式的模型服务。使用其他服务商时，只需要修改 `front/.env.local` 中的三个变量：

| Variable | Description | Example |
| --- | --- | --- |
| `LLM_API_KEY` | 由模型服务商提供的 API Key | `sk-...` |
| `LLM_BASE_URL` | API 基础地址，不要包含 `/chat/completions` | `https://api.openai.com/v1` |
| `LLM_MODEL` | 服务商支持的模型 ID | `gpt-4o-mini` |

程序会向以下地址发送请求：

```text
{LLM_BASE_URL}/chat/completions
```

请求使用 `Authorization: Bearer <LLM_API_KEY>`，并要求模型返回 JSON。若使用的模型服务不兼容该格式，需要修改 [front/lib/server/llm.ts](front/lib/server/llm.ts) 中的请求结构。

`NUTRICHAT_ACCESS_COOKIE_SECRET` 用于签名本地访问会话，可以使用下面的命令生成：

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

`.env.local` 已被 Git 忽略。不要把真实 API Key 写入代码、README、截图或提交记录。

## Local Build

配置好 `front/.env.local` 后，可以验证生产构建：

```bash
cd front
npm run build
npm run start
```

## API Endpoints

### Generate Profile Plan

```text
POST /api/profile-plan
```

必填字段：`goal`、`age`、`gender`、`height_cm`、`weight_kg`、`activity_level`。

接口完成用户信息校验、BMR/TDEE/目标热量计算、知识检索和今日饮食计划生成。

### Generate Dynamic Adjustment

```text
POST /api/dynamic-adjust
```

接口接收当前计划和 `user_event`，判断事件影响范围，生成需要更新的餐次，并保留健康安全边界。

## Evaluation

`evaluation/eval-set-50.csv` 覆盖 5 类用户画像、建档计划与动态调整两条链路。评测从效果、任务、体验、风险和稳定性五个维度检查目标匹配度、可执行度、动态调整成功率、安全边界和工作流跑通情况。

先保持本地项目运行，再打开另一个终端执行：

```bash
cd evaluation
python run-evaluation.py --via-web --app-url http://localhost:3000
```

评测脚本会从 `front/.env.local` 读取本地访问码，结果默认写入 `evaluation/eval-result-50.csv`。详细评分规则见 [evaluation/evaluation-methodology.md](evaluation/evaluation-methodology.md)。

## Team

| Task | Member | Responsibility |
| --- | --- | --- |
| T0 | [@zhoucaichun](https://github.com/zhoucaichun) | 总体产品规划、需求与 MVP 定义、AI 原型链路、接口约定、任务拆解与最终验收 |
| T1 | [@zeyu-Yan](https://github.com/zeyu-Yan) | 建档计划代码后端、确定性热量计算、本地 RAG、建档接口实现 |
| T2 | [@sdfhjisd](https://github.com/sdfhjisd) | 动态调整代码后端、事件分类、安全边界、本地 RAG、调整接口实现 |
| T3 | [@ReXT9527](https://github.com/ReXT9527) | 前端信息架构拆分、多页面体验、前后端联调与响应式适配 |
| T4 | [@MAIPower](https://github.com/MAIPower) | PR 审核、接口与构建验证、完整链路回归、50 条离线评测验收 |

## Safety Notice

NutriChat 用于一般饮食规划与生活方式辅助，不提供疾病诊断、医疗处方或专业营养治疗。涉及未成年人、孕期、慢性病、饮食障碍或其他高风险健康情况时，应咨询医生、注册营养师或其他专业人士。

## License

This project is released under the [MIT License](LICENSE).
