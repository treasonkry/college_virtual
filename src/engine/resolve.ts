/**
 * 回合结算。纯函数：不碰 uni / vue / node / DOM，也不使用 Math.random 与 Date.now。
 *
 * 一回合被拆成三段，因为设计稿的流程是「被动事件 → 玩家选选项 → 规划行动 → 结算」，
 * 而事件的选项要等页面拿到事件之后才知道：
 *   runTurn()      抽事件 + 执行行动（不推进回合）
 *   resolveOption() 应用玩家选的选项
 *   endTurn()      恢复精力、扣固定支出、推进回合
 * 定稿后如果确认要收拢成单个入口，只改这三个函数的组合方式，规则本身不动。
 */
import type { ActionConfig, EventConfig, GameState, RuntimePack, StatKey } from './types'
import { turnRng } from './rng'
import { pickEvent } from './sampler'
import { evalCond } from './condition'

/* ------------------------------------------------------------------
 * 数值常量：全部是「建议值·待标定」，M5 由万局模拟反向定稿
 * ------------------------------------------------------------------ */

/** 每回合行动点上限（ADR 0003 #2：恒定 2 点，不随属性变化） */
export const AP_PER_TURN = 2

/** 每回合基础精力恢复（ADR 0003 #2） */
const ENERGY_RECOVER = 25
/** 吃土（账户为负）时的恢复量：减半 */
const ENERGY_RECOVER_DEBT = 13
/** 学期固定支出：待标定 */
const TURN_COST_TERM = 600
/** 大三大四学期固定支出：待标定（实习、面试、通勤） */
const TURN_COST_LATE = 900
/** 假期固定支出：待标定 */
const TURN_COST_VACATION = 300

/** 属性写入的量化精度：只为消掉 0.30000000000000004 这类浮点脏值，不代表业务精度 */
const STAT_PRECISION = 100

/* ------------------------------------------------------------------
 * 基础工具
 * ------------------------------------------------------------------ */

function quantize(v: number): number {
  return Math.round(v * STAT_PRECISION) / STAT_PRECISION
}

function clamp(v: number, min: number, max: number): number {
  if (v < min) return min
  if (v > max) return max
  return v
}

function cloneState(s: GameState): GameState {
  return {
    ...s,
    stats: { ...s.stats },
    flags: { ...s.flags },
    items: [...s.items],
    firedIds: [...s.firedIds],
    lineStep: { ...s.lineStep },
    log: s.log.map((l) => ({ ...l })),
  }
}

function addStat(s: GameState, key: StatKey, delta: number, pack: RuntimePack): void {
  const def = pack.stats.find((x) => x.key === key)
  if (!def) throw new Error(`属性 ${key} 不在 stats 定义里`)
  s.stats[key] = clamp(quantize(s.stats[key] + delta), def.min, def.max)
}

/**
 * 属性收益的唯一写入点。
 * ADR 0003 的 #1（GPA 语义）与 #3（成长递减）以后都只改这个函数：
 * - GPA 现在仍存 0~4，每次写入量化到 0.01；#1 定稿后换成 creditPoints 整数模型
 * - 成长属性线性叠加，暂不乘 (1 - 当前/120)；#3 定稿后在这里乘
 */
function applyEffects(
  s: GameState,
  effects: Partial<Record<StatKey, number>> | undefined,
  mult: number,
  pack: RuntimePack
): void {
  if (!effects) return
  for (const key of Object.keys(effects) as StatKey[]) {
    const value = effects[key]
    if (typeof value !== 'number') continue
    // 精力与金钱不受精力档位影响，其余收益按档位缩放
    const scale = key === 'energy' || key === 'money' ? 1 : mult
    addStat(s, key, value * scale, pack)
  }
}

function addFlags(s: GameState, flags: Record<string, number> | undefined): void {
  if (!flags) return
  for (const key of Object.keys(flags)) {
    s.flags[key] = (s.flags[key] ?? 0) + flags[key]
  }
}

function currentMilestone(s: GameState, pack: RuntimePack) {
  const m = pack.milestones.find((x) => x.turn === s.turn)
  if (!m) throw new Error(`第 ${s.turn} 回合不在 milestones 表里（16 回合是固定结构）`)
  return m
}

/** 假期不该抽到「宿舍深夜被室友吵」，所以先按当前回合的 term 筛一遍 */
function eventPool(s: GameState, pack: RuntimePack): EventConfig[] {
  const m = currentMilestone(s, pack)
  return pack.events.filter((e) => !e.termType || e.termType === m.term)
}

/* ------------------------------------------------------------------
 * 对外接口
 * ------------------------------------------------------------------ */

export type { ActionConfig }

/** 精力四档倍率（ADR 0003 #2）：只乘收益、扣检定，不限制能做几次行动 */
export function energyMultiplier(energy: number): number {
  if (energy >= 70) return 1.1
  if (energy >= 40) return 1
  if (energy >= 20) return 0.85
  return 0.65
}

/** 开新局：六维取 stats.json 的初值，其余字段清零 */
export function createInitialState(seed: string, pack: RuntimePack): GameState {
  const stats = {} as Record<StatKey, number>
  for (const def of pack.stats) stats[def.key] = def.init

  return {
    schemaVersion: 1,
    major: pack.major,
    seed,
    turn: 1,
    ap: AP_PER_TURN,
    stats,
    flags: {},
    items: [],
    firedIds: [],
    lineStep: {},
    turnsSinceMain: 0,
    overtimeCount: 0,
    log: [],
  }
}

