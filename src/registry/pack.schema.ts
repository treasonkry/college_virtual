import { z } from 'zod'

/**
 * 所有配置文件的结构校验 —— 唯一真相。
 * 设计取舍：zod 只用于「工具侧」（tools/validate.ts 与 CI），**不进小程序包**。
 * 理由：内容是编译期就打进包里的静态 JSON，构建时校验过就够；
 * 运行时再引 zod 只会白占几十 KB 主包体积（主包只有 2MB）。
 */

const statKey = z.enum(['gpa', 'energy', 'money', 'engineering', 'research', 'social'])
const termType = z.enum(['term', 'winter', 'summer'])

/** 条件表达式，递归嵌套 */
export const ConditionSchema: z.ZodTypeAny = z.lazy(() =>
  z.union([
    z.object({ all: z.array(ConditionSchema) }),
    z.object({ any: z.array(ConditionSchema) }),
    z.object({ not: ConditionSchema }),
    z.object({ stat: statKey, op: z.enum(['>=', '<=', '>', '<']), value: z.number() }),
    z.object({ flag: z.string(), min: z.number().optional() }),
    z.object({ overtime: z.object({ min: z.number().optional() }) }),
    z.object({ item: z.string() }),
    z.object({ turn: z.tuple([z.number(), z.number()]) }),
  ])
)

export const OptionSchema = z.object({
  text: z.string().min(1),
  effects: z.record(statKey, z.number()).optional(),
  requireItem: z.string().optional(),
  condition: ConditionSchema.optional(),
  addFlags: z.record(z.string(), z.number()).optional(),
  lineAction: z.enum(['advance', 'close']).optional(),
  feedback: z.string().min(1),
})

export const EventSchema = z
  .object({
    id: z.string().min(1),
    title: z.string().min(1),
    description: z.string().min(1),
    line: z.string().optional(),
    step: z.number().int().positive().optional(),
    gateTurn: z.number().int().min(1).max(15).optional(),
    termType: termType.optional(),
    turnRange: z.tuple([z.number().int(), z.number().int()]),
    priority: z.enum(['main', 'flavor']),
    weight: z.number().positive(),
    weightFlag: z
      .object({
        flag: z.string().min(1),
        mult: z.number().positive(),
      })
      .optional(),
    repeatable: z.boolean().optional(),
    cooldown: z.number().int().min(0).optional(),
    excludeMajors: z.array(z.string()).optional(),
    condition: ConditionSchema.optional(),
    options: z.array(OptionSchema).min(2),
  })
  .superRefine((e, ctx) => {
    if (e.line && !e.step) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: '声明了 line 就必须有 step', path: ['step'] })
    }
    if (e.turnRange[0] > e.turnRange[1]) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'turnRange 起点大于终点', path: ['turnRange'] })
    }
  })

const StatRecord = z.record(statKey, z.number())

/** 分档检定的一档（竞赛 / 评奖）。见 engine/types.ts 的 CheckTier 说明。 */
export const CheckTierSchema = z.object({
  label: z.string().min(1),
  baseChance: z.number().min(0),
  perStat: z.number().optional(),
  effects: StatRecord.optional(),
  addFlags: z.record(z.string(), z.number()).optional(),
  money: z.number().optional(),
})

/**
 * 检定。两种形态二选一：
 * - difficulty + onSuccess：成败二元
 * - tiers：分档结果（>= 2 档）
 * 都没给会在 superRefine 里报错——静默允许会让行动点了没反应。
 */
export const CheckSchema = z
  .object({
    stat: statKey,
    difficulty: z.number().optional(),
    onSuccess: StatRecord.optional(),
    addFlags: z.record(z.string(), z.number()).optional(),
    tiers: z.array(CheckTierSchema).min(2).optional(),
  })
  .superRefine((c, ctx) => {
    const hasTiers = Array.isArray(c.tiers) && c.tiers.length > 0
    if (!hasTiers && typeof c.difficulty !== 'number') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'check 必须提供 difficulty（成败二元）或 tiers（分档）之一',
        path: ['difficulty'],
      })
    }
  })

export const ActionSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  energy: z.number(),
  money: z.number().optional(),
  unlockTurn: z.number().int().min(1).max(15),
  unlockCondition: ConditionSchema.optional(),
  effects: StatRecord.optional(),
  /** 假期也能用（ADR 0018）。只有求生类行动该打开 */
  vacationOk: z.boolean().optional(),
  check: CheckSchema.optional(),
  addFlags: z.record(z.string(), z.number()).optional(),
  tags: z.array(z.string()).optional(),
})

export const EndingSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  major: z.string().optional(),
  abnormal: z.boolean().optional(),
  /** 兜底结局：判定层级压在所有具体结局之下，恒真条件必须标它 */
  fallback: z.boolean().optional(),
  priority: z.number(),
  condition: ConditionSchema,
  cardId: z.string().optional(),
})

export const MetaSchema = z.object({
  schemaVersion: z.literal(1),
  id: z.string().min(1),
  name: z.string().min(1),
  tagline: z.string().min(1),
  description: z.string().optional(),
  statsLabelOverride: z.record(statKey, z.string()).optional(),
})

export const CoursesSchema = z.object({
  schemaVersion: z.literal(1),
  rows: z.array(z.object({ turn: z.number().int().min(1).max(15), courses: z.array(z.string()) })),
})

export const GlossarySchema = z.object({
  schemaVersion: z.literal(1),
  map: z.record(z.string(), z.string()),
})

export const StatsFileSchema = z.object({
  schemaVersion: z.literal(1),
  items: z.array(
    z.object({
      key: statKey,
      label: z.string(),
      init: z.number(),
      min: z.number(),
      max: z.number(),
      hint: z.string().optional(),
    })
  ),
})

export const MilestonesSchema = z.object({
  schemaVersion: z.literal(1),
  turns: z.array(
    z.object({
      turn: z.number().int().min(1).max(15),
      grade: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
      term: termType,
      label: z.string(),
      gate: z.string().optional(),
      /** 这一回合家里给的生活费（正数），由 endTurn 加进 money */
      allowance: z.number().optional(),
    })
  ),
})

export const ActionsFileSchema = z.object({ schemaVersion: z.literal(1), actions: z.array(ActionSchema) })
export const EventsFileSchema = z.object({ schemaVersion: z.literal(1), events: z.array(EventSchema) })
export const EndingsFileSchema = z.object({ schemaVersion: z.literal(1), endings: z.array(EndingSchema) })

/**
 * 科普卡。`source` 必填且不能为空 —— 这是「内容必须可溯源」在结构层的兜底，
 * 卡里查不到出处的数字一律不写，改写成「各校差异大」。
 */
export const CardSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  body: z.string().min(1),
  misconception: z.string().min(1).optional(),
  source: z.string().min(1),
})

export const CardsFileSchema = z.object({ schemaVersion: z.literal(1), cards: z.array(CardSchema) })

/**
 * 开局限选用的行李。内部字段名沿用 items，玩家可见文案统一叫「行李」。
 * `kind` 只用于打包页分组，引擎不读它。
 */
export const ItemSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  hint: z.string().min(1),
  kind: z.enum(['tool', 'supply', 'fun']),
})

export const ItemsFileSchema = z.object({ schemaVersion: z.literal(1), items: z.array(ItemSchema) })

/** 一个专业包的完整形态（六份 JSON 合并后） */
export const PackSchema = z.object({
  meta: MetaSchema,
  courses: CoursesSchema,
  actions: ActionsFileSchema,
  events: EventsFileSchema,
  endings: EndingsFileSchema,
  glossary: GlossarySchema,
})
