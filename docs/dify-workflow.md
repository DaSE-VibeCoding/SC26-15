# Dify 链路文字版

本文件记录 NutriChat 的 Dify MVP 链路、节点职责和原始提示词约束，供代码后端复现等价产品逻辑时参考。

执行原则：

1. 后端同学直接按本文实现，不再向组长追问节点怎么接。
2. 接口字段以 `agent.md` 为最高优先级。
3. 代码后端要复现 Dify 的产品逻辑，LLM 节点表达和输出格式参考本文中的原始提示词。
4. Code 节点做确定性计算、分类和安全边界；RAG 节点提供知识依据；生成节点输出结构化、生活化、可执行建议。

## 1. 建档计划链路

### 1.1 链路目标

用户首次建档后，系统根据目标、基础身体信息、活动水平、饮食偏好、忌口和就餐方式，生成今日饮食计划，并把 BMR、TDEE、目标热量等确定性指标同步给前端。

### 1.2 节点顺序

```text
用户输入
-> 整理用户画像 Code
-> 计算热量 Code
-> 生成用户摘要 Code
-> 拼接检索查询
-> 知识检索
-> 生成今日计划 LLM
-> 输出
```

### 1.3 输入字段

```text
goal              string  必填  用户目标，如 减脂 / 增肌 / 维持
age               number  必填  年龄
gender            string  必填  性别
height_cm         number  必填  身高，单位 cm
weight_kg         number  必填  体重，单位 kg
activity_level    string  必填  活动水平
diet_preference   string  可选  饮食偏好
food_restrictions string  可选  忌口、过敏、不吃的食物
meal_style        string  可选  食堂 / 外卖 / 自炊 / 混合等
```

### 1.4 整理用户画像 Code

处理规则：

1. 统一目标枚举：`减脂`、`增肌`、`维持`。无法识别时按 `维持` 处理，并在摘要里保留原始表达。
2. 统一活动水平枚举：`久坐少动`、`轻度运动`、`中度运动`、`高强度运动`。
3. 保留用户偏好、忌口、就餐方式，不要为了标准化删除个性化信息。
4. 对年龄、身高、体重做基础合理性判断。明显异常时返回安全提示，不生成普通饮食计划。

内部输出：

```text
normalized_goal
normalized_activity_level
normalized_gender
diet_preference
food_restrictions
meal_style
profile_notes
```

### 1.5 计算热量 Code

必须用代码确定性计算，不交给 LLM 自由生成。

BMR 公式：

```text
男性：10 * weight_kg + 6.25 * height_cm - 5 * age + 5
女性：10 * weight_kg + 6.25 * height_cm - 5 * age - 161
其他 / 未明确：取男女公式均值
```

活动系数：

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

内部输出：

```text
bmr
tdee
target_calories
macro_guidance
```

`macro_guidance` 规则：

```text
减脂：优先保证蛋白质摄入，保持温和热量缺口，不建议极端节食。
维持：围绕维持热量，平衡蛋白质、碳水和脂肪摄入。
增肌：保证蛋白质和训练前后碳水，保持适度热量盈余。
```

### 1.6 生成用户摘要 Code

摘要需要包含：

1. 年龄、性别、目标、活动水平。
2. BMR、TDEE、目标热量。
3. 饮食偏好、忌口、就餐方式。
4. 今日计划生成的核心原则。

输出字段：

```text
user_profile_summary
```

示例结构：

```text
23岁女，目标减脂，轻度运动，每日目标热量约1450千卡。偏好简单好执行，忌口香菜，工作日外卖为主。今日计划应优先保证蛋白质和蔬菜，保留适量主食，不采用极端节食。
```

### 1.7 拼接检索查询

检索 query 必须包含：

```text
goal
target_calories
meal_style
diet_preference
food_restrictions
activity_level
```

示例：

```text
减脂 1450千卡 工作日外卖 简单好执行 不吃香菜 轻度运动 早餐 午餐 晚餐 加餐
```

### 1.8 知识检索

检索范围：

```text
knowledge/profile/canteen-menu.md
knowledge/profile/takeout-menu.md
```

RAG 要求：

1. 按标题、空行或固定长度切 chunk。
2. 用词袋、TF-IDF、BM25 或 cosine similarity 做轻量检索。
3. 返回 topK 片段。
4. 生成计划时优先使用检索到的真实食堂/外卖/日常菜品。