export interface TurnResult {
  state: GameState
  event: EventConfig
  lines: string[]
}

/**
 * 抽事件并执行本回合行动，**不推进回合**。
 * 事件先于行动抽取：被动事件看的是回合开始时的状态，玩家还没做出本回合的选择。
 */
export function runTurn(s: GameState, actionIds: string[], pack: RuntimePack): TurnResult {
  if (actionIds.length > s.ap) {
    throw new Error(`一回合最多 ${s.ap} 个行动，收到 ${actionIds.length} 个`)
  }

  const next = cloneState(s)
  const lines: string[] = []

  // 1 抽事件
  const event = pickEvent(next, eventPool(next, pack), turnRng(s.seed, s.turn, 0))
  lines.push(event.title)
  if (!next.firedIds.includes(event.id)) next.firedIds.push(event.id)

  // 2 执行行动
  const mult = energyMultiplier(next.stats.energy)
  for (const id of actionIds) {
    const action = pack.actions.find((a) => a.id === id)
    if (!action) throw new Error(`行动 ${id} 不存在`)
    if (action.unlockTurn > next.turn) {
      throw new Error(`行动 ${id} 要到第 ${action.unlockTurn} 回合才解锁`)
    }
    if (action.unlockCondition && !evalCond(action.unlockCondition, next)) {
      throw new Error(`行动 ${id} 的解锁条件未满足`)
    }

    addStat(next, 'energy', action.energy, pack)
    if (typeof action.money === 'number') addStat(next, 'money', action.money, pack)
    applyEffects(next, action.effects, mult, pack)
    addFlags(next, action.addFlags)
    // TODO(M2): check 检定。M1 只结算消耗，不给 onSuccess 收益。
    if (action.check) lines.push(`${action.name}：检定待 M2 接入，本回合只结算消耗`)
  }

  // 3 主线保底计数（M2 的第 4 步要用）
  next.turnsSinceMain = event.priority === 'main' ? 0 : next.turnsSinceMain + 1

  // 4 记录本回合（选项下标由 resolveOption 补）
  next.log.push({ turn: next.turn, actions: [...actionIds], eventId: event.id })

  return { state: next, event, lines }
}

/** 应用玩家在事件里选的选项。必须在 runTurn 之后、endTurn 之前调用。 */
export function resolveOption(
  s: GameState,
  event: EventConfig,
  optionIndex: number,
  pack: RuntimePack
): GameState {
  const option = event.options[optionIndex]
  if (!option) throw new Error(`事件 ${event.id} 没有第 ${optionIndex + 1} 个选项`)
  if (option.requireItem && !s.items.includes(option.requireItem)) {
    throw new Error(`选项需要道具 ${option.requireItem}，当前未持有`)
  }

  const next = cloneState(s)
  applyEffects(next, option.effects, energyMultiplier(next.stats.energy), pack)
  addFlags(next, option.addFlags)

  if (event.line) {
    if (option.lineAction === 'advance') {
      next.lineStep[event.line] = Math.max(next.lineStep[event.line] ?? 0, event.step ?? 0)
    } else if (option.lineAction === 'close') {
      // -1 表示这条线被玩家主动关掉
      next.lineStep[event.line] = -1
    }
  }

  const last = next.log[next.log.length - 1]
  if (last && last.turn === next.turn && last.eventId === event.id) {
    last.optionIndex = optionIndex
  }
  return next
}

/** 回合收尾：恢复精力、扣固定支出、推进回合。第 16 回合调用后 turn 变成 17。 */
export function endTurn(s: GameState, pack: RuntimePack): GameState {
  if (s.turn > pack.milestones.length) {
    throw new Error('16 回合已经走完，应进入结局判定，不能再 endTurn')
  }

  const next = cloneState(s)
  const m = currentMilestone(next, pack)

  // 1 精力恢复：吃土时减半（见 stats.json 里 money 的 hint）
  addStat(next, 'energy', next.stats.money < 0 ? ENERGY_RECOVER_DEBT : ENERGY_RECOVER, pack)

  // 2 固定支出：假期便宜，大三大四更贵
  const cost = m.term !== 'term' ? TURN_COST_VACATION : m.grade >= 3 ? TURN_COST_LATE : TURN_COST_TERM
  addStat(next, 'money', -cost, pack)

  // 3 透支计数：精力见底记一次（「熬夜进医院」结局的输入，判定在 M2）
  if (next.stats.energy <= 0) next.overtimeCount += 1

  // 4 推进回合
  next.turn += 1
  return next
}

/**
 * 当前可选的行动。
 * M1 先把需要检定的行动藏起来（check.ts 属 M2），避免玩家白拿 onSuccess 收益。
 */
export function availableActions(s: GameState, pack: RuntimePack): ActionConfig[] {
  return pack.actions.filter((a) => {
    if (a.unlockTurn > s.turn) return false
    if (a.unlockCondition && !evalCond(a.unlockCondition, s)) return false
    if (a.check) return false
    return true
  })
}
