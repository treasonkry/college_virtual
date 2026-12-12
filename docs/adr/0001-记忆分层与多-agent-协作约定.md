# 0001 项目记忆分层与多 agent 协作约定

- **状态**：已接受
- **日期**：2026-12-12
- **决策者**：翁宇琦（待补充其他成员）

## 背景

本仓库由多人共同开发，且每个人使用的 AI 编程工具不同（Cursor、Codex、Trae、
Claude Code、WorkBuddy 等）。这带来两个具体问题：

1. **规则漂移**：如果每个工具各留一份项目说明，同一套约定会有多份副本。改了其中
   一份、忘了其他几份，不同工具的行为就会开始分叉，且很难发现是哪一步出了偏差。
2. **记忆冲突**：agent 在每轮对话后自动追加的会话记忆（进度、草稿、临时证据）数量
   大、写入频率高。这类内容一旦进入 git，几个人同时提交几乎必然产生合并冲突，
   而冲突的内容本身并没有评审价值。

另外，各工具的「支持 AGENTS.md」并不等价于「自动生效」，实测存在三类不同行为：

| 行为 | 工具 | 后果 |
| --- | --- | --- |
| 无条件原生读取 | Codex、Cursor | 无需处理 |
| 默认不读，需手动开开关 | Trae | 开关没开时，写了等于没写 |
| 仅在缺少自家文件时才读 | Claude Code | 建了 `CLAUDE.md` 反而不读 `AGENTS.md` |

其中 Claude Code 还有一个隐蔽点：`CLAUDE.local.md` 同样会使它停止读取 `AGENTS.md`，
即某个成员为保留自己的未提交备注建了这个文件，他本机就静默失效，而他不会察觉。

## 决策

**1. 单一真相源**

通用规范只在仓库根 `AGENTS.md` 维护一份。其他工具入口文件只做指针：

- `CLAUDE.md` 使用 `@AGENTS.md` 导入，不复制正文（官方推荐做法；Windows 下建软链
  需要管理员权限，因此不采用 symlink）
- `.cursor/rules/*.mdc` 仅在需要按 glob 定向到特定子系统时新增，且只写该子系统的
  细则，不复述通用规范
- 子模块的专属约定写进子目录自己的 `AGENTS.md`，该写法四类工具均识别

**2. 记忆分四层，按「写入频率」而非「内容主题」切分**

| 层 | 内容 | 载体 | 进 git | 写入者 |
| --- | --- | --- | --- | --- |
| L0 规则层 | 技术栈、目录约定、命令、禁区 | `AGENTS.md` | 是 | 人，经评审 |
| L1 决策层 | 为什么这么选、踩过什么坑 | `docs/adr/` | 是 | 人，只增不改 |
| L2 任务层 | 当前迭代、待办归属 | 外部 issue 系统 | 是 | 人 |
| L3 会话层 | 会话日志、草稿、临时证据 | `.workbuddy/memory/` 等工具私有目录 | **否** | agent 自动 |

**3. 个人偏好不进仓库**

个人习惯（语言偏好、工作方式、称呼）放在用户级目录，由各工具自己管理：
`~/.codex/AGENTS.md`、`~/.trae-cn/user_rules`、Cursor 的 User Rules。这些只影响本机，
不会强加到队友的 agent 上。

**4. 决策记录只增不改**

ADR 文件名带四位序号。两人同时新增时最多撞一次序号，手动改号即可，永远不需要在
同一段文字上争修改权。要推翻旧决策时新增一条并标注「取代 000X」。

**5. 高频写入的内容一律 gitignore**

`.workbuddy/memory/`、`CLAUDE.local.md`、`AGENTS.override.md`、`.env*` 均在
`.gitignore` 中排除。

## 后果

**好处**

- 改一处约定，所有工具同步生效，不存在副本漂移
- 仓库里只剩低频、可评审的变更，合并冲突概率大幅下降
- 新人或新 agent 接入时只需读 `AGENTS.md` 和 `docs/adr/`

**代价与需要长期维护的事**

- `AGENTS.md` 需人工守住 200 行 / 32 KiB 的规模线，超出部分要外链到 `docs/`
- 每接入一个新工具，需要实机验证一次是否真的读到了，验证方法见下
- `CODEOWNERS` 中的用户名需替换为真实的 GitHub 账号，否则该保护规则会被静默忽略

**验证某个工具是否真的读到了**

| 工具 | 验证方法 |
| --- | --- |
| Claude Code | `/context`，看 Memory files 中是否列出 `CLAUDE.md` |
| Codex | 让它「总结当前的指令」，看复述内容是否来自 `AGENTS.md` |
| Cursor | 点击输入框旁的 context ring，查看 Rules 分类的计入情况 |
| Trae | 直接问「你读到了哪些项目规则」，答不上来即开关未开 |

## 参考

- AGENTS.md 官方站点与兼容工具清单：https://agents.md/
- Claude Code 记忆机制说明（含 AGENTS.md 读取条件与 `@` 导入）：
  https://code.claude.com/docs/zh-CN/memory
- Trae 规则文档（含 AGENTS.md 开关与 32K 上限）：
  https://docs.trae.cn/ide_rules
- Cursor 规则文档（`.mdc` 与 AGENTS.md）：
  https://cursor.com/cn/docs/rules
- Codex  AGENTS.md 分层加载说明：
  https://developers.openai.com/codex/guides/agents-md
