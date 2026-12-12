/**
 * 领域类型 —— 双端共用，不依赖任何框架、DOM 或小程序 API。
 * 这里是所有 JSON 配置的「形状真相」，改它等于改契约：先跟队友对齐再动。
 * 与 docs/adr/0002 配套，三条边界（六维固定 / 16 回合固定 / 无插件系统）见该文件。
 */

/** 六维属性固定，专业只能改叫法与阈值，不允许新增（新增会让结局判定、UI、平衡全部重做） */
export type StatKey = 'gpa' | 'energy' | 'money' | 'engineering' | 'research' | 'social'

/** 回合类型：学期 / 寒假 / 暑假。决定事件池——寒假不该抽到「宿舍深夜被室友吵」 */
export type TermType = 'term' | 'winter' | 'summer'

/** 16 回合里的一格 */
export interface Milestone {
  turn: number
  grade: 1 | 2 | 3 | 4
  term: TermType
  label: string
  /** 该回合必须有事件接住的节点说明，校验器据此检查 gateTurn 有没有人认领 */
  gate?: string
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
  | { item: string }
  | { turn: [number, number] }

export interface Option {
  text: string
  /** 数值增减，正负都行；单位随后续数值标定统一 */
  effects?: Partial<Record<StatKey, number>>
  /** 需要持有某道具才能选，没有则该项置灰 */
  requireItem?: string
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
  repeatable?: boolean
  cooldown?: number
  /** 共享事件用于排除某些专业，如 ['is'] 表示信安不该抽到 ACM 集训 */
  excludeMajors?: string[]
  condition?: Condition
  options: Option[]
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
  /** 需要检定的行动（竞赛 / 实习 / 保研），成功率由引擎的 check() 算 */
  check?: {
    stat: StatKey
    difficulty: number
    onSuccess?: Partial<Record<StatKey, number>>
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
  /** 判定顺序：数字大的先判；专业专属统一高于通用 */
  priority: number
  condition: Condition
  /** 结局页科普卡 id（科普卡内容必须可溯源） */
  cardId?: string
}

/** 一个专业的 16 行课程表，第 i 行对应第 i 回合 */
export interface CourseRow {
  turn: number
  courses: string[]
}

/** 装配后的运行时形态：common + 当前专业，页面只认这个 */
export interface RuntimePack {
  major: string
  stats: StatDef[]
  milestones: Milestone[]
  actions: ActionConfig[]
  events: EventConfig[]
  endings: EndingConfig[]
  courses: CourseRow[]
  glossary: Record<string, string>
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
