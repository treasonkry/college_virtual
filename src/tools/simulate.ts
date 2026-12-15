/**
 * 万局模拟：用 load-node 读配置 + engine 跑完整局，输出结局分布与关键指标。
 * 用途：数值标定（全勤流出局回合、持续流完赛率、摸鱼次数、各结局达成率），
 * 也是结构改动的回归手段 —— 结局分布、剧情线收口率、死事件/死结局一眼可见。
 *
 * 用法：
 *   npx tsx src/tools/simulate.ts                  # 默认每个策略 200 局
 *   npx tsx src/tools/simulate.ts --games 500      # 每个策略 500 局
 *   npx tsx src/tools/simulate.ts --major cs       # 指定专业
 *
 * 只读：不写文件、不改存档、不碰 uni / vue。
 * 所有随机都走确定性种子（`mulberry32(hashSeed(...))`），同参数重复跑结果一致。
 *
 * ⚠️ ADR 0003 的 #1 / #3 / #4 未定稿前，这里的结局分布**不可信**，
 * 只能用来查「有没有崩、有没有空池、有没有死内容」，不能用来定数值。
 */
import { listMajorIds, readPack } from '../registry/load-node'
import {
  availableActions,
  createInitialState,
  endTurn,
  resolveOption,
  runTurn,
  selectableOptionIndices,
} from '../engine/resolve'
import { judgeEnding } from '../engine/endings'
import { evalCond } from '../engine/condition'
import { hashSeed, mulberry32 } from '../engine/rng'
import type { GameState, RuntimePack } from '../engine/types'

/* ------------------------------------------------------------------
 * 参数
 * ------------------------------------------------------------------ */

