/**
 * 万局模拟：用 load-node 读配置 + engine 跑完整局，输出结局分布与关键指标。
 * 用途：数值标定（全勤流出局回合、持续流完赛率、活动密度、各结局达成率），
 * 也是结构改动的回归手段 —— 结局分布、剧情线收口率、死事件/死结局一眼可见。
 *
 * 用法：
 *   npx tsx src/tools/simulate.ts                  # 默认跑全部专业，每策略 200 局
 *   npx tsx src/tools/simulate.ts --games 500      # 每个策略 500 局
 *   npx tsx src/tools/simulate.ts --major cs       # 只跑指定专业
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
  isTermTurn,
  resolveOption,
  runTurn,
  selectableOptionIndices,
} from '../engine/resolve'
import { judgeEnding } from '../engine/endings'
import { evalCond } from '../engine/condition'
import { hashSeed, mulberry32 } from '../engine/rng'
import type { GameState, RuntimePack, StatKey } from '../engine/types'
import { fillTurn } from './plan'

/* ------------------------------------------------------------------
 * 参数
 * ------------------------------------------------------------------ */

function argOf(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`)
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback
}

const GAMES = Math.max(1, Number(argOf('games', '200')) || 200)
/**
 * 要跑的专业。不传 `--major` 就跑**全部**专业（ADR 0018）——
 * 新增专业时「这个专业的结局能不能全覆盖」是最基本的验收，一个个手动跑很容易漏。
 */
const MAJORS = (() => {
  const one = argOf('major', '')
  if (one) return [one]
  const all = listMajorIds()
  return all.length > 0 ? all : ['cs']
})()

/* ------------------------------------------------------------------
 * 策略：一条策略 = 一个「玩家画像」，只决定每回合点哪些行动
 *
 * 名字沿用 docs/开发方案.md §7 的口径：
 * 全勤流（一直上强度）、持续流（重活轻活交替）、轻投入流、考研流、考公流、兼职流。
 *
 * **策略不写行动 id，只声明「想练什么属性」**（ADR 0018）。
 * 行动 id 是专业专属的，写死之后新增专业会让策略静默失效 —— 详见 tools/plan.ts 的注释。
 * ------------------------------------------------------------------ */

interface Strategy {
  name: string
  note: string
  /**
   * 想练的属性，按优先级降序。`planTurn` 会去看每个行动的 `effects` 找最匹配的。
   * 空数组表示「不挑属性，按可用顺序点」（用于「什么都不练」类策略）。
   */
  want: StatKey[]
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
  /**
   * 优先点花钱的行动（ADR 0018）。用于「月光流」——
   * 只有主动把钱花掉，余额才会转负，`loan` 的解锁条件才成立。
   */
  spend?: boolean
}

const STRATEGIES: Strategy[] = [
  {
    // 「上强度」：工程是精力消耗最高的一类行动（coding −15 / contest −20），
    // 用来压测「熬到住院」是否还可达。
    name: '全勤流',
    note: '一直上强度，工程 + 社交全都要，从不止损',
    want: ['engineering', 'social'],
  },
  {
    // 重活 / 轻活交替：奇偶回合换一组 want，对应「这学期拼、下学期松」的玩家
    name: '持续流',
    note: '重活 / 轻活交替：奇偶回合换一组',
    want: ['gpa', 'engineering'],
  },
  {
    // 只点最省精力的事，语义是「低强度混日子」，对应「不太投入的那类玩家」
    name: '轻投入流',
    note: '只做最省精力的事，剩下时间什么都不安排',
    want: ['energy'],
  },
  {
    // 考研只能靠事件选项累积 track_kaoyan（ADR 0014 删了 kaoyan 行动）。
    // 行动侧堆科研 + 选项偏好考研 flag，这是现在唯一能走通的路。
    name: '考研流',
    note: '堆科研，事件里优先选考研方向',
    want: ['research'],
    preferFlag: 'track_kaoyan',
  },
  {
    // 同上：考公只能靠事件选项累积 track_kaogong，行动侧堆社交。
    name: '考公流',
    note: '堆社交，事件里优先选考公方向',
    want: ['social'],
    preferFlag: 'track_kaogong',
  },
  {
    name: '兼职流',
    note: '先保现金再谈成长',
    want: ['money', 'gpa'],
  },
  {
    name: '实习流',
    note: 'T9 起专攻企业路线，堆工程',
    want: ['engineering'],
  },
  {
    name: '项目流',
    note: '堆工程力与开源经历',
    want: ['engineering', 'research'],
  },
  {
    // 只为覆盖「转岗产品经理」：堆社交但刻意不走考公，避免被 priority 85 的考公结局抢走
    name: '社团流',
    note: '只堆社交不走考公，工程力停在中等',
    want: ['social', 'gpa'],
  },
  {
    // 只为覆盖「宿舍修电脑传奇」：同一条行动路线，但选项偏好「帮人修电脑」。
    // 只靠行动策略无法控制选项，而这个 flag 只能从日常事件的选项里刷。
    name: '帮人流',
    note: '堆社交，遇到帮忙的选项一律选「修电脑」',
    want: ['social', 'gpa'],
    preferFlag: 'fix_computer',
  },
  {
    // 只为覆盖「外卖骑手」（ADR 0011 §4.2 改判为「一直在打工、专业没学进去」）：
    // 全部精力都投在兼职上，从不碰工程类行动，工程力停在最低档。
    name: '断供流',
    note: '能兼职就兼职，从不学专业，工程力停在最低档',
    want: ['money'],
  },
  {
    // 只为覆盖「熬到住院」（ADR 0012 §8）：把所有能压精力的事都做一遍。
    // 学期补精力到 60 之后，普通的「全勤流」最高只到 2 次透支，
    // 必须用一条真的「往死里熬」的策略才能测到这个结局是否还可达。
    // want 覆盖四个方向，等于「什么都练」，精力自然被吃干。
    name: '压榨流',
    note: '所有耗精力的活动全上，从不止损',
    want: ['engineering', 'research', 'social', 'gpa'],
  },
  {
    // 只为覆盖「负债四年」（ADR 0011 §4.3）：故意挥霍 + 缺口时借钱。
    // 这条策略不是模拟真实玩家，而是让该结局在分布里可见 —— 否则它永远是死结局。
    //
    // **不要写 want: ['social','money']**：`money` 会把 `loan` 排进候选，而 loan 的
    // `energy: 0` 意味着「永远点得动」，于是每回合借 400 又花掉，余额反复转正，
    // 连续欠债永远攒不到 3 回合。实测这条写法让「负债四年」直接变死结局。
    // 正确做法是**只堆花钱的社交、不主动借钱**：钱花光了 loan 的解锁条件
    // （money < 100）才会成立，而那时玩家已经没有别的选择。
    name: '月光流',
    note: '只堆花钱的社交，花到没钱为止',
    want: ['social'],
    spend: true,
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
  /** 本局参加过的活动总数（ADR 0014：rest 已删除，改用它衡量投入强度） */
  activityCount: number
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
  let activityCount = 0
  let exitTurn: number | null = null

  // guard：正常 15 回合就结束，多给一点余量兜住「回合不推进」的死循环
  let guard = 0
  while (state.turn <= pack.milestones.length && guard++ < pack.milestones.length + 8) {
    const available = availableActions(state, pack).map((a) => a.id)
    // 假期不安排活动（ADR 0018）：`availableActions` 已按 term 过滤过，
    // 假期只剩 `vacationOk` 的行动（目前只有 loan）。学期才走完整策略。
    const actions = isTermTurn(state, pack)
      ? fillTurn(strategy.want, available, state, pack, { spend: strategy.spend })
      : available.filter((id) => {
          const a = pack.actions.find((x) => x.id === id)
          return !!a && a.vacationOk
        })
    activityCount += actions.length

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
    activityCount,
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
    let activities = 0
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
      activities += g.activityCount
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
        `　平均活动 ${(activities / games.length).toFixed(1)} 次（${(activities / games.length / pack.milestones.length).toFixed(2)} 次/回合）` +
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

  return {
    major: pack.major,
    total: pack.endings.length,
    covered: pack.endings.length - dead.length,
    dead: dead.map((e) => e.name),
  }
}

/* ------------------------------------------------------------------
 * 入口
 * ------------------------------------------------------------------ */

interface MajorReport {
  major: string
  total: number
  covered: number
  dead: string[]
}

const summaries: MajorReport[] = []
for (const id of MAJORS) {
  let pack: RuntimePack
  try {
    pack = readPack(id)
  } catch (e: any) {
    // 单个专业包坏了不该拖死整个模拟 —— 新增专业时最容易在这里暴露
    console.error(`\n[跳过] 专业 ${id} 读取失败：${e.message}`)
    continue
  }
  summaries.push(report(pack))
}

// 跨专业汇总：只在跑了不止一个专业时打印，单专业时上面的报告已经够了
if (summaries.length > 1) {
  console.log('')
  console.log('='.repeat(78))
  console.log('全部专业汇总')
  for (const s of summaries) {
    const mark = s.dead.length === 0 ? 'OK' : `死结局 ${s.dead.length} 个`
    console.log(`  ${pad(s.major, 8)} 结局覆盖 ${s.covered} / ${s.total}　${mark}`)
    for (const name of s.dead) console.log(`      ${name}`)
  }
}
