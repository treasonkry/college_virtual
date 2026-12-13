/**
 * 统一检定。所有「成功率」都走这里，禁止在业务里各写一套。
 * p = clamp(0.05, 0.95, BASE - difficulty/100 + (stat - 50) * SLOPE + tierMod + extra)
 *
 * 为什么 difficulty 要除以 100：配置里写的是 40 / 50 / 55 这种百分制分值，
 * 直接当 0~1 的小数用会让所有检定恒为 5%。这里统一按百分制解释。
 *
 * 系数全部为「建议值·待标定」，M5 由万局模拟反向定稿。
 * extra 是留给 flagMod 的通道：不在这里发明「flag → 加成」的映射，由调用方决定传什么。
 */
import type { GameState, StatKey } from './types'
import type { Rng } from './rng'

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

/** 只算概率，不掷骰。UI 需要展示「本次成功率」时用它 */
export function checkProbability(s: GameState, i: CheckInput): number {
  const raw =
    BASE - i.difficulty / 100 + (s.stats[i.stat] - 50) * SLOPE + energyTierMod(s.stats.energy) + (i.extra ?? 0)
  if (raw < MIN_P) return MIN_P
  if (raw > MAX_P) return MAX_P
  return raw
}

/** 掷骰。同一回合的多次检定必须传不同的 rng（resolve 用 slot = 1 + 行动下标） */
export function rollCheck(s: GameState, i: CheckInput, rng: Rng): CheckResult {
  const p = checkProbability(s, i)
  return { pass: rng() < p, p }
}
