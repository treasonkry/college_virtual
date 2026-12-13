/**
 * 存储封装：uni.setStorageSync 统一两端，带 schemaVersion 与迁移函数。
 * 存档存「输入序列」（种子 + 每回合的行动与选项），改数值后老存档仍可回放。
 *
 * 原则：读档失败一律返回 null，由调用方降级为开新局 —— 绝不因为一份坏存档让应用打不开。
 */
import type { GameState, StatKey } from '../engine/types'

const SAVE_KEY = 'college_virtual:save'

/** 结构变更时 +1，并在 migrate() 里补迁移；只调数值不需要动它 */
export const SAVE_SCHEMA_VERSION = 1

const STAT_KEYS: StatKey[] = ['gpa', 'energy', 'money', 'engineering', 'research', 'social']

interface SaveEnvelope {
  schemaVersion: number
  state: unknown
}

function isRecord(v: unknown): v is Record<string, any> {
  return typeof v === 'object' && v !== null
}

/** 轻量形状守卫：只验「能不能安全续玩」，不做完整 zod 校验（zod 不进包） */
function isGameState(v: unknown): v is GameState {
  if (!isRecord(v)) return false
  if (typeof v.major !== 'string' || typeof v.seed !== 'string') return false
  if (typeof v.turn !== 'number' || typeof v.ap !== 'number') return false
  if (!isRecord(v.stats) || !STAT_KEYS.every((k) => typeof v.stats[k] === 'number')) return false
  if (!isRecord(v.flags) || !isRecord(v.lineStep)) return false
  if (!Array.isArray(v.items) || !Array.isArray(v.firedIds) || !Array.isArray(v.log)) return false
  if (typeof v.turnsSinceMain !== 'number' || typeof v.overtimeCount !== 'number') return false
  return true
}

/**
 * 版本迁移骨架。
 * 数值调整不影响老存档（存的是输入序列）；只有 GameState 结构变更才需要在这里补迁移，
 * 例如 ADR 0003 #5 给 flag 加 untilTurn 时。
 */
function migrate(envelope: SaveEnvelope): GameState | null {
  if (envelope.schemaVersion !== SAVE_SCHEMA_VERSION) {
    console.warn(`[storage] 存档版本 ${envelope.schemaVersion} 与当前 ${SAVE_SCHEMA_VERSION} 不一致，丢弃`)
    return null
  }
  return isGameState(envelope.state) ? envelope.state : null
}

export function saveState(s: GameState): boolean {
  try {
    const envelope: SaveEnvelope = { schemaVersion: SAVE_SCHEMA_VERSION, state: s }
    uni.setStorageSync(SAVE_KEY, envelope)
    return true
  } catch (e) {
    console.warn('[storage] 存档失败', e)
    return false
  }
}

/** 读档。任何异常 / 版本不符 / 结构损坏都返回 null */
export function loadState(): GameState | null {
  try {
    const raw = uni.getStorageSync(SAVE_KEY)
    if (!isRecord(raw)) return null
    return migrate(raw as unknown as SaveEnvelope)
  } catch (e) {
    console.warn('[storage] 读档失败，降级为开新局', e)
    return null
  }
}

export function hasSave(): boolean {
  try {
    return isRecord(uni.getStorageSync(SAVE_KEY))
  } catch {
    return false
  }
}

export function clearState(): void {
  try {
    uni.removeStorageSync(SAVE_KEY)
  } catch (e) {
    console.warn('[storage] 清档失败', e)
  }
}
