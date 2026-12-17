# AGENTS.md

> 本文件是本仓库**所有** AI agent 的唯一真相源（single source of truth）。
> 无论你用的是 Cursor、Codex、Trae、Claude Code 还是其他工具，通用规范只在这里维护一份，
> 其他入口文件（如 `CLAUDE.md`、`.cursor/rules/*.mdc`）只做指针或存放工具专属的少量差异。

**维护规则**

- 本文件由人维护。agent 发现需要新增或修改约定时，**请提出建议并说明理由，不要直接改**。
- 只写「项目特有」的内容。npm / git / pytest 这类通用常识不用写，模型已经知道。
- 每条约定都要**可验收**。「代码要优雅」无法执行；「函数不超过 40 行」可以。
- 篇幅控制在 200 行以内。Trae 和 Codex 对全部规则内容有 **32 KiB 合计上限**，
  超出会静默丢弃末尾内容，导致「写了却不生效」。细节请外链到 `docs/`。
- 不写密钥、账号、个人隐私。

---

## 1. 项目是什么

- **项目名**：college_virtual（暂定名）
- **一句话定位**：《计算机专业四年生存模拟器》——把大学四年压缩成 **16 个回合**的轻量互动模拟，
  面向高中生，用趣味体验打破「修电脑 / 敲黑客代码 / 毕业年薪百万」的刻板印象。
- **当前阶段**：**M3 已完成、M4 约 70%，下一步 M4 收尾（海报/分享/分包）与 M5 数值标定**（2026-12-15 实测核对；排期见 `docs/排期.md`）。
  已可用：5 个页面全部可用（`cover → packing → turn → ending → gallery`），同种子（含行李）可复现；
  `engine/` 七个文件全部实现；`stores/game.ts` 含存档续玩；`platform/storage.ts` 含结局收集持久化；
  `tools/simulate.ts` 10 策略万局模拟；`components/` 有 `StatBar` / `EventCard` / `ActionPanel`。
  仍是占位：`platform/poster.ts`、`platform/share.ts`、`components/EndingPoster.vue`；未配分包。
  内容：**72 事件**（common 23 + 随机池 23 + cs 26）/ **18 结局** / **14 科普卡** / **12 行李** / **14 行动**（common 11 + cs 3）；剧情线 **5 条**（dorm/family/cs_study/cs_career/cs_org）。
  回合内**只有一层**（ADR 0014）：进回合先弹随机事件，答完直接安排活动 —— 没有「选主线」这一步。
  每回合随机 **1~4 件事件**（ADR 0016 改为惰性逐件抽取，上限 4；gate 回合至少 2 件；池深不足就少出）。
  每回合开始先播 1.3 秒开场提示（`TurnIntro`），事件弹层不显示本回合事件数量。
  实测：`validate` **0 错 0 提醒**；`vue-tsc --noEmit` **0 错**；
    `simulate.ts` **结局覆盖 18/18**、5 条线全部 100% 收口、唯一事件 40.3~41.5/45 槽位（重复率 7.8%~9.5%）。
- **已知偏差**（与 `思思的雨.md` 不同，均已记录在 `docs/开发方案.md` §1.1）：
  ① 结局 18 个，超出策划案「12~15」上限（「保研未果」等为叙事收口必需）；
  ② 14 个事件是 4 选项（12 个因 `requireItem` 行李选项，页面侧未持有时会隐藏，玩家可见仍是 3 个；
  2 个因剧情线 `close` 分支需要）；③ GPA 无任何负向收益，「挂科延毕」结局无法触发（卡 ADR 0004 §5.3）。
- **未修**（需排期）：① 金钱失衡，考公流 8% 判「账户见底」（卡 ADR 0003 #4）；
  ② 成长属性撞上限，全勤流 12 个 AP 就到 100（卡 ADR 0004 §5.1）；
  ③ 单策略结局过度集中，实习流 96% 进大厂（卡 ADR 0004 §5.1/§5.2）；
  ④ `simulate.ts` 缺「主流/翻车/隐藏」结局分类，六项指标里三项算不出来（G4 无法判定）。
