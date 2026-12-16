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
import { pickEvents } from './sampler'
import { evalCond } from './condition'
import { rollCheck, rollTiers } from './check'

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

/**
 * 写入属性，返回 **clamp 之后实际生效的增量**。
 * 返回增量是为了让调用方能判断「这次写入是不是被上限吃掉了」——
 * 满精力再点休息，玩家理应看到「没起作用」，而不是以为赚到了。
 */
function addStat(s: GameState, key: StatKey, delta: number, pack: RuntimePack): number {
  const def = pack.stats.find((x) => x.key === key)
  if (!def) throw new Error(`属性 ${key} 不在 stats 定义里`)
  const before = s.stats[key]
  s.stats[key] = clamp(quantize(before + delta), def.min, def.max)
  return s.stats[key] - before
}

/** 精力是否已到上限：到上限时任何纯恢复型行动都是空转 */
function isEnergyFull(s: GameState, pack: RuntimePack): boolean {
  const def = pack.stats.find((x) => x.key === 'energy')
  return !!def && s.stats.energy >= def.max
}

/**
 * 成长属性的软上限（ADR 0004 §5.1 定案）。
 *
 * 取 120，与 stats.json 里 engineering / research / social 的 max 一致 ——
 * 这是刻意的：软上限 = 硬上限时，递减曲线渐近于 120 但永远达不到，
 * 于是「专精一直有意义」（不会 12 个 AP 就撞顶）和「有天花板」（不会无限膨胀）
 * 两个目标同时成立。
 *
 * 历史教训：曾定过「上限 120 + 递减分母 80」，两者方向相反、互相抵消，
 * 32 AP 全投也只能到 78/120，天花板成了摆设。分母必须 ≥ 上限，否则上限没有意义。
 */
const GROWTH_SOFT_CAP = 120

/** 只有这三维修正递减；gpa / energy / money 量纲不同（4 / 100 / 无上限），不能混用 */
const GROWTH_STATS: ReadonlySet<StatKey> = new Set<StatKey>(['engineering', 'research', 'social'])

/**
 * 属性收益的唯一写入点。
 * ADR 0003 的 #1（GPA 语义）与 #3（成长递减）都只改这里：
 * - GPA 现在仍存 0~4，每次写入量化到 0.01；#1 定稿后换成 creditPoints 整数模型
 * - 成长属性按 ADR 0004 §5.1 做边际递减（见 GROWTH_SOFT_CAP）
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
    // 成长属性再乘一次边际递减：越接近软上限，同样的投入换来的增量越少。
    // 只对「收益」打折，不对「损失」打折 —— 惩罚不应该因为属性高而变轻。
    let diminish = 1
    if (value > 0 && GROWTH_STATS.has(key)) {
      diminish = Math.max(0, 1 - s.stats[key] / GROWTH_SOFT_CAP)
    }
    addStat(s, key, value * scale * diminish, pack)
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

/**
 * 判定一个行动属于「主线」还是「活动」（ADR 0011）。
 *
 * 配置里显式写了 `slot` 就用它；没写则按 tags 推断 —— 这样存量 10 条行动
 * 只需要改配置里想明确分层的那些，其余自动归类，不会因为漏写而全部掉进同一层。
 *
 * 推断规则：带「冲刺/考研/考公/学习/项目」的算主线（它们决定这学期的主攻方向），
 * 其余（社交/竞赛/科研/恢复/赚钱/求生）算活动。
 */
const MAINLINE_TAGS: ReadonlySet<string> = new Set(['冲刺', '考研', '考公', '学习', '项目', '课程'])

export type ActionSlot = 'mainline' | 'activity'

export function slotOf(action: ActionConfig): ActionSlot {
  if (action.slot) return action.slot
  return (action.tags ?? []).some((t) => MAINLINE_TAGS.has(t)) ? 'mainline' : 'activity'
}

/** 精力四档倍率（ADR 0003 #2）：只乘收益、扣检定，不限制能做几次行动 */
export function energyMultiplier(energy: number): number {
  if (energy >= 70) return 1.1
  if (energy >= 40) return 1
  if (energy >= 20) return 0.85
  return 0.65
}

/**
 * 开新局：六维取 stats.json 的初值，其余字段清零。
 * @param items 开局限选携带的行李 id；不传即空手开局（工具脚本与校验器都走这条路径）
 */
export function createInitialState(seed: string, pack: RuntimePack, items: string[] = []): GameState {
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
    items: [...items],
    firedIds: [],
    lineStep: {},
    turnsSinceMain: 0,
    overtimeCount: 0,
    log: [],
  }
}