function argOf(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`)
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback
}

const GAMES = Math.max(1, Number(argOf('games', '200')) || 200)
const MAJOR = argOf('major', listMajorIds()[0] ?? 'cs')

/* ------------------------------------------------------------------
 * 策略：一条策略 = 一个「玩家画像」，只决定每回合点哪两个行动
 *
 * 名字沿用 docs/开发方案.md §7 的口径：
 * 全勤流（一直上强度）、持续流（重活轻活交替）、摸鱼流、考研流、考公流、兼职流。
 * ------------------------------------------------------------------ */

interface Strategy {
  name: string
  note: string
  /** 返回本回合选中的行动 id（不超过 ap 个） */
  pick: (turn: number, available: string[], state: GameState) => string[]
  /**
   * 开局限选的行李。不填即空手开局。
   * 有些结局以持道具为条件（如外卖骑手要 `helmet`），
   * 不显式带上就永远测不到 —— 这类结局的可达性只能靠策略声明行李来覆盖。
   */
  items?: string[]
  /**
   * 选项偏好：若当前事件的某个选项会写入这个 flag，优先选它。
   * 某些结局只能靠事件选项累积（如「修电脑传奇」要 `fix_computer`），
   * 纯行动策略控制不到选项，需要这个钩子才能测到该结局。
   */
  preferFlag?: string
}

/** 按优先级依次取，取不到的跳过（行动有解锁回合与解锁条件） */
function take(order: string[], available: string[], ap: number): string[] {
  // 去重：runTurn 现在会对同一回合的重复行动抛错，
  // 策略里若将来写出重复 order（如 ['study','study']）会直接让模拟崩掉。
  const picked: string[] = []
  for (const id of order) {
    if (picked.length >= ap) break
    if (available.includes(id) && !picked.includes(id)) picked.push(id)
  }
  return picked
}

const STRATEGIES: Strategy[] = [
  {
    name: '全勤流',
    note: 'study + coding，一直上强度，从不止损',
    pick: (_t, available, s) => take(['study', 'coding'], available, s.ap),
  },
  {
    name: '持续流',
    note: '重活 / 轻活交替：奇偶回合换一组',
    pick: (turn, available, s) =>
      take(turn % 2 === 1 ? ['study', 'coding'] : ['club', 'rest'], available, s.ap),
  },
  {
    name: '摸鱼流',
    note: 'coding + rest，靠休息保证精力档位',
    pick: (_t, available, s) => take(['coding', 'rest'], available, s.ap),
  },
  {
    name: '考研流',
    note: 'kaoyan + study，T11 解锁后全力堆科研',
    pick: (_t, available, s) => take(['kaoyan', 'study', 'rest'], available, s.ap),
  },
  {
    name: '考公流',
    note: 'kaogong + club，堆社交',
    pick: (_t, available, s) => take(['kaogong', 'club', 'rest'], available, s.ap),
  },
  {
    name: '兼职流',
    note: 'parttime + study，先保现金再谈成长',
    pick: (_t, available, s) => take(['parttime', 'study', 'rest'], available, s.ap),
  },
  {
    name: '实习流',
    note: 'intern + coding，T9 起专攻企业路线',
    pick: (_t, available, s) => take(['intern', 'coding', 'rest'], available, s.ap),
  },
  {
    name: '项目流',
    note: 'cs_open_source + cs_oj，堆工程力与开源经历',
    pick: (_t, available, s) => take(['cs_open_source', 'cs_oj', 'rest'], available, s.ap),
  },
  {
    // 只为覆盖「转岗产品经理」：堆社交但刻意不点考公，避免被 priority 85 的考公结局抢走
    name: '社团流',
    note: 'club + study，只堆社交不走考公，工程力停在中等',
    pick: (_t, available, s) => take(['club', 'study', 'rest'], available, s.ap),
  },
  {
    // 只为覆盖「宿舍修电脑传奇」：同一条行动路线，但选项偏好「帮人修电脑」。
    // 只靠行动策略无法控制选项，而这个 flag 只能从日常事件的选项里刷。
    name: '帮人流',
    note: 'club + study，遇到帮忙的选项一律选「修电脑」',
    pick: (_t, available, s) => take(['club', 'study', 'rest'], available, s.ap),
    preferFlag: 'fix_computer',
  },
  {
    // 只为覆盖「外卖骑手」：不碰任何工程类行动、不赚钱，让账户一路见底、工程力停在最低档。
    // 该结局的判定条件是属性（money / engineering），不再依赖行李 ——
    // 故意不带任何 items，用来证明「不挑行李也能走到」。
    name: '断供流',
    note: '只休息与社团，不打工不写代码，模拟账户一路见底',
    pick: (_t, available, s) => take(['rest', 'club'], available, s.ap),
  },
]

/* ------------------------------------------------------------------
 * 单局
 * ------------------------------------------------------------------ */

interface GameStats {
  endingId: string
  /** 出局回合：第一个满足异常结局条件的回合；完赛为 milestones.length + 1 */
  exitTurn: number
  /** 本局出现过的事件槽位总数（含重复） */
  slots: number
  /** 本局出现的不同事件数 */
  unique: number
  blanks: number
  restCount: number
  finalStats: Record<string, number>
  /** 每条剧情线结束时走到第几步：0 表示没开演，-1 表示玩家主动关线 */
  lineStep: Record<string, number>
}

/** 是否已有异常结局成立（熬到住院 / 账户见底）—— 判定口径与 judgeEnding 一致 */
function anyAbnormal(s: GameState, pack: RuntimePack): boolean {
  return pack.endings.some((e) => e.abnormal && evalCond(e.condition, s))
}

/**
 * 随机选一个「当前真的能选」的选项。
 * 不可选的（缺行李 / 条件不满足）会让 resolveOption 抛错，随机命中就崩掉，
 * 所以先取可选下标再掷骰。判定复用 engine 的 selectableOptionIndices，避免三处漂移。
 *
 * `preferFlag`：若某个可选项会写入这个 flag，优先选它。
 * 某些结局只能靠事件选项累积 flag（如「修电脑传奇」要 fix_computer），
 * 纯行动策略控制不到选项，需要这个偏好才能测到该结局的可达性。
 */
function pickSelectableOption(
  s: GameState,
  e: { options: { requireItem?: string; addFlags?: Record<string, number> }[] },
  rng: () => number,
  preferFlag?: string
): number {
  const selectable = selectableOptionIndices(s, e as any)
  if (selectable.length === 0) return 0
  if (preferFlag) {
    const hit = selectable.find((i) => ((e.options[i].addFlags?.[preferFlag] ?? 0) as number) > 0)
    if (hit !== undefined) return hit
  }
  return selectable[Math.floor(rng() * selectable.length)]
}

function playOne(pack: RuntimePack, strategy: Strategy, gameIndex: number): GameStats {
  const seed = `${strategy.name}:${gameIndex}`
  // 选项随机走独立种子：改策略不该改变同种子下的事件抽样
  const choiceRng = mulberry32(hashSeed(`choice:${seed}`))

  let state = createInitialState(seed, pack, strategy.items)
  const seen = new Set<string>()
  let slots = 0
  let blanks = 0
  let restCount = 0
  let exitTurn: number | null = null

  // guard：正常 16 回合就结束，多给一点余量兜住「回合不推进」的死循环
  let guard = 0
  while (state.turn <= pack.milestones.length && guard++ < pack.milestones.length + 8) {
    const available = availableActions(state, pack).map((a) => a.id)
    // 所有行动都被条件挡住时退化为「第一个可用行动」，模拟不会因此中断
    const picked = strategy.pick(state.turn, available, state)
    const actions = picked.length > 0 ? picked : available.slice(0, state.ap)
    restCount += actions.filter((id) => id === 'rest').length

    const result = runTurn(state, actions, pack)
    state = result.state

    for (const event of result.events) {
      slots += 1
      seen.add(event.id)
      if (event.id === 'fallback_blank') blanks += 1
      const index = pickSelectableOption(state, event, choiceRng, strategy.preferFlag)
      state = resolveOption(state, event, index, pack)
    }

    const playedTurn = state.turn
    state = endTurn(state, pack)
    if (exitTurn === null && anyAbnormal(state, pack)) exitTurn = playedTurn
  }

  const ending = judgeEnding(state, pack)

  return {
    endingId: ending?.id ?? 'none',
    exitTurn: exitTurn ?? pack.milestones.length + 1,
    slots,
    unique: seen.size,
    blanks,
    restCount,
    finalStats: { ...state.stats },
    lineStep: { ...state.lineStep },
  }
}

/* ------------------------------------------------------------------
 * 汇总
 * ------------------------------------------------------------------ */

/** 每条剧情线的步数上限，用于判断「是否收口」 */
function lineMaxStep(pack: RuntimePack): Record<string, number> {
  const out: Record<string, number> = {}
  for (const e of pack.events) {
    if (!e.line || typeof e.step !== 'number') continue
    out[e.line] = Math.max(out[e.line] ?? 0, e.step)
  }
  return out
}

/** 收口 = 走到最后一步，或玩家主动关线（-1）。没开演（0）算未收口 */
function isClosed(step: number, maxStep: number): boolean {
  return step === -1 || (step > 0 && step >= maxStep)
}

function pct(n: number, total: number): string {
  return total === 0 ? '-' : `${((n / total) * 100).toFixed(1)}%`
}

function pad(text: string, width: number): string {
  // 中文按 2 个宽度算，避免表格歪掉
  let widthCount = 0
  for (const ch of text) widthCount += /[\u4e00-\u9fa5（）：]/.test(ch) ? 2 : 1
  return text + ' '.repeat(Math.max(0, width - widthCount))
}

function report(pack: RuntimePack) {
  const maxSteps = lineMaxStep(pack)
  const lineIds = Object.keys(maxSteps).sort()
  const endingSeen = new Set<string>()
  /** 每个结局出现的总次数（跨策略累计） */
  const endingTotal: Record<string, number> = {}

  console.log('')
  console.log(`专业 ${pack.major} · 每策略 ${GAMES} 局 · 引擎确定性种子`)
  console.log('='.repeat(78))

  for (const strategy of STRATEGIES) {
    const games: GameStats[] = []
    for (let i = 0; i < GAMES; i++) games.push(playOne(pack, strategy, i))

    const endingCount: Record<string, number> = {}
    let slots = 0
    let unique = 0
    let blanks = 0
    let rest = 0
    let exitSum = 0
    let finished = 0
    const closed: Record<string, number> = {}
    const started: Record<string, number> = {}
    for (const line of lineIds) {
      closed[line] = 0
      started[line] = 0
    }

    for (const g of games) {
      endingCount[g.endingId] = (endingCount[g.endingId] ?? 0) + 1
      endingTotal[g.endingId] = (endingTotal[g.endingId] ?? 0) + 1
      endingSeen.add(g.endingId)
      slots += g.slots
      unique += g.unique
      blanks += g.blanks
      rest += g.restCount
      exitSum += g.exitTurn
      if (g.exitTurn > pack.milestones.length) finished += 1
      for (const line of lineIds) {
        const step = g.lineStep[line] ?? 0
        if (step !== 0) started[line] += 1
        if (isClosed(step, maxSteps[line])) closed[line] += 1
      }
    }

    const repeat = slots === 0 ? 0 : 1 - unique / slots
    console.log('')
    console.log(`▌${strategy.name}　${strategy.note}`)
    console.log(
      `  平均出局回合 ${(exitSum / games.length).toFixed(1)}　完赛率 ${pct(finished, games.length)}` +
        `　平均摸鱼 ${(rest / games.length).toFixed(2)} 次` +
        `　唯一事件 ${(unique / games.length).toFixed(1)} / ${(slots / games.length).toFixed(1)} 槽位（重复率 ${(repeat * 100).toFixed(1)}%）`
    )
    if (blanks > 0) {
      console.log(`  ⚠ 空白兜底事件出现 ${blanks} 次（有回合抽不到内容）`)
    }
    console.log(
      `  剧情线收口　${lineIds
        .map((line) => `${line} ${pct(closed[line], games.length)}（开演 ${pct(started[line], games.length)}）`)
        .join('　')}`
    )

    const sorted = Object.entries(endingCount).sort((a, b) => b[1] - a[1])
    for (const [id, count] of sorted) {
      const name = pack.endings.find((e) => e.id === id)?.name ?? (id === 'none' ? '（未判定）' : id)
      console.log(`    ${pad(name, 18)} ${String(count).padStart(5)}  ${pct(count, games.length).padStart(7)}  ${id}`)
    }
  }

  // 跨策略汇总：死结局 = 一次都没出现过
  const dead = pack.endings.filter((e) => !endingSeen.has(e.id))
  console.log('')
  console.log('='.repeat(78))
  console.log(`结局覆盖 ${pack.endings.length - dead.length} / ${pack.endings.length}`)
  if (dead.length > 0) {
    console.log(`  死结局（${GAMES * STRATEGIES.length} 局里一次都没判出）：`)
    for (const e of dead) console.log(`    ${e.name}（${e.id}）`)
  }
  const noneCount = endingTotal['none'] ?? 0
  if (noneCount > 0) {
    console.log(`  ⚠ ${noneCount} 局没有判定出任何结局（judgeEnding 返回 null）`)
  }
  console.log('')
  console.log('注：ADR 0003 的 #1 GPA 语义 / #3 成长递减 / #4 金钱节奏未定稿，')
  console.log('    以上分布只能用于查「崩没崩、有没有空池、有没有死内容」，不能作为数值标定依据。')
}

/* ------------------------------------------------------------------
 * 入口
 * ------------------------------------------------------------------ */

const pack = readPack(MAJOR)
report(pack)