- **主要使用者**：高中生（核心用户）+ 计算机在读大学生（传播群体）。项目同时是团队求职作品集。
- **产品硬约束**：单局 5~8 分钟、16 回合固定、六维属性固定、结局页必须挂「专业真相科普卡」。
  定位是「打破刻板印象」而非纯娱乐，这条决定文案口径——科普内容必须可溯源，不能编。
- **原始设计稿**：`思思的雨.md`（v1.0）。与代码冲突时以 `docs/adr/` 为准；排期以其 §7.2 为历史参考，现行版本见 `docs/排期.md`。

## 2. 技术栈与目录

| 项 | 内容 |
| --- | --- |
| 语言 / 运行时 | TypeScript（ESM）；Node 仅用于工具脚本 |
| 框架 | uni-app（Vue 3 + Vite + Pinia），一套代码编译 H5 与微信小程序 |
| 构建工具 | Vite（uni-app 封装）；脚手架用 `npx degit dcloudio/uni-preset-vue#vite-ts` 生成 |
| 数据库 | 无。存档走 `uni.setStorageSync`，带 `schemaVersion` + 迁移函数 |
| 部署方式 | H5 静态托管（国内 OSS/COS + CDN）；小程序需 ICP 备案 |
| 明确不引入 | UI 组件库、Tailwind、Phaser/PixiJS、任何依赖 DOM 的库（小程序端跑不了） |

```
src/
├── engine/      纯 TS 规则引擎，零 DOM、零框架依赖（双端复用 + Node 内跑万局模拟）
├── registry/    配置装配。load.ts 走 Vite glob（应用侧），load-node.ts 走 node:fs（工具侧）
├── config/      全部游戏内容，不含代码。common/ 共享池 + majors/<id>/ 专业包
├── stores/      Pinia：只持有 GameState + 转发动作，规则一律不写在这里
├── platform/    存储 / 海报 / 分享的平台封装
├── pages/       cover / packing / turn / ending / gallery 五个页面
└── tools/       validate.ts（内容校验）、simulate.ts（万局模拟）。只有这里能用 node:fs 与 zod
```

**装配规则**：新增专业 = 新建 `src/config/majors/<id>/` 六份 JSON，代码零改动。
这是「可扩展」唯一的验收标准。内容字段速查见 `src/config/README.md`。

**角色分工**：A 工程/逻辑（`engine/` `registry/` `tools/`）、B 视觉（`pages/` `components/`）、
策划 内容/数值（`config/`）。策划上手先读 `docs/roles/游戏策划.md`——含目录权限、禁区、
工作循环、上任待办与 `validate` 查不出的陷阱清单。

## 3. 命令

脚手架已由 degit 模板生成，`package.json` 里的脚本如下。`@dcloudio/*` 版本号由模板生成，
**不要手写**（见第 5 节禁区）。

| 用途 | 命令 | 备注 |
| --- | --- | --- |
| 校验内容 | `npm run validate` | 实际执行 `tsx src/tools/validate.ts` |
| 启动开发（H5） | `npm run dev:h5` | 浏览器预览 |
| 启动开发（小程序） | `npm run dev:mp-weixin` | 产物在 `dist/dev/mp-weixin` |
| 构建（H5） | `npm run build:h5` | |
| 构建（小程序） | `npm run build:mp-weixin` | |
| 类型检查 | `npm run type-check` | `vue-tsc --noEmit` |

**重要**：构建与编译由团队成员本人执行，**agent 不要自行运行构建命令**。
内容改完必须 `npm run validate` 跑出 **0 错**才算完成（warn 可接受）。

## 4. 协作约定

- 交流与代码注释统一使用**简体中文**。
- 需求不明确时**先问再动手**，不要猜测后自行发挥。
- 缺失的信息**留空或标注 TODO**，禁止编造 API、字段、配置项、数据。
- 改动范围最小化。不要顺手重构无关文件，不要顺手格式化整个文件。
- 不新增依赖前先征求同意，并说明为什么现有依赖不够用。
- 提交信息使用中文，格式 `类型: 简短说明`，类型取 `feat` / `fix` / `docs` / `refactor` / `chore`。

