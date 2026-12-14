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
- **当前阶段**：**M2 完成、M3 内容约 85%，下一步 M4 表现层**（2026-12-14 实测核对；排期见 `docs/排期.md`）。
  已可用：`cover → turn → ending` 走完 16 回合且同种子可复现；`engine/` 七个文件全部实现
  （`sampler` 六步完整、`check.ts` 完整）；`stores/game.ts` 含存档续玩；`platform/storage.ts` 完整；
  `tools/simulate.ts` 8 策略万局模拟已实现。
  仍是占位：`platform/poster.ts`、`platform/share.ts`、页面 `packing` / `gallery`；
  `src/components/` 只有 `.gitkeep`（**视觉轨道是当前最大缺口**）。
  内容：32 事件 / 14 结局 / 11 科普卡已填（common 6 + cs 5），`items.json` 为空（导致 `requireItem`
  与 `{item}` 条件是死代码）；`courses.json` / `glossary.json` 已装配但无任何页面读取。
  实测：`validate` **0 错 4 提醒**（4 条都是「step≥2 的线事件带 gateTurn」）；
  `vue-tsc --noEmit` 0 错；`simulate.ts` 结局覆盖 14/14、唯一事件 20.6 / 26 槽位（重复率 20.8%）。
- **已修**（2026-12-14）：考研结局加 `track_baoyan` 门槛、工程结局 priority 提到 35、
  新增 `fallback` 判定层、家庭线补 `gateTurn: 2`、`dorm_step2` 去掉 gateTurn 并新增中立节点
  `term_briefing_t5`；`validate` 同步新增 4 条规则（gateTurn 越界 / 未被 milestones 认领 /
  假 close 报 warn / 恒真结局未标 fallback 直接 fail）。
- **未修**（需排期）：① `cs_study_step2/3`、`cs_career_step2/3` 仍带 gateTurn，`close` 对它们无效
  （补 4 个中立节点事件即可）；② 金钱失衡，考公流 56% 判「账户见底」（卡 ADR 0003 #4）；
  ③ 成长属性撞上限（卡 ADR 0003 #3）；④ 单策略结局过度集中，实习流 100% 进大厂。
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

**发起新决策前先读 `docs/adr/`**，避免推翻已经讨论过的结论；确实要推翻时，新增一条
ADR 说明「取代 000X」，而不是修改原文件。

## 7. 模块级细则

下列情况把细则写在**子目录自己的 `AGENTS.md`** 里，不要塞进本文件：

- 只对某个子模块成立的约定（如「`app/` 下用 MVVM，`lib/` 下不用」）
- 该模块的专属命令、专属测试方式

子目录 `AGENTS.md` 是 Codex、Cursor、Trae、Claude Code 都认的写法，优先级高于根目录同名文件。