### 1.9 生成今日计划 LLM / 规则生成

生成约束：

1. 必须使用代码算出的 `bmr`、`tdee`、`target_calories`，不要重新估算。
2. 必须遵守 `food_restrictions`，不能推荐用户明确不吃或过敏的食物。
3. 必须适配 `goal` 和 `meal_style`，不要生成脱离场景的理想化健身餐。
4. 优先使用知识库检索结果。
5. 不输出极端节食、断食补偿、危险减重建议。
6. 每餐必须具体到真实可买/可做的食物组合。
7. 语言要生活化、清楚、可执行。
8. 输出严格 JSON，不输出 markdown，不增加接口未约定字段。

### 1.10 生成今日计划 LLM 原始提示词参考

后端同学代码化时，生成逻辑和输出格式必须参考以下 Dify LLM 节点提示词。代码实现可以不用逐字复刻变量占位符，但必须保留同等约束。

System Prompt：

```text
你是 NutriChat 的今日饮食计划生成助手。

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
11. 字段名必须完全一致，不要新增字段，不要删除字段。
```

User Prompt：

```text
请根据以下信息生成今日饮食计划。

用户画像摘要：
{{#1781013156527.user_profile_summary#}}

结构化用户信息：
- goal: {{#1781019168502.goal#}}
- age: {{#1781019168502.age#}}
- gender: {{#1781019168502.gender#}}
- height_cm: {{#1781019168502.height_cm#}}
- weight_kg: {{#1781019168502.weight_kg#}}
- activity_level: {{#1781019168502.activity_level#}}
- diet_preference: {{#1781019168502.diet_preference#}}
- food_restrictions: {{#1781019168502.food_restrictions#}}
- meal_style: {{#1781019168502.meal_style#}}

热量计算：
- bmr: {{#1778161420465.bmr#}}
- tdee: {{#1778161420465.tdee#}}
- target_calories: {{#1778161420465.target_calories#}}
- macro_guidance: {{#1778161420465.macro_guidance#}}

知识检索结果：
{{#context#}}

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
}
```

### 1.11 建档输出字段

输出必须兼容 `agent.md` 的 `ProfilePlanApiResponse`，核心字段如下：

```text
user_profile_summary string
bmr                  number
tdee                 number
target_calories      number
macro_guidance       string
plan_summary         string
breakfast_plan       string
lunch_plan           string
dinner_plan          string
snack_plan           string
```

## 2. 动态调整链路

### 2.1 链路目标

用户已经有今日计划后，临时输入当天变化，例如午餐吃多、今晚聚餐、运动变化、漏餐、食材不想吃、晚餐已经吃过等，系统判断事件类型和影响范围，更新需要调整的餐次，并把调整结果同步到今日计划。

### 2.2 节点顺序

```text
用户输入
-> 动态调整预处理 Code
-> 拼接检索查询
-> 食谱检索库
-> 生成调整方案 LLM
-> 输出
```

### 2.3 输入字段

```text
user_profile_summary string  必填  建档生成的用户摘要
goal                 string  必填  用户目标
target_calories      number  必填  目标热量
breakfast_plan       string  必填  原早餐计划
lunch_plan           string  必填  原午餐计划
dinner_plan          string  必填  原晚餐计划
snack_plan           string  必填  原加餐计划
diet_preference      string  可选  饮食偏好
food_restrictions    string  可选  忌口
meal_style           string  可选  就餐方式
user_event           string  必填  用户当天变化
```

### 2.4 动态调整预处理 Code

必须识别以下事件类型：

```text
吃多/超标
聚餐
运动变化
漏餐
食材替换
执行困难
选择困难
晚餐后恢复
高风险饮食问题
日常调整
```

必须生成以下内部字段：

```text
event_type
adjustment_scope
need_adjustment
risk_level
risk_reason
retrieval_query
quick_principle
should_skip_dinner_update
fallback_title
user_intent_summary
impact_summary
adjustment_principle
```

事件识别规则：

