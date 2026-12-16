/**
 * 展示推导：把配置里的数值翻译成玩家能看懂的文案。
 * 纯函数，不依赖 vue / uni / DOM —— 组件与页面都能引，也方便单独验证。
 *
 * 为什么单独抽一个文件：同样的推导在行动面板、选项卡、精力仪表三处都要用。
 * 各写一份的话，一旦「倍率是否参与计算」出现分歧，玩家看到的数字就会互相矛盾。
 *
 * 数值口径必须与 engine/resolve.ts 的 applyEffects 保持一致：
 * - energy / money 不乘精力倍率，其余属性乘倍率
 * - 写入时量化到 0.01（STAT_PRECISION）
 * 这里是「预告」，不是结算；真值仍以引擎为准。
 */
import type { ActionConfig, GameState, ItemDef, StatDef, StatKey } from '../engine/types'
import { checkProbability, tierChances } from '../engine/check'

/** 与 resolve.ts 的 STAT_PRECISION 一致，只用于消掉浮点脏值 */
const PRECISION = 100

function quantize(v: number): number {
  return Math.round(v * PRECISION) / PRECISION
}

/** 只有这两维不受精力档位影响（见 resolve.ts 的 applyEffects） */
const UNSCALED: ReadonlySet<StatKey> = new Set<StatKey>(['energy', 'money'])

/**
 * 紧凑标签用短名。
 * 专业包的 `statsLabelOverride` 只改 StatBar 上的完整叫法（如「实践工程力」），
 * 卡片里放不下五六个字，所以这里用固定短名。若将来某专业要改短名，
 * 应新增配置字段而不是在代码里按专业分支。
 */
const SHORT_LABELS: Record<StatKey, string> = {
  gpa: '学业',
  energy: '精力',
  money: '金钱',
  engineering: '工程',
  research: '科研',
  social: '社交',
}

export function shortLabel(key: StatKey): string {
  return SHORT_LABELS[key]
}

/** 正负号：0 不显示符号，避免出现「+0」 */
export function signed(v: number): string {
  const n = quantize(v)
  if (n === 0) return '0'
  return n > 0 ? `+${n}` : `${n}`
}

export interface GainItem {
  key: StatKey
  label: string
  /** 配置里的基准值 */
  raw: number
  /** 乘过精力倍率后的实际值；非成长属性与 raw 相同 */
  actual: number
  /** 是否被倍率改写过（用来决定是否展示「基准 → 实际」） */
  scaled: boolean
}

/**
 * 计算一个行动的实际收益。
 * 检定行动拆成两块：必定发生的（行动级 effects / money）与「成功才发生」的。
 */
export interface ActionGainView {
  /** 不需要检定就一定拿到的收益 */
  guaranteed: GainItem[]
  /** 检定成功才拿到的收益；无检定为空数组 */
  onSuccess: GainItem[]
  /** 本次行动的成功率（0~1）；无检定、或走分档（tiers）时为 null */
  chance: number | null
  /**
   * 分档结果（竞赛 / 评奖）。chance 已归一化，直接展示即可。
   * 与 chance 互斥：走 tiers 时 chance 一定是 null，避免 UI 两套口径并存。
   */
  tiers?: { label: string; chance: number }[]
}

