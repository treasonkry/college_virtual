/**
 * 统一检定。所有「成功率」都走这里，禁止在业务里各写一套。
 * p = clamp(0.05, 0.95, BASE - difficulty/100 + (stat - 50) * SLOPE + tierMod + extra)
 *
 * 为什么 difficulty 要除以 100：配置里写的是 40 / 50 / 55 这种百分制分值，
 * 直接当 0~1 的小数用会让所有检定恒为 5%。这里统一按百分制解释。
 *
 * 系数全部为「建议值·待标定」，M5 由万局模拟反向定稿。
 * extra 是留给 flagMod 的通道：不在这里发明「flag → 加成」的映射，由调用方决定传什么。
 *
 * 读不到合法属性值时抛错（见 statValue）：NaN 会一路流到玩家看到的「成功率 NaN%」。
 */
import type { CheckTier, GameState, StatKey } from './types'
import type { Rng } from './rng'
import { weightedIndex } from './rng'

/** 基础成功率（属性 50、难度 0 时的起点） */
const BASE = 0.9
/** 属性每偏离 50 一点带来的成功率增量 */
const SLOPE = 0.008
/** 成功率上下限：再强也不保证成功，再弱也留一线 */
const MIN_P = 0.05
const MAX_P = 0.95

export interface CheckInput {
  stat: StatKey
  /** 百分制难度，与 actions.json 的 check.difficulty 同一量纲 */
  difficulty: number
  /** 额外的成功率修正，正负都行；flagMod 走这里 */
  extra?: number
}

export interface CheckResult {
  pass: boolean
  p: number
}

/** 精力四档对检定的修正（ADR 0003 #2：只乘收益、扣检定，不限制行动次数） */
export function energyTierMod(energy: number): number {
  if (energy >= 70) return 0.05
  if (energy >= 40) return 0
  if (energy >= 20) return -0.05
  return -0.1
}

/**
 * 读一个属性值，并保证它是有效数字。
 *
 * 为什么必须抛错而不是让 NaN 流下去：`s.stats['bogus']` 是 `undefined`，
 * `(undefined - 50) * SLOPE` 得 NaN，clamp 比较全为 false，最终 `resolve.ts`
 * 会把「成功率 NaN%」直接拼进玩家看到的文案。这与 `condition.ts`
 * 「未知条件必须抛错，不能静默返回 false」是同一条约定：配置或存档错了，
 * 要在第一次跑到时立刻炸出来，而不是让游戏带着坏数据继续跑。
 */
function statValue(s: GameState, key: StatKey): number {
  const v = s.stats[key]
  if (typeof v !== 'number' || !Number.isFinite(v)) {
    throw new Error(`检定读取的属性 ${key} 不是有效数值（${String(v)}）`)
  }
  return v
}

/** 只算概率，不掷骰。UI 需要展示「本次成功率」时用它 */
export function checkProbability(s: GameState, i: CheckInput): number {
  const raw =
    BASE -
    i.difficulty / 100 +
    (statValue(s, i.stat) - 50) * SLOPE +
    energyTierMod(statValue(s, 'energy')) +
    (i.extra ?? 0)
  if (raw < MIN_P) return MIN_P
  if (raw > MAX_P) return MAX_P
  return raw
}

/** 掷骰。同一回合的多次检定必须传不同的 rng（resolve 用 slot = 1 + 行动下标） */
export function rollCheck(s: GameState, i: CheckInput, rng: Rng): CheckResult {
  const p = checkProbability(s, i)
  return { pass: rng() < p, p }
}

/* ------------------------------------------------------------------
 * 分档检定（竞赛 / 评奖）
 *
 * 与上面的 rollCheck 并列，不是替代：成败二元仍用 rollCheck，
 * 「拿了什么奖」用 rollTiers。两者共用 statValue / energyTierMod，
 * 保证「同一个人在同一状态下，属性读数一致」。
 * ------------------------------------------------------------------ */

export interface TierInput {
  stat: StatKey
  tiers: CheckTier[]
}

/** 每档的实际概率（已归一化）。UI 直接展示这个，不要在前端再算一遍。 */
export interface TierChance {
  label: string
  chance: number
}

/**
 * 算各档概率，不掷骰。
 *
 * 权重 = baseChance + (属性 - 50) × perStat，负值截断为 0（不能有负概率）。
 * **不乘精力档位修正**：精力影响的是「发挥」，在分档里已经通过属性差体现，
 * 再乘一次会让低精力玩家的概率分布塌缩得过于极端（实测过，全部挤到「未获奖」）。
 * 这是刻意的取舍，不是遗漏。
 */
export function tierChances(s: GameState, i: TierInput): TierChance[] {
  const stat = statValue(s, i.stat)
  const weights = i.tiers.map((t) => Math.max(0, t.baseChance + (stat - 50) * (t.perStat ?? 0)))
  const total = weights.reduce((a, b) => a + b, 0)
  return i.tiers.map((t, idx) => ({
    label: t.label,
    chance: total > 0 ? weights[idx] / total : 1 / i.tiers.length,
  }))
}

export interface TierResult {
  /** 命中的档位下标 */
  index: number
  /** 该档位 */
  tier: CheckTier
  /** 各档概率，调用方拿去做日志或文案 */
  chances: TierChance[]
}

/** 掷档。权重全为 0 时退化为等概率（与 weightedIndex 的兜底一致）。 */
export function rollTiers(s: GameState, i: TierInput, rng: Rng): TierResult {
  const chances = tierChances(s, i)
  const weights = chances.map((c) => c.chance)
  const index = weightedIndex(weights, rng)
  return { index, tier: i.tiers[index], chances }
}
