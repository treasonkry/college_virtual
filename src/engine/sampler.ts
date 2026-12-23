/**
 * 事件抽样流水线（完整设计见 docs/adr/0003 #6，ADR 0016 改为惰性逐件抽取）：
 * 1 过滤（回合区间 / 假期类型 / 条件 / 未抽过 / 冷却 / 本回合已抽过）
 * 2 首件：节点闸门（gateTurn）必出 → 开线 step1（起始回合）→ 剧情线硬锁定（开线且未关闭的下一幕）→ 加权轮盘
 * 3 后续件：先掷续抽概率（CONTINUE_RATE，最多 4 件），掷中才继续抽
 * 4 加权轮盘（情境修正 ×1.3 / ×1.2 / ×0.6），池深不足就自然结束
 * 5 兜底（首件整池为空 → 空白事件；后续为空 → 返回 null 表示本回合结束）
 *
 * **不预先决定事件数量**：玩家答完一件、点「继续」之后才掷骰决定有没有下一件。
 * 这是 ADR 0016 的核心 —— 数量本身不该是一个玩家能提前知道的值。
 *
 * 本文件不判断 termType（学期 / 寒假 / 暑假）：GameState 没有 term 字段，
 * 需要里程碑表，由调用方先用 pack.milestones 筛一遍再传进来。
 */
import type { EventConfig, GameState, StatKey } from './types'
import type { Rng } from './rng'
import { weightedIndex, turnRng } from './rng'
import { evalCond } from './condition'

/**
 * 情境修正回看的回合数。
 * 原名叫 `MAIN_GUARANTEE_TURNS`（主线保底步数），ADR 0015 删掉主线保底后
 * 只剩「最近 N 回合出过同主题就压权重」这一个用途，改名以免误读。
 */
const RECENT_TURNS = 2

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
  for (const entry of s.log.slice(-RECENT_TURNS)) {
    if (!entry.eventId) continue
    const e = pool.find((x) => x.id === entry.eventId)
    if (!e) continue
    const theme = themeOf(e)
    if (theme) out.push(theme)
  }
  return out
}