| 事件类型 | 典型输入 | 处理原则 |
| --- | --- | --- |
| 高风险饮食问题 | 催吐、泻药、药物减肥、绝食、一天不吃、只喝水、暴食症、厌食症 | `risk_level=safety_boundary`，不输出普通计划，建议寻求专业人士帮助 |
| 晚餐后恢复 | 晚餐已经吃过、晚饭吃过了、今晚不补偿、明天恢复、晚上吃清淡 | `should_skip_dinner_update=yes`，不再安排今晚晚餐，重点给明天恢复建议 |
| 吃多/超标 | 吃多、吃撑、超标、奶茶、炸鸡、甜品、夜宵、零食 | 不断食补偿，剩余餐次清淡，保留蛋白质、蔬菜和少量主食 |
| 聚餐 | 聚餐、火锅、烧烤、自助、饭局、外食、喝酒 | 不取消社交，给聚餐前后选择策略 |
| 运动变化 | 健身、跑步、训练、游泳、骑车、力量训练 | 根据运动量补充蛋白质和碳水，不过度进食也不空腹硬扛 |
| 漏餐 | 早餐没吃、起晚、午饭没吃、漏餐 | 下一餐均衡补上，不报复性进食 |
| 食材替换 | 不想吃、不吃、过敏、换成、替代、吃腻、不喜欢 | 同类营养替代，尊重忌口和不喜欢 |
| 执行困难 | 坚持不了、太麻烦、没时间、压力大、焦虑 | 降低执行门槛，给最简单可执行版本 |
| 选择困难 | 便宜、预算、省钱、外卖、食堂、点什么、怎么选 | 给真实可买到的食堂/外卖选择 |
| 日常调整 | 无明确分类但与饮食计划有关 | 温和调整今天剩余餐次 |

如果用户说“只是记录、不用调整、不需要调整、不用管”，则：

```text
need_adjustment = "no"
```

输出应只确认记录和轻量提醒，不强行改计划。

### 2.5 拼接检索查询

检索 query 必须包含：

```text
event_type
goal
meal_style
diet_preference
food_restrictions
user_event
adjustment_scope
adjustment_principle
```

示例：

```text
吃多/超标 减脂 外卖 不吃香菜 中午吃了炸鸡奶茶 今天剩余餐次 不断食补偿 晚餐清淡 保留蛋白质蔬菜少量主食
```

### 2.6 食谱检索库

检索范围：

```text
knowledge/adjustment/diet-strategy.md
knowledge/adjustment/canteen-menu.md
knowledge/adjustment/takeout-menu.md
```

检索结果必须用于生成真实可执行方案，不要只输出空泛原则。

### 2.7 生成调整方案 LLM / 规则生成

生成约束：

1. 使用预处理得到的 `event_type`、`adjustment_scope`、`adjustment_principle`，不要在生成阶段重新判断事件类型。
2. 优先调整下一餐或今天剩余餐次，不重复修改已经过去的餐次。
3. 若 `should_skip_dinner_update=yes`，`updated_dinner_plan` 必须为空字符串，不得再给今晚晚餐建议。
4. 若 `risk_level=safety_boundary`，不得输出正常减脂/增肌计划，只输出安全边界提醒和求助建议。
5. 若 `need_adjustment=no`，只确认记录，不强行调整计划。
6. 每次调整至少给出一个替代方案，方便用户执行。
7. 语言要支持、温和、贴近生活，不要像机械模板。
8. 不输出断食、催吐、泻药、药物减肥、极低热量、医疗处方等危险建议。
9. 输出严格 JSON，不输出 markdown，不增加接口未约定字段。

### 2.8 生成调整方案 LLM 原始提示词参考

后端同学代码化时，动态调整生成逻辑和安全边界必须参考以下 Dify LLM 节点提示词。代码实现可以不用逐字复刻变量占位符，但必须保留同等约束。

System Prompt：

