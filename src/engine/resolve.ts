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
import { drawNextEvent, MAX_EVENTS_PER_TURN } from './sampler'
import { evalCond } from './condition'
import { rollCheck, rollTiers } from './check'

/* ------------------------------------------------------------------
 * 数值常量：全部是「建议值·待标定」，M5 由万局模拟反向定稿
 * ------------------------------------------------------------------ */

/** 每回合行动点上限。ADR 0014 删掉主线层后**已无语义**（不再约束任何东西），
 *  字段保留只为兼容旧存档 —— `platform/storage.ts` 的 `isGameState()` 会校验 `ap >= 1`，
 *  删字段等于让所有旧存档失效。新增功能不要再读它。 */
export const AP_PER_TURN = 2

/**
 * 每回合基础精力恢复。
 *
 * 原值 25（ADR 0003）。ADR 0015 把每回合事件数从固定 1（gate 回合 2）改成 1~4 件，
 * 平均约 2.7 件 —— 事件选项普遍带 `energy -3~-12`，精力支出因此涨了约 60%，
 * 而 `rest` 已在 ADR 0014 删除，唯一的免费恢复没有了。
 *
 * 实测（13 策略 ×100 局）：
 * - 25 → 全勤流住院 46%、完赛率 49%，普通策略也被判住院（改前全勤只有 16.3%）
 * - 35 → 见 `docs/adr/0015` 的标定记录
 *
 * 为什么是「调恢复」而不是「砍事件选项的 energy」：后者要改 200+ 个选项，
 * 且会削弱「每个选择都有代价」的表达；恢复量是一个全局旋钮，语义更干净。
 */
const ENERGY_RECOVER = 40
/** 吃土（账户为负）时的恢复量：减半 */
const ENERGY_RECOVER_DEBT = 13
/**
 * 学期开始时的精力下限（ADR 0012 §2.6）。
 * 进入学期回合时，精力低于这个值就补到这里；高于它不动。
 * 取 60 而不是回满：60 是「正常档」起点，保证开学能干活，
 * 但拿不到充沛档的加成 —— 熬夜的人开学仍然比早睡的人差一点。
 */
const TERM_START_ENERGY_FLOOR = 60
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
  if (!m) throw new Error(`第 ${s.turn} 回合不在 milestones 表里（15 回合是固定结构）`)
  return m
}

/**
 * 本回合是否学期（ADR 0018）。
 *
 * 假期不安排活动，只走随机事件 —— 假期里你不在学校，没有「这学期做什么」这回事。
 * 放在引擎而不是页面：`simulate` / `validate` 也要用同一个判断，
 * 页面、模拟器、校验器各写一遍必然漂移（一边把假期当学期、一边当假期）。
 */
export function isTermTurn(s: GameState, pack: RuntimePack): boolean {
  return currentMilestone(s, pack).term === 'term'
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
  /** 本回合抽到的事件：最多 4 件（ADR 0016），工具侧一次抽满 */
  events: EventConfig[]
  lines: string[]
}

/**
 * 抽本回合的**第一件**事件，**不改任何状态**（`firedIds` 由调用方决定）。
 *
 * 新流程的第一步（ADR 0012）：先让玩家看到「这学期发生了什么」，再让他安排活动。
 * 旧流程是「先行动后事件」，与叙事直觉相反 —— 你不可能先决定做什么，再知道发生了什么。
 *
 * ADR 0016 之后这里只抽一件：后续事件由 `nextEvent` 在玩家答完之后逐件决定，
 * 不再一次性抽满。
 */
export function beginTurn(s: GameState, pack: RuntimePack): EventConfig[] {
  const first = drawNextEvent(s, eventPool(s, pack), [])
  return first ? [first] : []
}

/**
 * 抽本回合的下一件事件；返回 null 表示本回合不再有事件（ADR 0016）。
 *
 * @param drawn 本回合已经抽到的事件，按顺序。既是去重依据，也是「是否已到上限」的依据。
 */
export function nextEvent(
  s: GameState,
  pack: RuntimePack,
  drawn: EventConfig[]
): EventConfig | null {
  return drawNextEvent(s, eventPool(s, pack), drawn)
}

