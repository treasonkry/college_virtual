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

/** 记录里的值必须全是有限数字。flags 值退化成字符串会让 `{ flag, min }` 条件静默失效 */
function isNumberRecord(v: unknown): v is Record<string, number> {
  return isRecord(v) && Object.values(v).every((x) => typeof x === 'number' && Number.isFinite(x))
}

/** 字符串数组：items / firedIds / log[].actions 都是 id 列表，混进数字会让 includes 永远失配 */
function isStringArray(v: unknown): v is string[] {
  return Array.isArray(v) && v.every((x) => typeof x === 'string')
}

/**
 * 轻量形状守卫：只验「能不能安全续玩」，不做完整 zod 校验（zod 不进包）。
 *
 * 为什么要逐元素验而不是只验 `Array.isArray` / `isRecord`：
 * 存档是玩家设备上可被改写的 JSON，类型对的容器装错类型会让游戏静默算错，
 * 比直接崩溃更难查。两个真实踩过的例子：
 * - `ap: 0` 能通过旧的 `typeof v.ap === 'number'`，进游戏第一次点行动就抛
 *   「一回合最多 0 个行动，收到 1 个」。
 * - `flags: { roommate_bro: 'x' }` 能通过 `isRecord`，`{ flag, min }` 判定恒假，结局判不出来。
 */
function isGameState(v: unknown): v is GameState {
  if (!isRecord(v)) return false
  if (typeof v.major !== 'string' || typeof v.seed !== 'string') return false
  // 回合与行动点必须是正整数：0 / 小数 / NaN 都会让 runTurn 直接抛错或行为不可预测
  if (!Number.isInteger(v.turn) || v.turn < 1) return false
  if (!Number.isInteger(v.ap) || v.ap < 1) return false
  // 六维必须齐全且都是有限数字：缺一个会让 addStat 抛「属性 x 不在 stats 定义里」
  if (!isNumberRecord(v.stats) || !STAT_KEYS.every((k) => typeof v.stats[k] === 'number')) return false
  if (!isNumberRecord(v.flags) || !isNumberRecord(v.lineStep)) return false
  if (!isStringArray(v.items) || !isStringArray(v.firedIds)) return false
  // log 只验续玩必需字段（turn + actions）：eventId / optionIndex 是可选，保持宽松
  if (
    !Array.isArray(v.log) ||
    !v.log.every((l) => isRecord(l) && Number.isInteger(l.turn) && isStringArray(l.actions))
  ) {
    return false
  }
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

/* ------------------------------------------------------------------
 * 结局收集（结果记录）
 * 与存档分开存：清档只该清「这一局」，不该把玩家收集到的结局一起抹掉。
 * ------------------------------------------------------------------ */

const UNLOCK_KEY = 'college_virtual:unlocked'

/** 记一个已解锁的结局。重复解锁是幂等的，不产生顺序变化。 */
export function unlockEnding(id: string): void {
  if (!id) return
  try {
    const list = getUnlockedEndings()
    if (list.includes(id)) return
    list.push(id)
    uni.setStorageSync(UNLOCK_KEY, list)
  } catch (e) {
    console.warn('[storage] 记录结局失败', e)
  }
}

/** 已解锁的结局 id 列表。读不出来当空列表，不让收集页因此打不开。 */
export function getUnlockedEndings(): string[] {
  try {
    const raw = uni.getStorageSync(UNLOCK_KEY)
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : []
  } catch (e) {
    console.warn('[storage] 读结局记录失败，按空列表处理', e)
    return []
  }
}

export function clearUnlockedEndings(): void {
  try {
    uni.removeStorageSync(UNLOCK_KEY)
  } catch (e) {
    console.warn('[storage] 清空结局记录失败', e)
  }
}
