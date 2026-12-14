/**
 * 事件抽样六步流水线（完整设计见 docs/adr/0003 #6）：
 * 1 过滤（回合区间 / 假期类型 / 条件 / 未抽过 / 冷却）
 * 2 剧情线硬锁定（step+1 在池中则直接返回）
 * 3 节点闸门（gateTurn）
 * 4 主线保底（连续 2 回合没有主线事件则强制）
 * 5 加权轮盘（情境修正 ×1.3 / ×1.2 / ×0.6）
 * 6 兜底（可重复日常 → 空白事件，绝不返回 null）
 *
 * 本文件不判断 termType（学期 / 寒假 / 暑假）：GameState 没有 term 字段，
 * 需要里程碑表，由调用方先用 pack.milestones 筛一遍再传进来。
 */
import type { EventConfig, GameState, StatKey } from './types'
import type { Rng } from './rng'
import { weightedIndex } from './rng'
import { evalCond } from './condition'

/** 连续多少回合没有主线事件就强制保底（ADR 0003 #6 第 4 步） */
const MAIN_GUARANTEE_TURNS = 2

/**
 * 情境修正只在这三个成长属性上做。
 * 不把 money / energy / gpa 纳入比较：量纲不同，余额 2000 会永远当「最高属性」，
 * 最高/最低就没有意义了。
 */
const THEME_STATS: StatKey[] = ['engineering', 'research', 'social']

/* ------------------------------------------------------------------
 * 第 1 步：过滤
 * ------------------------------------------------------------------ */

/** 从 log 反查某事件上次触发的回合；没触发过返回 null。
 *  用 log 推导而不是给 GameState 加字段：加字段属于 #5 Flag 时效的契约变更，未定稿前不动。 */
function lastFiredTurn(s: GameState, id: string): number | null {
  for (let i = s.log.length - 1; i >= 0; i--) {
    if (s.log[i].eventId === id) return s.log[i].turn
  }
  return null
}

export function filterEvents(s: GameState, pool: EventConfig[]): EventConfig[] {
  return pool.filter((e) => {
    if (s.turn < e.turnRange[0] || s.turn > e.turnRange[1]) return false
    // 线被玩家主动关掉就不再演后续幕（-1 见 resolveOption）。
    // 例外只留给节点事件本身：校方宣讲、期末考这类「这一回合必须发生的事」，
    // 不属某条剧情线的私产，玩家关不掉。剧情线的第 2 幕起一律不带 gateTurn，
    // 所以关线一定是真的关（历史上 dorm_step2 带 gateTurn，导致 close 是假选择）。
    if (e.line && s.lineStep[e.line] === -1 && typeof e.gateTurn !== 'number') return false
    // 非可重复事件一局只出一次
    if (!e.repeatable && s.firedIds.includes(e.id)) return false
    // 可重复事件按冷却间隔限制；没写 cooldown 视为无冷却
    if (e.repeatable && typeof e.cooldown === 'number' && e.cooldown > 0) {
      const last = lastFiredTurn(s, e.id)
      if (last !== null && s.turn - last <= e.cooldown) return false
    }
    if (!evalCond(e.condition, s)) return false
    return true
  })
}

/* ------------------------------------------------------------------
 * 第 5 步的情境修正
 * ------------------------------------------------------------------ */

/** 事件主题 = 选项里正向收益合计最大的成长属性；没有成长收益返回 null */
function themeOf(e: EventConfig): StatKey | null {
  const sum: Partial<Record<StatKey, number>> = {}
  for (const o of e.options) {
    if (!o.effects) continue
    for (const k of THEME_STATS) {
      const v = o.effects[k]
      if (typeof v === 'number' && v > 0) sum[k] = (sum[k] ?? 0) + v
    }
  }
  let best: StatKey | null = null
  let bestValue = 0
  for (const k of THEME_STATS) {
    const v = sum[k] ?? 0
    if (v > bestValue) {
      best = k
      bestValue = v
    }
  }
  return best
}

function extremeStats(s: GameState): { high: StatKey; low: StatKey } {
  let high = THEME_STATS[0]
  let low = THEME_STATS[0]
  for (const k of THEME_STATS) {
    if (s.stats[k] > s.stats[high]) high = k
    if (s.stats[k] < s.stats[low]) low = k
  }
  return { high, low }
}

/** 最近 2 回合出过的事件主题。事件不在当前池里（换了学期 / 假期）时无法判定，直接跳过。 */
function recentThemes(s: GameState, pool: EventConfig[]): StatKey[] {
  const out: StatKey[] = []
  for (const entry of s.log.slice(-MAIN_GUARANTEE_TURNS)) {
    if (!entry.eventId) continue
    const e = pool.find((x) => x.id === entry.eventId)
    if (!e) continue
    const theme = themeOf(e)
    if (theme) out.push(theme)
  }
  return out
}