## 5. 禁区

- **三条架构边界，不得回退**（见 ADR 0002）：
  1. **六维属性固定**（gpa / energy / money / engineering / research / social）。专业包只能改
     叫法（`meta.statsLabelOverride`），**不能新增字段**——加了就要重做结局判定、UI 与平衡。
  2. **16 回合结构固定**（`config/common/milestones.json`）。这是 5~8 分钟单局的成本底线。
  3. **不做专业插件系统**。没有生命周期、没有钩子，只有「数据 + 开关」。
- **两个工程取舍，不得回退**（见 ADR 0002）：
  - zod 只进 `src/tools/`，**不进小程序包**。`registry/load.ts` 只做轻量形状守卫。
  - registry 必须拆两份：**页面只能引 `load`，工具脚本只能引 `load-node`**。反过来会直接
     编译失败（`node:fs` 进包）或跑不起来（glob 在 Node 里不可用）。
- **不要手写 `@dcloudio/*` 版本号**，一律由 degit 模板生成。
- **不要新增免费恢复精力的行动**（ADR 0014）。`rest` 已删除：无代价恢复会让精力约束
  变成可无限重置的资源。恢复只能通过事件选项，且恢复选项必须带代价。
- **不要恢复「主线」层**（ADR 0014）。`slotOf()` / `ActionConfig.slot` 已删除，
  `GameState.ap` 保留但无语义（仅为旧存档兼容）。所有行动都是普通活动，按精力连点、同回合递减。
- **数值模型有 4 项未定**（GPA 语义 / 成长递减 / 金钱节奏 / Flag 时效，见 ADR 0003）。
  临时实现已落地在 `resolve.ts` 的 `applyEffects()` 与文件顶部常量（量化 0.01 / 线性叠加 / 固定支出），
  规则见 `docs/开发方案.md` §9。这四项**只准改那一个写入点**，禁止在别处再写一遍换算或递减；
  定稿前不要拿 `simulate.ts` 的分布当标定依据。
- **不要修改生成物**：`dist/`、`unpackage/`、`node_modules/`、锁文件。
- **不要提交** `.workbuddy/memory/`、`CLAUDE.local.md`、`AGENTS.override.md`、`.env*`
  —— 这些已在 `.gitignore` 中，属于个人内容。
- 不要执行破坏性 git 操作（`reset --hard`、`push --force`、`clean -fd`）。

## 6. 决策记录

重要技术选择不要只留在对话里，写进 `docs/adr/`，一条决策一个文件，**只增不改**。

| 编号 | 决策 | 状态 |
| --- | --- | --- |
| 0001 | 项目记忆分层与多 agent 协作约定 | 已接受 |
| 0002 | 技术栈与多专业数据架构 | 已接受 |
| 0003 | 数值模型与状态结构 | 提议中（4 项待决） |
| 0014 | 删除主线层与摸鱼休息 | 已实现 |
| 0015 | 每回合 1~4 件事件与活动界面改版 | 已实现 |
| 0016 | 回合开场提示与惰性事件抽取 | 已实现 |
| 0017 | 行动改名与「课程设计」下沉为随机事件 | 已实现 |

**发起新决策前先读 `docs/adr/`**，避免推翻已经讨论过的结论；确实要推翻时，新增一条
ADR 说明「取代 000X」，而不是修改原文件。

## 7. 模块级细则

下列情况把细则写在**子目录自己的 `AGENTS.md`** 里，不要塞进本文件：

- 只对某个子模块成立的约定（如「`app/` 下用 MVVM，`lib/` 下不用」）
- 该模块的专属命令、专属测试方式

子目录 `AGENTS.md` 是 Codex、Cursor、Trae、Claude Code 都认的写法，优先级高于根目录同名文件。