export interface TurnResult {
  state: GameState
  /** 本回合要展示的事件：1 个，节点回合 2 个（gate 事件 + 一个 flavor 调剂） */
  events: EventConfig[]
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
  // 同一回合不能重复点同一个行动：study+study 会让 GPA 四回合见顶，
  // parttime×2 会让期末余额翻倍。这里抛错而不是静默去重，
  // 与下面「行动不存在 / 未解锁」保持同一风格 —— 前端 bug 要立刻暴露。
  const dup = actionIds.find((id, i) => actionIds.indexOf(id) !== i)
  if (dup) {
    throw new Error(`同一回合不能重复选择同一个行动：${dup}`)
  }

  // 分层校验（ADR 0011）：主线与活动各最多 1 个。总上限仍由上面的 ap 管，
  // 所以总收益量不变，既有的结局门槛不需要重标。
  // 先按 id 查回 action 再判层，避免调用方传了不存在的 id 时这里先炸出一个无关的错误。
  const slots = actionIds.map((id) => {
    const a = pack.actions.find((x) => x.id === id)
    return a ? slotOf(a) : 'activity'
  })
  if (slots.filter((x) => x === 'mainline').length > 1) {
    throw new Error('一回合只能定一个主线')
  }
  if (slots.filter((x) => x === 'activity').length > 1) {
    throw new Error('一回合只能参加一个活动')
  }

  const next = cloneState(s)
  // lines 只放「行动结算」文本（例如检定的成败与成功率），事件内容由 event 自己带，
  // 调用方渲染标题时不必再从 lines 里捞第一行。
  const lines: string[] = []

  // 1 抽事件
  const events = pickEvents(next, eventPool(next, pack), turnRng(s.seed, s.turn, 0))
  for (const e of events) {
    if (!next.firedIds.includes(e.id)) next.firedIds.push(e.id)
  }

  // 2 执行行动
  const mult = energyMultiplier(next.stats.energy)
  for (let i = 0; i < actionIds.length; i++) {
    const id = actionIds[i]
    const action = pack.actions.find((a) => a.id === id)
    if (!action) throw new Error(`行动 ${id} 不存在`)
    if (action.unlockTurn > next.turn) {
      throw new Error(`行动 ${id} 要到第 ${action.unlockTurn} 回合才解锁`)
    }
    if (action.unlockCondition && !evalCond(action.unlockCondition, next)) {
      throw new Error(`行动 ${id} 的解锁条件未满足`)
    }

    // 恢复型行动（a.energy > 0）遇到满精力时，增量会被上限吃掉。
    // 正常路径下 availableActions 已经不提供这种行动，这里是防御层：
    // 若某条路径绕过了过滤（例如续玩老存档、或将来新增别的入口），玩家也该看到原因。
    const energyGain = addStat(next, 'energy', action.energy, pack)
    if (action.energy > 0 && energyGain === 0) {
      lines.push(`${action.name}：精力已经是满的，这一项没有起作用`)
    }
    if (typeof action.money === 'number') addStat(next, 'money', action.money, pack)
    applyEffects(next, action.effects, mult, pack)
    addFlags(next, action.addFlags)

    // 需要检定的行动。slot = 1 + 行动下标，保证同一回合的多次检定互不串号，
    // 且同种子可复现。两种形态二选一：
    //   tiers —— 分档结果（竞赛/评奖），报「三等奖」而不是「成功/没成」
    //   difficulty —— 成败二元（实习/进实验室），成功才给 onSuccess
    if (action.check) {
      if (action.check.tiers && action.check.tiers.length > 0) {
        const result = rollTiers(
          next,
          { stat: action.check.stat, tiers: action.check.tiers },
          turnRng(s.seed, s.turn, 1 + i)
        )
        // 档位收益与二元成功一样，乘精力倍率；money 在 applyEffects 里自动免乘
        applyEffects(next, result.tier.effects, mult, pack)
        addFlags(next, result.tier.addFlags)
        if (typeof result.tier.money === 'number') addStat(next, 'money', result.tier.money, pack)
        lines.push(`${action.name}：${result.tier.label}`)
      } else {
        const result = rollCheck(
          next,
          { stat: action.check.stat, difficulty: action.check.difficulty ?? 50 },
          turnRng(s.seed, s.turn, 1 + i)
        )
        if (result.pass) {
          applyEffects(next, action.check.onSuccess, mult, pack)
          addFlags(next, action.check.addFlags)
        }
        lines.push(`${action.name}：${result.pass ? '成功' : '没成'}（成功率 ${Math.round(result.p * 100)}%）`)
      }
    }
  }

  // 3 主线保底计数（sampler 第 4 步读它决定是否强制主线）；本回合只要有一个主线事件就清零
  next.turnsSinceMain = events.some((e) => e.priority === 'main') ? 0 : next.turnsSinceMain + 1

  // 4 记录本回合：每个事件一条日志，行动只记在第一条上，选项下标由 resolveOption 补
  events.forEach((e, i) => {
    next.log.push({ turn: next.turn, actions: i === 0 ? [...actionIds] : [], eventId: e.id })
  })

  return { state: next, events, lines }
}