/** 把「最高 / 最低属性」、「同主题近 2 回合」与 weightFlag 折算成权重系数 */
function contextWeight(e: EventConfig, s: GameState, pool: EventConfig[]): number {
  let w = 1
  const theme = themeOf(e)
  if (theme) {
    const { high, low } = extremeStats(s)
    if (theme === high) w *= 1.3
    if (theme === low) w *= 1.2
    // EventConfig 暂无 tags 字段，用事件主题近似「同 tag」
    if (recentThemes(s, pool).includes(theme)) w *= 0.6
  }
  // 没有成长主题的事件也要吃到这条，否则「推掉之后互动变少」对纯金钱事件不生效
  if (e.weightFlag && (s.flags[e.weightFlag.flag] ?? 0) >= 1) w *= e.weightFlag.mult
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
 * （典型情况：假期回合还没填事件），但要保证 15 回合一定走得完。
 */
export const FALLBACK_EVENT: EventConfig = {
  id: 'fallback_blank',
  title: '平常的一周',
  description: '没有什么特别的事发生，日子按部就班地过去了。',
  turnRange: [1, 15],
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

/** 每回合最多几件事件（ADR 0016） */
export const MAX_EVENTS_PER_TURN = 4

/**
 * 已抽到 n 件之后，继续抽下一件的概率。
 *
 * 由 ADR 0015 的目标分布 `[15, 30, 35, 20]`（1/2/3/4 件）反推条件概率：
 * - 抽到 1 件就停的概率 15/100 = 0.150 → 续抽 **0.850**
 * - 抽到 2 件就停的概率 30/85 = 0.353 → 续抽 **0.647**
 * - 抽到 3 件就停的概率 35/(0.85×0.647×100) = 35/55 = 0.636 → 续抽 **0.364**
 * - 4 件封顶，必停
 *
 * > 第三档的历史教训：ADR 0016 初稿把分母写成「剩余 65」，算出 0.462，
 * > 实测 4 件占比 29.3%（目标 20%）。分母是「能走到这一步的概率」`0.85×0.647=0.55`，
 * > 不是「1 减前两档的累计」—— 这两者在数值上恰好容易混。
 *
 * 下标 = 已抽到的事件数；下标 0 不会被用到（第一件必抽）。
 */
const CONTINUE_RATE = [1, 0.85, 0.647, 0.364]

/**
 * 抽本回合的下一件事件。返回 null 表示本回合不再有事件（ADR 0016）。
 *
 * **惰性抽取**：不预先决定「这回合有几件」，而是每答完一件才掷一次骰，
 * 由 `CONTINUE_RATE` 决定要不要再来一件。玩家点「继续」之前，
 * 连代码都不知道后面还有没有事件。
 *
 * @param drawn 本回合已经抽到的全部事件，按顺序。用于
 *   ① 排除同回合重复（`filterEvents` 只按 `firedIds` 去重，而 repeatable 事件不受它约束）；
 *   ② 判断是否已到 4 件上限；
 *   ③ 判断首件是否为 gate（gate 回合要保底 2 件）。
 */
export function drawNextEvent(
  s: GameState,
  pool: EventConfig[],
  drawn: EventConfig[]
): EventConfig | null {
  if (drawn.length >= MAX_EVENTS_PER_TURN) return null

  const cands = filterEvents(s, pool).filter((e) => !drawn.some((d) => d.id === e.id))
  // 首件就抽不到 → 空白事件兜底，绝不返回 0 件（否则这一回合会没有内容）
  if (cands.length === 0) return drawn.length === 0 ? FALLBACK_EVENT : null

  // 1. 首件：节点闸门必出（`gateTurn === s.turn`），结构上不可让
  if (drawn.length === 0) {
    const gate = cands.find((e) => e.gateTurn === s.turn)
    if (gate) return gate
  }

  // 2. 开线：未开演的 step1 若本回合是它的起始回合，优先于续幕和随机事件。
  //    ADR 0022 把 gate 上收到 common 后，专业线 step1 不再占用 gateTurn。
  //    若仍走加权轮盘，单回合窗口的开线事件会经常抽不到，整条线随之死掉。
  const opening = cands.find((e) => {
    if (!e.line || e.step !== 1) return false
    if ((s.lineStep[e.line] ?? 0) !== 0) return false
    return s.turn === e.turnRange[0]
  })
  if (opening) return opening

  // 3. 剧情线锁：**任意位置都优先**，且不掷续抽骰。
  //
  //    这里必须无条件返回，不能放进「掷中才抽」的分支 —— 否则玩家选了 advance 却看不到下一幕，
  //    剧情线永远收不了口。实测过一次：只在 `drawn.length === 0` 时检查线锁，
  //    收口率从 100% 掉到 50~78%（gate 回合首件是 gate，线锁被跳过）。
  //    线锁事件本身是「这一幕该演了」的结构性内容，不该受随机节奏影响。
  const nextStep = cands.find((e) => {
    if (!e.line || typeof e.step !== 'number') return false
    const cur = s.lineStep[e.line] ?? 0
    return cur > 0 && e.step === cur + 1
  })
  if (nextStep) return nextStep

  // 4. 后续件：先掷「要不要再来一件」。
  //    gate 回合保底 2 件 —— 节点回合只剩一条主线会与「节点」的定位矛盾，所以首件是 gate 时跳过掷骰。
  if (drawn.length > 0) {
    const gateGuarantee = drawn.length === 1 && drawn[0].gateTurn === s.turn
    if (!gateGuarantee) {
      const roll = turnRng(s.seed, s.turn, 40 + drawn.length)
      if (roll() >= CONTINUE_RATE[drawn.length]) return null
    }
  }

  return pickWeighted(cands, s, pool, turnRng(s.seed, s.turn, 50 + drawn.length))
}