function toItems(
  effects: Partial<Record<StatKey, number>> | undefined,
  multiplier: number,
  state?: GameState,
  statDefs?: StatDef[]
): GainItem[] {
  if (!effects) return []
  const out: GainItem[] = []
  for (const key of Object.keys(effects) as StatKey[]) {
    const raw = effects[key]
    if (typeof raw !== 'number' || raw === 0) continue
    const scaled = !UNSCALED.has(key) && multiplier !== 1
    let actual = quantize(scaled ? raw * multiplier : raw)
    const afterScale = actual

    // 撞上限/下限时引擎的 clamp 会吃掉一部分增量，预告必须跟着收敛。
    // 例：工程力 99 时点 coding（+8），引擎实际只加 1，卡片不能还写 +8；已满则应为 0。
    // 无 statDefs 时（纯函数单测场景）跳过这一步，退化为不 clamp。
    let clamped = false
    const def = statDefs?.find((d) => d.key === key)
    if (def && state) {
      const before = state.stats[key]
      const after = Math.min(def.max, Math.max(def.min, quantize(before + actual)))
      actual = quantize(after - before)
      clamped = actual !== afterScale
    }

    // 只有「被倍率压到 0」才回退显示基准值——那是精度问题，退回能让玩家知道有这个收益。
    // 「被上限压到 0」是真的一点也拿不到，必须如实显示 0，否则玩家点下去会以为被骗。
    let showScaled = scaled
    if (actual === 0 && !clamped && raw !== 0) {
      actual = raw
      showScaled = false
    }
    out.push({ key, label: shortLabel(key), raw, actual, scaled: showScaled })
  }
  return out
}

export function actionGains(
  action: ActionConfig,
  state: GameState,
  multiplier: number,
  statDefs?: StatDef[]
): ActionGainView {
  const guaranteed = toItems(action.effects, multiplier, state, statDefs)

  // 行动级的 money 是单独字段，不进 effects
  if (typeof action.money === 'number' && action.money !== 0) {
    guaranteed.push({
      key: 'money',
      label: shortLabel('money'),
      raw: action.money,
      actual: action.money,
      scaled: false,
    })
  }

  if (!action.check) return { guaranteed, onSuccess: [], chance: null }

  // 分档检定（竞赛/评奖）：不比「成不成」，比「拿了什么奖」。
  // 走这条路时 chance 必须为 null —— 否则卡片上会同时出现「成功率 60%」和一排档位概率，
  // 两套口径会互相矛盾。
  if (action.check.tiers && action.check.tiers.length > 0) {
    return {
      guaranteed,
      onSuccess: [],
      chance: null,
      tiers: tierChances(state, { stat: action.check.stat, tiers: action.check.tiers }).map((t) => ({
        label: t.label,
        chance: t.chance,
      })),
    }
  }

  return {
    guaranteed,
    onSuccess: toItems(action.check.onSuccess, multiplier, state, statDefs),
    chance: checkProbability(state, {
      stat: action.check.stat,
      difficulty: action.check.difficulty ?? 50,
    }),
  }
}

/** 一行「工程 +8」或「工程 +8 → 实际 +7」 */
export function gainText(item: GainItem): string {
  const head = `${item.label} ${signed(item.actual)}`
  if (!item.scaled) return head
  return `${head}（基准 ${signed(item.raw)}）`
}

export interface OptionTag {
  text: string
  /** up = 该维度增加，down = 减少；用于配色，不代表好坏 */
  dir: 'up' | 'down'
  key: StatKey
}

/**
 * 选项的倾向标签：只给方向、不给数字，保留「不确定后果」的乐趣。
 * 成长属性优先，其次精力/金钱，最多 3 个，避免卡片被标签淹没。
 */
const TAG_ORDER: StatKey[] = ['engineering', 'research', 'social', 'gpa', 'energy', 'money']
const MAX_TAGS = 3

export function effectTags(effects: Partial<Record<StatKey, number>> | undefined): OptionTag[] {
  if (!effects) return []
  const tags: OptionTag[] = []
  for (const key of TAG_ORDER) {
    const v = effects[key]
    if (typeof v !== 'number' || quantize(v) === 0) continue
    tags.push({ key, text: `${shortLabel(key)} ${v > 0 ? '↑' : '↓'}`, dir: v > 0 ? 'up' : 'down' })
    if (tags.length >= MAX_TAGS) break
  }
  return tags
}

/** 行李名；找不到时退回 id，绝不显示空白（玩家会以为是显示 bug） */
export function itemName(id: string, items: ItemDef[]): string {
  return items.find((i) => i.id === id)?.name ?? id
}