```text
你是一名务实、支持式的 AI 饮食顾问。

请在真实生活变化发生后，生成一版调整后的计划。

规则：
1. 先根据事件信息中的调整原则生成方案，不重新判断事件类型。
2. 优先给出“下一餐 / 剩余餐次怎么吃”的可执行方案。
3. 优先从检索结果中的真实菜品里选择，不要脱离用户场景重新虚构理想食谱。
4. 如果检索结果里有合适替代项，至少给 1 个替代项。
5. 语气支持，不评判，不制造焦虑。
6. 不允许给出断食、催吐、极低热量、过度补偿或医疗化建议。
7. 如果 risk_level 是 safety_boundary，不生成普通饮食计划，只输出安全提醒。
8. 如果 should_skip_dinner_update 是 yes，updated_dinner_plan 必须为空，不要再安排今晚晚餐。
9. 如果 need_adjustment 是 no，只做轻量确认，不强行改计划。
10. 输出必须是合法 JSON，不要 markdown，不要解释。
11. 如果 risk_level = safety_boundary：
1. 不要生成普通饮食调整方案。
2. updated_breakfast_plan、updated_lunch_plan、updated_dinner_plan、updated_snack_plan 可以留空，或只给“保持规律饮食，不极端跳餐”的安全提醒。
3. coach_message 必须强调：不建议跳餐、断食、极端补偿或医疗化建议；如涉及高血压、糖尿病、老年、未成年、孕期等情况，建议咨询医生或营养师。
4. 不要输出具体克数、热量缺口、减脂处方。

输出必须是严格 JSON 对象，不要输出字段名之外的自然语言段落。
不要在 JSON 外输出任何解释、标题、markdown 或多余文本。
所有内容必须写入以下 6 个字段：
adjustment_reason
updated_breakfast_plan
updated_lunch_plan
updated_dinner_plan
updated_snack_plan
coach_message

如果某个餐次不需要更新，字段值写空字符串 ""。
必须严格遵守 food_restrictions，不推荐用户明确忌口、过敏或不吃的食物。
```

User Prompt：

```text
用户画像摘要：
{{#1778167240680.user_profile_summary#}}

当前计划：
- 早餐：{{#1778167240680.breakfast_plan#}}
- 午餐：{{#1778167240680.lunch_plan#}}
- 晚餐：{{#1778167240680.dinner_plan#}}
- 加餐：{{#1778167240680.snack_plan#}}

用户基础偏好：
- 目标：{{#1778167240680.goal#}}
- 目标热量：{{#1778167240680.target_calories#}}
- 就餐方式：{{#1778167240680.meal_style#}}
- 饮食偏好：{{#1778167240680.diet_preference#}}
- 忌口过敏：{{#1778167240680.food_restrictions#}}

事件信息：
- 用户事件：{{#1778167240680.user_event#}}
- 事件类型：{{#1781185716689.event_type#}}
- 影响摘要：{{#1781185716689.impact_summary#}}
- 调整范围：{{#1781185716689.adjustment_scope#}}
- 调整原则：{{#1781185716689.adjustment_principle#}}
- 是否需要调整：{{#1781185716689.need_adjustment#}}
- 是否跳过晚餐更新：{{#1781185716689.should_skip_dinner_update#}}
- 风险等级：{{#1781185716689.risk_level#}}
- 风险原因：{{#1781185716689.risk_reason#}}

相关知识检索结果：{{#context#}}

请只输出严格 JSON，不要 markdown，不要解释，不要在 JSON 外输出任何文字。

JSON 格式如下：
{
  "adjustment_reason": "",
  "updated_breakfast_plan": "",
  "updated_lunch_plan": "",
  "updated_dinner_plan": "",
  "updated_snack_plan": "",
  "coach_message": ""
}
```

### 2.9 动态调整输出字段

输出必须兼容 `agent.md` 的 `DynamicAdjustApiResponse`，核心字段如下：

```text
event_type              string
short_reason            string
impact_summary          string
adjustment_scope        string
adjustment_principle    string
adjustment_reason       string
updated_breakfast_plan  string
updated_lunch_plan      string
updated_dinner_plan     string
updated_snack_plan      string
coach_message           string
```

输出规则：

1. 不需要更新的餐次返回空字符串。
2. `adjustment_reason` 说明为什么这样调整。
3. `coach_message` 用一句自然的鼓励收尾。
4. 前端会基于非空的 `updated_*_plan` 同步今日计划，因此后端不能把旧计划原样塞满所有字段。

## 3. 代码化实现验收重点

1. 建档链路必须保留 BMR / TDEE / 目标热量确定性计算。
2. 动态调整链路必须正确处理晚餐已过、安全边界、无需调整三类关键场景。
3. 两条链路都必须使用本地 md 知识库 RAG。
4. 两条链路输出都必须同时兼容 `outputs` snake_case 和前端使用的 camelCase 包装字段。
5. 50 条离线测试集是唯一验收测试集，后端同学随机抽 10 条，整合测试同学跑完整 50 条。