/**
 * 同一回合内第 n 个活动的收益系数（ADR 0012 §3.2，ADR 0014 改阶梯）。
 *
 * 阶梯为 1 / 1 / 0.5 / 0.25 / 0.125，之后保底 0.1。
 *
 * **为什么前两个都是全额**：ADR 0011~0012 时期，主线（不参与递减）+ 第 1 个活动（×1.0）
 * 构成「每回合两个全额行动」的基线，ADR 0004 的门槛就是按这个基线校准的。
 * ADR 0014 删掉主线层之后，若仍从第 2 个就开始打折，每回合只剩一个全额位，
 * 工程/科研天花板会跌破「进大厂」（engineering ≥ 85）这类门槛。
 * 所以把原来由「主线」承载的那个全额位，改成由「第 2 个活动」承载 ——
 * 总额度口径不变，只是不再需要「主线」这个概念来承载它。
 *
 * 保底 0.1 而不是归零：归零会让玩家以为「点了没反应」，而实际上精力是真扣了。
 */
export function activityMultiplier(index: number): number {
  if (index <= 1) return 1
  // 2 → 0.5 / 3 → 0.25 / 4 → 0.125，之后保底 0.1
  return Math.max(0.1, 1 / Math.pow(2, index - 1))
}

/**
 * 单次结算一个行动，立刻写回状态。新流程的循环体。
 *
 * 与 `runTurn` 的区别：
 * - 不抽事件（事件由 `beginTurn` 负责，此时早已展示给玩家）
 * - 校验「精力是否够付」并**明确抛错**，而不是靠 clamp 把精力压到 0
 * - 按 `activityIndex` 递减收益（ADR 0012 §3.2 的阶梯，ADR 0014 改为前两个全额）
 *
 * @param activityIndex 本回合第几个活动（从 0 计）
 */
export function applyAction(
  s: GameState,
  actionId: string,
  pack: RuntimePack,
  activityIndex = 0
): { state: GameState; lines: string[] } {
  const next = cloneState(s)
  const lines: string[] = []
  const action = pack.actions.find((a) => a.id === actionId)
  if (!action) throw new Error(`行动 ${actionId} 不存在`)
  if (action.unlockTurn > next.turn) {
    throw new Error(`行动 ${actionId} 要到第 ${action.unlockTurn} 回合才解锁`)
  }
  if (action.unlockCondition && !evalCond(action.unlockCondition, next)) {
    throw new Error(`行动 ${actionId} 的解锁条件未满足`)
  }

  // 精力不足时明确拒绝。addStat 会用 clamp 把精力停在 0，玩家会以为「点成功了但没反应」；
  // 这里抛错能让界面提前置灰，也让「为什么点不动」有可读的原因。
  if (action.energy < 0 && next.stats.energy + action.energy < 0) {
    throw new Error(`精力不够：${action.name} 需要 ${-action.energy} 点，当前 ${next.stats.energy}`)
  }

  // 同回合递减（ADR 0014 后只有一层，所有行动都按序号递减）
  const mult = energyMultiplier(next.stats.energy) * activityMultiplier(activityIndex)

  const energyGain = addStat(next, 'energy', action.energy, pack)
  if (action.energy > 0 && energyGain === 0) {
    lines.push(`${action.name}：精力已经是满的，这一项没有起作用`)
  }
  if (typeof action.money === 'number') addStat(next, 'money', action.money, pack)
  applyEffects(next, action.effects, mult, pack)
  addFlags(next, action.addFlags)

  // 检定的 rng slot 用 activityIndex 区分：同一回合多个活动不会串号，
  // 且同种子可复现。
  const rngSlot = 10 + Math.max(0, activityIndex)

  if (action.check) {
    if (action.check.tiers && action.check.tiers.length > 0) {
      const result = rollTiers(
        next,
        { stat: action.check.stat, tiers: action.check.tiers },
        turnRng(next.seed, next.turn, rngSlot)
      )
      applyEffects(next, result.tier.effects, mult, pack)
      addFlags(next, result.tier.addFlags)
      if (typeof result.tier.money === 'number') addStat(next, 'money', result.tier.money, pack)
      lines.push(`${action.name}：${result.tier.label}`)
    } else {
      const result = rollCheck(
        next,
        { stat: action.check.stat, difficulty: action.check.difficulty ?? 50 },
        turnRng(next.seed, next.turn, rngSlot)
      )
      if (result.pass) {
        applyEffects(next, action.check.onSuccess, mult, pack)
        addFlags(next, action.check.addFlags)
      }
      lines.push(`${action.name}：${result.pass ? '成功' : '没成'}（成功率 ${Math.round(result.p * 100)}%）`)
    }
  }

  return { state: next, lines }
}

