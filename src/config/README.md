# 配置目录说明

这里放**全部游戏内容**，不含代码。改剧情、改数值、加专业，都只改这个目录。
代码只负责读它，不负责理解它。

## 目录职责

| 路径 | 内容 | 谁维护 |
| --- | --- | --- |
| `common/stats.json` | 六维属性定义（初值、范围、叫法） | 架构，改动需全员同意 |
| `common/milestones.json` | 16 回合结构表（学期/寒假/暑假 + 节点 `gate`） | 架构，基本不动 |
| `common/actions.json` | 所有专业共用的行动 | 内容 |
| `common/items.json` | 共用道具 | 内容 |
| `common/events.json` | 共用事件（宿舍/家庭/社交/假期 + 剧情线 + 节点事件） | 内容 |
| `common/random-events.json` | **随机事件池**（偶发、非剧情）。与 `events.json` 分开只为方便持续追加：加事件只碰这个文件 | 内容 |
| `common/endings.json` | 共用结局（翻车/彩蛋/兜底） | 内容 |
| `common/cards.json` | 结局页科普卡（通用） | 内容（**`source` 必须可溯源**） |
| `majors/<id>/meta.json` | 专业名、一句话定位、属性叫法覆盖 | 内容 |
| `majors/<id>/courses.json` | 16 行课程表，第 i 行对应第 i 回合 | 内容（**先写这个**） |
| `majors/<id>/actions.json` | 专业专属行动 | 内容 |
| `majors/<id>/events.json` | 专业专属事件 | 内容 |
| `majors/<id>/endings.json` | 专业专属结局 | 内容 |
| `majors/<id>/cards.json` | 专业专属科普卡（**可选文件**） | 内容 |
| `majors/<id>/glossary.json` | 术语替换表 | 内容 |

## 事件字段速查

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `id` | ✓ | 全局唯一，建议 `线名_step` 或 `场景_编号` |
| `turnRange` | ✓ | `[起始回合, 结束回合]`，写反了会永远抽不到 |
| `priority` | ✓ | `main`（推进路线/剧情）或 `flavor`（日常调剂） |
| `weight` | ✓ | 相对权重，正数 |
| `termType` |  | `term`（学期）/`winter`/`summer`。**寒假事件别写成学期类型** |
| `line` + `step` |  | 剧情线。step 必须从 1 连续，最后一步要收口 |
| `gateTurn` |  | 节点回合必出事件，与 `milestones.gate` 对应 |
| `repeatable` + `cooldown` |  | 日常类事件用；非可重复事件一局只出一次 |
| `excludeMajors` |  | 共用事件里排除某些专业 |
| `condition` |  | 条件表达式，见下 |
| `options` | ✓ | 至少 2 个选项 |

条件表达式（可嵌套）：`{all:[...]}` / `{any:[...]}` / `{not:{...}}` / `{stat:"gpa",op:">=",value:3.4}` /
`{flag:"roommate_bro",min:1}` / `{overtime:{min:6}}` / `{item:"earplugs"}` / `{turn:[3,7]}`。

`overtime` 读的是 `GameState.overtimeCount`（精力见底的回合数），不是 flag，写结局时用它判「熬到住院」。

选项里的 `lineAction`：`advance` 推进剧情线、`close` 主动关线（**玩家选了不推进的分支，线就该断**，
不要强制推进，否则选择是假的）。

## 行动字段速查

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `energy` | ✓ | 精力增减，负数消耗 |
| `unlockTurn` | ✓ | 从第几回合起可用 |
| `slot` |  | `mainline`（本学期主线）或 `activity`（学期内活动）。**两层各最多选 1 个**，合计仍受 AP 约束。不写则按 `tags` 推断（含「冲刺/考研/考公/学习/项目/课程」的算主线） |
| `unlockCondition` |  | 条件表达式，与事件里的写法相同 |
| `effects` |  | 必定获得的收益，不需要检定 |
| `check` |  | 检定行动。两种形态二选一：`{stat, difficulty, onSuccess, addFlags}` 是成败二元，**成功才结算后两项**；`{stat, tiers}` 是分档结果（竞赛），按档结算 |
| `addFlags` |  | 无论成败都写入的 flag（例如「投递过」） |
| `tags` |  | 供抽样权重用；也是 `slot` 的推断依据 |

**别把「成功了才发生」的 flag 写在行动级 `addFlags` 上** —— 那会在检定失败时也写入，
用它判结局就会把失败当成成功。

**`slot` 为什么重要**：主线与活动是两层，一回合各最多 1 个（ADR 0011）。
新增行动时漏写不会被拦（会按 tags 推断），但若推断结果与预期不符，
玩家会在错误的层里看到它。

## 科普卡字段速查

结局页挂的「专业真相」内容。`common/cards.json` 与 `majors/<id>/cards.json` 按 `id` 合并，
同 id 专业包覆盖 common。

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `id` | ✓ | 全局唯一，建议 `card_主题` |
| `title` | ✓ | 一句话标题 |
| `body` | ✓ | 2~4 句，高中生能读懂 |
| `misconception` |  | 常见误解，一句话 |
| `source` | ✓ | 出处：文件 / 机构 / 年份；查不到就写「各校差异大」，**不许编数据** |

结局用 `cardId` 指向卡片，**每个结局都必须挂一张**（`validate` 会报错）；
卡也必须被至少一个结局引用，否则会被提示为孤立卡。

## 新增一个专业

1. 复制 `majors/cs/` 改名成新 id（如 `is`），清空事件与结局；
2. 先写 `courses.json`（16 行课程表，最能体现专业差异）；
3. 写 `actions.json` 3~5 个专属行动；
4. 写 `events.json` 约 20 个（含 1~2 条剧情线，每条 3 步且收口）；
5. 写 `endings.json` 3 个，每个都写 `cardId`；
6. 可选：写 `cards.json`（专业专属科普卡；不写就只用 `common/cards.json`）；
7. 跑 `npm run validate`，**0 错才算完**。

代码一行都不用改——这是可扩展性的唯一验收标准。

## 三条硬规矩

1. **六维属性不可新增**。专业只能改叫法（`meta.statsLabelOverride`），不能加字段。
2. **16 回合不可改**。这是 5~8 分钟单局的成本底线。
3. **数值一律标「待标定」**。这里的数值都是初稿，最终以万局模拟的分布反过来定。

## 措辞注意（小程序审核）

避讳游戏化词汇，否则容易被判成游戏类目（游戏需要版号，个人主体走不通）：
用「时间安排」不用「行动力/AP」，用「精力状态」不用「体力/血条」，用「行李」不用「道具」，
用「结果记录」不用「图鉴/成就」。不做排行榜、不做虚拟货币。

## 校验

```bash
npm run validate     # 需要在 package.json 里加 "validate": "tsx src/tools/validate.ts"
```

它拦的是「不报错但游戏坏了」的问题：拼错的 flag、永远抽不到的事件、走不完的剧情线、
节点回合没人接、结局没挂科普卡。