/**
 * 当前「真的能被选中」的选项下标。
 * 三类不可见：没带对应行李（requireItem）、状态不满足（condition）、下标越界。
 *
 * 为什么放在 engine 而不各写一份：页面、模拟器、校验器都要这份判断，
 * 三处各写一遍必然漂移 —— 一边放宽一边收紧，就会出现「页面看得到但结算抛错」。
 * 与 assemble.ts「合并逻辑只有一份」是同一个理由。
 */
export function selectableOptionIndices(s: GameState, event: EventConfig): number[] {
  const out: number[] = []
  event.options.forEach((o, i) => {
    if (o.requireItem && !s.items.includes(o.requireItem)) return
    if (o.condition && !evalCond(o.condition, s)) return
    out.push(i)
  })
  return out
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
  // 出现条件不满足的选项本来就不该被玩家看到。这里抛错是为了让「页面/模拟器
  // 忘记过滤」立刻暴露，而不是让一个不可见的选项被静默结算。
  if (option.condition && !evalCond(option.condition, s)) {
    throw new Error(`事件 ${event.id} 的第 ${optionIndex + 1} 个选项条件不满足，不应被选中`)
  }

  const next = cloneState(s)
  applyEffects(next, option.effects, energyMultiplier(next.stats.energy), pack)
  addFlags(next, option.addFlags)

  if (event.line) {
    const cur = next.lineStep[event.line] ?? 0
    if (option.lineAction === 'advance') {
      // 已经断掉的线不再被后续幕「复活」：close 的语义是这条线到此为止
      if (cur !== -1) next.lineStep[event.line] = Math.max(cur, event.step ?? 0)
    } else if (option.lineAction === 'close') {
      // -1 表示这条线被玩家主动关掉
      next.lineStep[event.line] = -1
    }
  }

  // 回填日志：本回合可能有两条日志（节点回合出两个事件），按事件 id 找未填的那条
  for (let i = next.log.length - 1; i >= 0; i--) {
    const entry = next.log[i]
    if (entry.turn !== next.turn) break
    if (entry.eventId === event.id && entry.optionIndex === undefined) {
      entry.optionIndex = optionIndex
      break
    }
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

  // 1 生活费先到账。放在最前面有三个原因：
  //   ① 家里的钱是「月初打过来」的，语义上先于本回合的支出；
  //   ② 下一步的「吃土判定」应该看收到生活费之后是否仍然为负
  //      —— 收到钱就不算吃土，这才符合「家里会给生活费」的设定；
  //   ③ 玩家在回合结算时先看到入账，再看到支出，心理上更接近真实的月初/月末。
  if (typeof m.allowance === 'number' && m.allowance !== 0) {
    addStat(next, 'money', m.allowance, pack)
  }

  // 2 透支计数必须在恢复之前判断：精力下限是 0，恢复后必然 ≥13，条件会恒为假
  //   （「熬夜进医院」结局的输入，结局判定在 M3 接）
  if (next.stats.energy <= 0) next.overtimeCount += 1

  // 3 精力恢复：吃土时减半（见 stats.json 里 money 的 hint）
  addStat(next, 'energy', next.stats.money < 0 ? ENERGY_RECOVER_DEBT : ENERGY_RECOVER, pack)

  // 4 固定支出：假期便宜，大三大四更贵
  const cost = m.term !== 'term' ? TURN_COST_VACATION : m.grade >= 3 ? TURN_COST_LATE : TURN_COST_TERM
  addStat(next, 'money', -cost, pack)

  // 5 欠债回合计数（ADR 0011 §4.1）：算完支出后仍为负，这一回合就算「欠债」。
  //   用「连续欠债」而不是单一余额阈值来判「账户见底」——加了生活费之后，
  //   单个阈值要么太松（正常玩就触发）要么太紧（永不可达），
  //   而「连续几个月都欠着」才是真实的破产语义。
  if (next.stats.money < 0) {
    next.flags.debt_turns = (next.flags.debt_turns ?? 0) + 1
  } else {
    // 还清了就清零：这是「连续」而不是「累计」
    next.flags.debt_turns = 0
  }

  // 6 推进回合
  next.turn += 1
  return next
}

/**
 * 当前可选的行动。
 * 带 check 的行动不再隐藏：M2 起由 rollCheck 结算，失败只亏消耗，这是设计意图。
 * 满精力时隐藏纯恢复型行动（`energy > 0`）：收益会被 clamp 吃掉，是纯空转。
 */
export function availableActions(s: GameState, pack: RuntimePack): ActionConfig[] {
  const energyFull = isEnergyFull(s, pack)
  return pack.actions.filter((a) => {
    if (a.unlockTurn > s.turn) return false
    if (a.unlockCondition && !evalCond(a.unlockCondition, s)) return false
    // 只看「净恢复精力」的行动，不会误伤 study 这类消耗型（energy 为负）
    if (a.energy > 0 && energyFull) return false
    return true
  })
}
