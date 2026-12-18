/**
 * 领域类型 —— 双端共用，不依赖任何框架、DOM 或小程序 API。
 * 这里是所有 JSON 配置的「形状真相」，改它等于改契约：先跟队友对齐再动。
 * 与 docs/adr/0002 配套，三条边界（六维固定 / 回合数固定 / 无插件系统）见该文件。
 * 回合数在 ADR 0019 里从 16 改成 15。
 */

/** 六维属性固定，专业只能改叫法与阈值，不允许新增（新增会让结局判定、UI、平衡全部重做） */
export type StatKey = 'gpa' | 'energy' | 'money' | 'engineering' | 'research' | 'social'

/** 回合类型：学期 / 寒假 / 暑假。决定事件池——寒假不该抽到「宿舍深夜被室友吵」 */
export type TermType = 'term' | 'winter' | 'summer'

/** 一个回合（ADR 0019 之后共 15 个） */
export interface Milestone {
  turn: number
  grade: 1 | 2 | 3 | 4
  term: TermType
  label: string
  /** 该回合必须有事件接住的节点说明，校验器据此检查 gateTurn 有没有人认领 */
  gate?: string
  /**
   * 这一回合家里给的生活费（正数，由 endTurn 加进 money）。
   * 放在 milestones 而不是写死在 resolve.ts 常量里：生活费本来就随学期/假期变化
   * （学期紧、假期松），逐回合配置比在代码里按 grade 分支更直观，也方便策划调。
   */
  allowance?: number
}

/**
 * 条件表达式：只在数据里描述，不在代码里写 if 金字塔。
 * 可嵌套：{ all: [ { stat: ... }, { flag: ... } ] }
 */
export type Condition =
  | { all: Condition[] }
  | { any: Condition[] }
  | { not: Condition }
  | { stat: StatKey; op: '>=' | '<=' | '>' | '<'; value: number }
  | { flag: string; min?: number }
  /** 透支次数（GameState.overtimeCount）。它不是 flag，条件语法必须单独支持 */
  | { overtime: { min?: number } }
  | { item: string }
  | { turn: [number, number] }

export interface Option {
  text: string
  /** 数值增减，正负都行；单位随后续数值标定统一 */
  effects?: Partial<Record<StatKey, number>>
  /** 需要持有某道具才能选，没有则该项置灰 */
  requireItem?: string
  /**
   * 出现条件：不满足时该选项对玩家**不可见**。
   * 与 requireItem 是并列的两种可见性门槛 —— 一个是「有没有带某件行李」，
   * 一个是「当前状态够不够格」。两者都不写则该选项对所有玩家固定可见。
   */
  condition?: Condition
  /** 写入计数型 Flag，如 { roommate_bro: 1 }，重复触发会累加 */
  addFlags?: Record<string, number>
  /** 推进或关闭所属剧情线；不写 = 不推进（线会自然中断，这是允许的） */
  lineAction?: 'advance' | 'close'
  /** 玩家看到的后果描述，一句话，建议不超过 40 字 */
  feedback: string
}

export interface EventConfig {
  id: string
  title: string
  description: string
  /** 剧情线 id + 线内序号，用于硬锁定与「收口」校验 */
  line?: string
  step?: number
  /** 节点闸门：该回合必出（由 milestones.gate 认领） */
  gateTurn?: number
  termType?: TermType
  turnRange: [number, number]
  priority: 'main' | 'flavor'
  weight: number
  /**
   * 持有该 flag 时，抽样权重乘以 mult。
   * 只作用于加权随机，剧情线锁不看权重。
   * 用来表达「推掉某件事后，后续同类互动更少出现」。
   */
  weightFlag?: { flag: string; mult: number }
  repeatable?: boolean
  cooldown?: number
  /** 共享事件用于排除某些专业，如 ['is'] 表示信安不该抽到 ACM 集训 */
  excludeMajors?: string[]
  condition?: Condition
  options: Option[]
}

/**
 * 检定结果的一档（用于竞赛这类「分档」而非「成败」的判定）。
 *
 * 为什么不复用 difficulty/onSuccess：竞赛的真实结果是「拿了什么奖」，
 * 二元成败会丢掉「差一点」和「大胜」之间的差别。分档还能让高属性玩家
 * 的收益曲线更平滑——一等奖概率随属性上升，而不是在某个阈值处突变。
 */
export interface CheckTier {
  /** 玩家看到的档位名，如「一等奖」「未获奖」 */
  label: string
  /**
   * 基础权重（属性 50 时的相对权重）。
   * 注意它不是概率：所有档位的权重会被归一化，配置时只保证相对大小即可。
   */
  baseChance: number
  /** 属性每高出 50 一点，该档权重的增量；可为负（属性越高，差档权重越小） */
  perStat?: number
  /** 该档才结算的属性收益 */
  effects?: Partial<Record<StatKey, number>>
  /** 该档才写入的 flag */
  addFlags?: Record<string, number>
  /** 该档的金钱变化（奖金为正）。与属性收益分开，因为它不乘精力倍率 */
  money?: number
}