/**
 * 抽事件并执行本回合行动，**不推进回合**。旧入口，保留给 simulate / validate。
 *
 * ADR 0012 之后页面走新流程（beginTurn + 多次 applyAction + endTurn），
 * 但工具侧仍需要「一次性跑完一回合」的便捷入口，所以保留这个函数并改为内部复用。
 */
export function runTurn(s: GameState, actionIds: string[], pack: RuntimePack): TurnResult {
  const dup = actionIds.find((id, i) => actionIds.indexOf(id) !== i)
  if (dup) {
    throw new Error(`同一回合不能重复选择同一个行动：${dup}`)
  }

  let next = cloneState(s)
  const lines: string[] = []

  // 1 抽事件：ADR 0016 之后是惰性逐件抽取，这里循环抽满（工具侧拿不到玩家选择，
  //   无法让前序选项影响后续抽取，这个偏差在 ADR 0015 时期就已存在，见 ADR 0016 §2.4）
  const events: EventConfig[] = []
  for (let i = 0; i < MAX_EVENTS_PER_TURN; i++) {
    const e = nextEvent(next, pack, events)
    if (!e) break
    events.push(e)
    if (!next.firedIds.includes(e.id)) next.firedIds.push(e.id)
  }

  // 2 逐个执行行动，按数组顺序递减（ADR 0014 后没有分层，全部按活动序号结算）
  for (let i = 0; i < actionIds.length; i++) {
    const id = actionIds[i]
    const action = pack.actions.find((a) => a.id === id)
    if (!action) throw new Error(`行动 ${id} 不存在`)
    const result = applyAction(next, id, pack, i)
    next = result.state
    lines.push(...result.lines)
  }

  // 3 主线事件计数（ADR 0015 删掉了「主线保底」抽样步骤，这个字段已无人读取，
  //   保留仅为存档兼容与历史数据分析；新增功能不要再依赖它）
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

/** 回合收尾：恢复精力、扣固定支出、推进回合。第 15 回合调用后 turn 变成 16。 */
export function endTurn(s: GameState, pack: RuntimePack): GameState {
  if (s.turn > pack.milestones.length) {
    throw new Error('15 回合已经走完，应进入结局判定，不能再 endTurn')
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

  // 3.5 学期开始补到下限（ADR 0012 §2.6）。
  //     看的是「下一回合」的 term：本回合结束时，玩家即将进入的那个回合是学期吗？
  //     只有学期才补 —— 假期本来就轻松，再补会让「假期休息」失去意义。
  const nextM = pack.milestones.find((x) => x.turn === next.turn + 1)
  if (nextM?.term === 'term' && next.stats.energy < TERM_START_ENERGY_FLOOR) {
    next.stats.energy = TERM_START_ENERGY_FLOOR
  }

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
  // 假期只留「求生类」行动（ADR 0018）：没钱了不该因为放寒假就没法借。
  // 其余行动在假期不出现 —— 假期的语义是「你不在学校」，能做的事通过事件表达。
  const term = isTermTurn(s, pack)
  return pack.actions.filter((a) => {
    if (!term && !a.vacationOk) return false
    if (a.unlockTurn > s.turn) return false
    if (a.unlockCondition && !evalCond(a.unlockCondition, s)) return false
    // 只看「净恢复精力」的行动，不会误伤 study 这类消耗型（energy 为负）
    if (a.energy > 0 && energyFull) return false
    return true
  })
}