/** 把「最高 / 最低属性」与「同主题近 2 回合」折算成权重系数 */
function contextWeight(e: EventConfig, s: GameState, pool: EventConfig[]): number {
  const theme = themeOf(e)
  if (!theme) return 1
  let w = 1
  const { high, low } = extremeStats(s)
  if (theme === high) w *= 1.3
  if (theme === low) w *= 1.2
  // EventConfig 暂无 tags 字段，用事件主题近似「同 tag」
  if (recentThemes(s, pool).includes(theme)) w *= 0.6
  return w
}

function pickWeighted(cands: EventConfig[], s: GameState, pool: EventConfig[], rng: Rng): EventConfig {
  const weights = cands.map((e) => e.weight * contextWeight(e, s, pool))
  return cands[weightedIndex(weights, rng)]
}

/* ------------------------------------------------------------------
 * 第 6 步：兜底
 * ------------------------------------------------------------------ */

/**
 * 候选池为空时的空白事件。走到这里说明该回合确实没有可用内容
 * （典型情况：假期回合还没填事件），但要保证 16 回合一定走得完。
 */
export const FALLBACK_EVENT: EventConfig = {
  id: 'fallback_blank',
  title: '平常的一周',
  description: '没有什么特别的事发生，日子按部就班地过去了。',
  turnRange: [1, 16],
  priority: 'flavor',
  weight: 1,
  repeatable: true,
  options: [
    { text: '按自己的节奏过', feedback: '时间照常向前。' },
    { text: '早点睡', feedback: '精神好了一点。', effects: { energy: 5 } },
  ],
}

/* ------------------------------------------------------------------
 * 抽样入口
 * ------------------------------------------------------------------ */

/**
 * 本回合的主事件。顺序：节点闸门 → 剧情线硬锁 → 主线保底 → 加权轮盘。
 *
 * 闸门排在线锁之前：闸门是「这一回合必须发生的事」，结构上不可让；线锁只是
 * 「下一幕该演了」，没演可以等下一回合。反过来放会让某条线静默吃掉节点事件，
 * 而 validate 从静态内容上查不出来（历史上 dorm_step2 就差点这么干）。
 */
export function pickEvent(s: GameState, pool: EventConfig[], rng: Rng): EventConfig {
  const cands = filterEvents(s, pool)
  if (cands.length === 0) return FALLBACK_EVENT

  // 第 2 步：节点闸门，该回合必出
  const gate = cands.find((e) => e.gateTurn === s.turn)
  if (gate) return gate

  // 第 3 步：剧情线硬锁定。只锁定「已经开线且未关闭」的下一幕，
  // 线没开始（lineStep 为 0）时 step1 仍按普通事件参与抽样。
  const nextStep = cands.find((e) => {
    if (!e.line || typeof e.step !== 'number') return false
    const cur = s.lineStep[e.line] ?? 0
    return cur > 0 && e.step === cur + 1
  })
  if (nextStep) return nextStep

  // 第 4 步：主线保底
  if (s.turnsSinceMain >= MAIN_GUARANTEE_TURNS) {
    const mains = cands.filter((e) => e.priority === 'main')
    if (mains.length > 0) return pickWeighted(mains, s, pool, rng)
  }

  // 第 5 步：加权轮盘 + 情境修正
  return pickWeighted(cands, s, pool, rng)
}

/**
 * 本回合要展示的事件：1 个，节点回合 2 个。
 *
 * 为什么需要两个：学期回合共 8 个且全部被 gate 认领，若每回合只出 1 个事件，
 * 学期回合就永远只有 gate 事件，所有日常内容（`daily_canteen` / `daily_library`）
 * 变成 1200 局也抽不到的死内容。
 *
 * 第二个槽位的优先级：**正在演的剧情线下一幕 → flavor 日常**。
 * 为什么不是无条件 flavor：剧情线的第 2 幕起刻意不带 `gateTurn`（否则玩家 close 关不掉，
 * 选择是假的），而它的 `turnRange` 又常常正好落在节点回合上（`dorm_step2` 在 T5）。
 * 若第二槽位只认 flavor，线锁在抽满候选池里排不到，第二幕就永远演不出来。
 * 让线锁先占位既是「玩家选了 advance 就该看到下一幕」的直接兑现，
 * 也保证节点回合不会因为第二槽位而被日常内容刷掉。
 */
export function pickEvents(s: GameState, pool: EventConfig[], rng: Rng): EventConfig[] {
  const primary = pickEvent(s, pool, rng)
  if (primary.gateTurn !== s.turn) return [primary]

  // 剩余候选：排除已定的 gate 事件本身。filterEvents 已经处理了关线与条件
  const extra = filterEvents(s, pool).filter((e) => e.id !== primary.id)
  if (extra.length === 0) return [primary]

  const nextStep = extra.find((e) => {
    if (!e.line || typeof e.step !== 'number') return false
    const cur = s.lineStep[e.line] ?? 0
    return cur > 0 && e.step === cur + 1
  })
  if (nextStep) return [primary, nextStep]

  const flavor = extra.filter((e) => e.priority !== 'main')
  if (flavor.length === 0) return [primary]
  return [primary, pickWeighted(flavor, s, pool, rng)]
}