export interface ActionConfig {
  id: string
  name: string
  /** 精力增减，负数消耗。建议值·待标定 */
  energy: number
  money?: number
  unlockTurn: number
  unlockCondition?: Condition
  /** 必定获得的属性收益（不需要检定的小事） */
  effects?: Partial<Record<StatKey, number>>
  /**
   * 假期也能用（ADR 0018）。
   *
   * 假期不再安排活动，唯一例外是「求生类」行动 —— 没钱了不该因为放寒假就没法借。
   * 目前只有 `loan` 打开这个开关。新增行动时**默认不要开**：
   * 假期的语义是「你不在学校」，能做的事应该通过事件表达。
   */
  vacationOk?: boolean
  /**
   * 需要检定的行动。两种形态二选一：
   * - `difficulty` + `onSuccess`：成败二元（实习、进实验室）
   * - `tiers`：分档结果（竞赛、评奖）
   * 两者都给时 `tiers` 优先，`difficulty` 被忽略。
   */
  check?: {
    stat: StatKey
    /** 成败二元的难度；与 tiers 二选一 */
    difficulty?: number
    /** 检定成功才结算的属性收益 */
    onSuccess?: Partial<Record<StatKey, number>>
    /** 检定成功才写入的 flag（「拿到 offer」这类事实不能写在行动级 addFlags 上） */
    addFlags?: Record<string, number>
    /** 分档结果；与 difficulty 二选一 */
    tiers?: CheckTier[]
  }
  addFlags?: Record<string, number>
  /** 供抽样权重与「同类事件抑制」使用的标签 */
  tags?: string[]
}

export interface EndingConfig {
  id: string
  name: string
  /** 专业专属结局填专业 id；通用结局留空 */
  major?: string
  /**
   * 异常状态结局（熬到住院 / 账户见底）。判定层级高于专业结局：
   * 身体或账户先崩了，就不该再用「进大厂」这种职业结果作为结局。
   */
  abnormal?: boolean
  /**
   * 兜底结局：条件恒真（如 `{ all: [] }`）或「保底」语义的结局必须标它。
   * 判定层级压在所有具体结局之下 —— 否则一个只有 flag 门槛的兜底结局
   * 会靠「专业层」结构性地抢掉工程 / 关系类结局（实测过 62/200 局）。
   */
  fallback?: boolean
  /**
   * 判定顺序：数字大的先判；专业专属统一高于通用。
   *
   * **fallback 层例外地也用它**：层级（异常 > 专业 > 通用 > 兜底）先决定跨层先后，
   * 同层内仍按 priority 降序。所以兜底结局之间要区分先后（例如「保研未果」先于
   * 「顺利毕业」）时，靠的就是这里的 priority，不要以为标的 fallback 就失效了。
   */
  priority: number
  condition: Condition
  /** 结局页科普卡 id（科普卡内容必须可溯源） */
  cardId?: string
}

/** 一个专业的课程表，第 i 行对应第 i 回合（ADR 0019 之后共 15 行） */
export interface CourseRow {
  turn: number
  courses: string[]
}

/**
 * 开局可携带的行李。
 * 内部字段名沿用 `items`，但玩家可见文案一律叫「行李」（小程序类目措辞要求）。
 */
export interface ItemDef {
  id: string
  name: string
  /** 一句话说明，显示在打包页 */
  hint: string
  /** 分类：工具 / 补给 / 彩蛋，用于打包页分组 */
  kind: 'tool' | 'supply' | 'fun'
}

/**
 * 结局页挂的「专业真相科普卡」。
 * 内容必须可溯源：`source` 写清文件 / 机构 / 年份；查不到出处就写「各校差异大」，不许编数据。
 */
export interface ScienceCard {
  id: string
  title: string
  body: string
  /** 常见误解，一句话；可不填 */
  misconception?: string
  /** 出处：文件 / 机构 / 年份 */
  source: string
}

/** 装配后的运行时形态：common + 当前专业，页面只认这个 */
export interface RuntimePack {
  major: string
  /** 来自 majors/<id>/meta.json，封面与图鉴直接显示 */
  name: string
  tagline: string
  stats: StatDef[]
  milestones: Milestone[]
  actions: ActionConfig[]
  events: EventConfig[]
  endings: EndingConfig[]
  courses: CourseRow[]
  glossary: Record<string, string>
  /** 科普卡，按 id 索引；common 与专业包合并，同 id 专业包覆盖 common */
  cards: Record<string, ScienceCard>
  /** 开局限选用的行李池（common/items.json） */
  items: ItemDef[]
}

export interface StatDef {
  key: StatKey
  label: string
  init: number
  min: number
  max: number
  /** 给玩家看的一句话解释 */
  hint?: string
}

/** 一局游戏的全部真相。存「输入序列」而不是只存结果，见 platform/storage.ts */
export interface GameState {
  schemaVersion: number
  major: string
  seed: string
  turn: number
  /**
   * @deprecated ADR 0014 删掉主线层后**已无语义**，不再约束任何东西。
   * 字段保留只为兼容旧存档（`storage.ts` 的 `isGameState()` 会校验 `ap >= 1`）。
   * 新增功能不要再读它。
   */
  ap: number
  stats: Record<StatKey, number>
  /** 计数型 Flag，不是布尔 */
  flags: Record<string, number>
  items: string[]
  /** 本局已发生的事件 id，用于去重 */
  firedIds: string[]
  /** 每条剧情线的当前步数，0 表示还没开始 */
  lineStep: Record<string, number>
  /** 距上次主线事件的回合数，供保底用 */
  turnsSinceMain: number
  /** 透支次数，用于「熬夜进医院」结局 */
  overtimeCount: number
  /** 每回合的行动与选择记录，可直接回放 */
  log: TurnLog[]
}

export interface TurnLog {
  turn: number
  actions: string[]
  eventId?: string
  optionIndex?: number
}
