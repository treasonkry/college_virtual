import {
  ActionsFileSchema,
  CardsFileSchema,
  CoursesSchema,
  EndingsFileSchema,
  EndingsFileSchema as EFS,
  EventsFileSchema,
  GlossarySchema,
  MetaSchema,
  MilestonesSchema,
  PackSchema,
  StatsFileSchema,
} from '../registry/pack.schema'
import { listMajorIds, readCommonRaw, readMajorRaw } from '../registry/load-node'
import { assemblePack } from '../registry/assemble'
import type { RuntimePack } from '../engine/types'
import { availableActions, createInitialState, endTurn, resolveOption, runTurn } from '../engine/resolve'
import { filterEvents } from '../engine/sampler'
import { hashSeed, mulberry32 } from '../engine/rng'

/**
 * 内容校验器 —— 整套方案里性价比最高的一段代码。
 * 用法：npm run validate
 * 它拦的是「不报错但游戏坏了」的问题：拼错的 flag、永远抽不到的事件、走不完的剧情线。
 */

let errors = 0
let warns = 0
const fail = (msg: string) => {
  errors++
  console.error(`  ✗ ${msg}`)
}
const warn = (msg: string) => {
  warns++
  console.warn(`  ! ${msg}`)
}

const soft = (schema: { safeParse: (v: unknown) => any }, value: unknown, name: string) => {
  const r = schema.safeParse(value)
  if (!r.success) {
    for (const issue of r.error.issues) fail(`${name}: ${issue.path.join('.')} ${issue.message}`)
    return null
  }
  return r.data
}

// ---------- 1. 共享池结构 ----------
console.log('[1/6] 共享池结构')
const common = readCommonRaw()
const statsFile = soft(StatsFileSchema, common.stats, 'common/stats.json')
const milestones = soft(MilestonesSchema, common.milestones, 'common/milestones.json')
soft(ActionsFileSchema, common.actions, 'common/actions.json')
const commonEvents = soft(EventsFileSchema, common.events, 'common/events.json')
const commonEndings = soft(EndingsFileSchema, common.endings, 'common/endings.json')
const commonCards = soft(
  CardsFileSchema,
  (common as any).cards ?? { schemaVersion: 1, cards: [] },
  'common/cards.json'
)

// ---------- 2. 每个专业的结构 ----------
console.log('[2/6] 专业包结构')
const majors = listMajorIds()
if (majors.length === 0) fail('majors/ 下没有任何专业')
const packs: Record<string, any> = {}
/** 专业专属科普卡（可选文件），与 packs 分开存 */
const majorCards: Record<string, any> = {}
for (const id of majors) {
  let raw: any
  try {
    raw = readMajorRaw(id)
  } catch (e: any) {
    fail(`majors/${id}: 读文件失败（${e.message}）`)
    continue
  }
  soft(MetaSchema, raw.meta, `majors/${id}/meta.json`)
  soft(CoursesSchema, raw.courses, `majors/${id}/courses.json`)
  soft(ActionsFileSchema, raw.actions, `majors/${id}/actions.json`)
  soft(EventsFileSchema, raw.events, `majors/${id}/events.json`)
  soft(EFS, raw.endings, `majors/${id}/endings.json`)
  soft(GlossarySchema, raw.glossary, `majors/${id}/glossary.json`)
  const mc = soft(
    CardsFileSchema,
    raw.cards ?? { schemaVersion: 1, cards: [] },
    `majors/${id}/cards.json`
  )
  if (mc) majorCards[id] = mc

  const merged = soft(
    PackSchema,
    { meta: raw.meta, courses: raw.courses, actions: raw.actions, events: raw.events, endings: raw.endings, glossary: raw.glossary },
    `majors/${id}（合并）`
  )
  if (merged) {
    if (merged.meta.id !== id) fail(`majors/${id}/meta.json 的 id 是 "${merged.meta.id}"，与目录名不一致`)
    packs[id] = merged
  }
}

// ---------- 3. id 唯一性 ----------
console.log('[3/6] id 唯一性')
for (const [id, p] of Object.entries(packs)) {
  const all = [
    ...(common.actions as any).actions.map((a: any) => a.id),
    ...p.actions.actions.map((a: any) => a.id),
    ...(commonEvents?.events ?? []).map((e: any) => e.id),
    ...p.events.events.map((e: any) => e.id),
    ...(commonEndings?.endings ?? []).map((e: any) => e.id),
    ...p.endings.endings.map((e: any) => e.id),
  ]
  const seen = new Set<string>()
  for (const i of all) {
    if (seen.has(i)) fail(`${id}: id 重复 —— ${i}`)
    seen.add(i)
  }
}

/** 用与页面完全相同的装配逻辑构建运行时包，后面的检查都基于它 */
const runtime: Record<string, RuntimePack> = {}
for (const [id, p] of Object.entries(packs)) {
  try {
    runtime[id] = assemblePack(id, common as any, {
      meta: p.meta,
      courses: p.courses.rows,
      actions: p.actions.actions,
      events: p.events.events,
      endings: p.endings.endings,
      glossary: p.glossary.map,
      cards: majorCards[id]?.cards ?? [],
    })
  } catch (e: any) {
    fail(`majors/${id}: 装配失败（${e.message}）`)
  }
}

// ---------- 4. 剧情线、节点闸门与空池 ----------
console.log('[4/6] 剧情线、节点闸门与空池')
// 第 16 回合的 gate 由结局判定承接，不需要独立事件认领（见 docs/开发方案.md §5）
const gates = new Set(
  (milestones?.turns ?? []).filter((t: any) => t.gate && t.turn !== 16).map((t: any) => t.turn)
)
for (const [id, p] of Object.entries(packs)) {
  const byLine: Record<string, any[]> = {}
  for (const e of [...(commonEvents?.events ?? []), ...p.events.events]) {
    if (e.line) (byLine[e.line] ??= []).push(e)
  }
  for (const [line, list] of Object.entries(byLine)) {
    const steps = list.map((e) => e.step).sort((a, b) => a - b)
    steps.forEach((s, i) => {
      if (s !== i + 1) fail(`${id}: 剧情线 ${line} 的 step 不连续，期望 ${i + 1}，实际 ${s}`)
    })
    for (let i = 1; i < list.length; i++) {
      const prev = list.find((e) => e.step === i)
      const next = list.find((e) => e.step === i + 1)
      if (prev && next && next.turnRange[0] <= prev.turnRange[0]) {
        fail(`${id}: 剧情线 ${line} 的 step${i + 1} 起始回合不晚于 step${i}，永远抽不到`)
      }
    }
    // 每一步都必须表态，否则「选了不推进」会把线卡在中间，收口率算不出来
    const lastStep = Math.max(...list.map((e) => e.step))
    for (const e of list) {
      for (const o of e.options) {
        if (!o.lineAction) {
          fail(`${id}: 剧情线 ${line} 的 ${e.id} 有选项没写 lineAction（advance 或 close）`)
        } else if (e.step === lastStep && o.lineAction !== 'advance') {
          fail(`${id}: 剧情线 ${line} 的 ${e.id} 是最后一步，选项应当 advance 收口`)
        }
      }
    }
  }
  const claimed = new Set(
    [...(commonEvents?.events ?? []), ...p.events.events].map((e: any) => e.gateTurn).filter(Boolean)
  )
  for (const g of gates) {
    if (!claimed.has(g)) fail(`${id}: 第 ${g} 回合是节点回合，但没有事件认领 gateTurn`)
  }
  // 可重复事件没写冷却，会连续重复出现
  for (const e of [...(commonEvents?.events ?? []), ...p.events.events]) {
    if (e.repeatable && typeof e.cooldown !== 'number') {
      warn(`${id}: 事件 ${e.id} 声明了 repeatable 但没有 cooldown，可能连续重复`)
    }
  }
}

/**
 * 空池检测：随机 1000 组状态，任何回合候选池为空都算失败。
 * 空池意味着这一回合只能吃 FALLBACK 空白事件 —— 能跑完，但没有内容。
 * 学期回合靠 gate 事件兜住，假期回合靠可重复的假期调剂事件兜住。
 */
const EMPTY_SAMPLES = 1000
for (const [id, pack] of Object.entries(runtime)) {
  const rng = mulberry32(hashSeed(`validate:${id}`))
  let empty = 0
  const emptyTurns = new Set<number>()
  for (let n = 0; n < EMPTY_SAMPLES; n++) {
    const st = createInitialState(`v${n}`, pack)
    st.turn = 1 + Math.floor(rng() * pack.milestones.length)
    for (const def of pack.stats) {
      const span = def.max - def.min
      st.stats[def.key] = Math.round((def.min + rng() * span) * 100) / 100
    }
    st.turnsSinceMain = Math.floor(rng() * 3)

    const milestone = pack.milestones.find((m) => m.turn === st.turn)
    if (!milestone) continue
    const pool = pack.events.filter((e) => !e.termType || e.termType === milestone.term)
    if (filterEvents(st, pool).length === 0) {
      empty++
      emptyTurns.add(st.turn)
    }
  }
  if (empty > 0) {
    const turns = [...emptyTurns].sort((a, b) => a - b).join(', ')
    fail(`${id}: ${EMPTY_SAMPLES} 组随机状态里有 ${empty} 次候选池为空（回合 ${turns}），这些回合只会出空白事件`)
  }
}

/**
 * 事件可达性：多策略跑完整局，非可重复事件一次都没出现 → fail。
 *
 * 空池检查只证明「这一回合抽得到东西」，不证明「每条内容都抽得到」：
 * `daily_canteen` / `daily_library` 就这么在 1200 局里 0 次触发，而 validate 报 0 错。
 */
const SIM_GAMES = 120
const SIM_STRATEGIES: string[][] = [
  ['study', 'coding', 'rest'],
  ['coding', 'cs_oj', 'parttime'],
  ['kaoyan', 'club', 'rest'],
]
for (const [id, pack] of Object.entries(runtime)) {
  const seen = new Set<string>()
  const reachRng = mulberry32(hashSeed(`reach:${id}`))
  let blanks = 0
  for (const strategy of SIM_STRATEGIES) {
    for (let n = 0; n < SIM_GAMES; n++) {
      let st = createInitialState(`r${n}`, pack)
      let guard = 0
      while (st.turn <= pack.milestones.length && guard++ < 40) {
        const avail = availableActions(st, pack).map((a) => a.id)
        const acts = strategy.filter((x) => avail.includes(x)).slice(0, st.ap)
        const result = runTurn(st, acts.length > 0 ? acts : [avail[0]], pack)
        st = result.state
        for (const e of result.events) {
          seen.add(e.id)
          if (e.id === 'fallback_blank') blanks++
          st = resolveOption(st, e, Math.floor(reachRng() * e.options.length), pack)
        }
        st = endTurn(st, pack)
      }
    }
  }
  const total = SIM_GAMES * SIM_STRATEGIES.length
  if (blanks > 0) {
    fail(`${id}: ${total} 局模拟里出现 ${blanks} 次空白兜底事件（有回合抽不到内容了）`)
  }
  // 可重复事件也要查：它们同样可能因为回合区间写错、cooldown 过大而永远抽不到
  for (const e of pack.events) {
    if (!seen.has(e.id)) fail(`${id}: 事件 ${e.id} 在 ${total} 局模拟里一次都没出现（死内容）`)
  }
}

/**
 * 剧情线 × 节点回合重叠：非 gate 的线事件若可抽到某个 gate 回合，
 * 那一幕会被节点事件抢占（现在 gate 排在抽样第一位），可能永远不出现。
 */
for (const [id, pack] of Object.entries(runtime)) {
  const gateTurns = [...gates]
  for (const e of pack.events) {
    if (!e.line || typeof e.step !== 'number') continue
    for (const g of gateTurns) {
      if (g >= e.turnRange[0] && g <= e.turnRange[1] && e.gateTurn !== g) {
        warn(`${id}: 剧情线事件 ${e.id} 的可抽回合覆盖了节点回合 ${g}，这一幕可能被节点事件抢占`)
      }
    }
  }
}

// ---------- 5. Flag 引用与结局可达 ----------
console.log('[5/6] Flag 引用与结局可达')
for (const [id, p] of Object.entries(packs)) {
  const written = new Set<string>()
  const referenced = new Set<string>()

  const events = [...(commonEvents?.events ?? []), ...p.events.events]
  const actions = [...((common.actions as any).actions ?? []), ...p.actions.actions]
  const endings = [...p.endings.endings, ...(commonEndings?.endings ?? [])]

  // 共享池也要收集，否则「只在 common 里写的 flag」会被当成不存在
  for (const e of events) for (const o of e.options) Object.keys(o.addFlags ?? {}).forEach((f) => written.add(f))
  for (const a of actions) {
    Object.keys(a.addFlags ?? {}).forEach((f) => written.add(f))
    // 检定成功才写的 flag 也算写入方，否则会被误报成「永远不可能满足」
    Object.keys(a.check?.addFlags ?? {}).forEach((f) => written.add(f))
  }

  for (const e of events) collectFlags(e.condition, referenced)
  for (const a of actions) collectFlags(a.unlockCondition, referenced)
  for (const e of endings) collectFlags(e.condition, referenced)

  for (const f of referenced) {
    if (!written.has(f)) fail(`${id}: 条件里引用了 flag "${f}"，但没有任何事件或行动会写入它（永远不可能满足）`)
  }
  for (const f of written) {
    if (!referenced.has(f)) warn(`${id}: flag "${f}" 只有写入、从没被读取（死线索）`)
  }

  // 结局不可达：条件里的属性阈值超出 [min, max]
  const bounds = new Map((statsFile?.items ?? []).map((s: any) => [s.key, s]))
  for (const e of endings) {
    const conds: { stat: string; op: string; value: number }[] = []
    collectStatConds(e.condition, conds)
    for (const c of conds) {
      const def: any = bounds.get(c.stat)
      if (!def) continue
      const impossible =
        (c.op === '>=' && c.value > def.max) ||
        (c.op === '>' && c.value >= def.max) ||
        (c.op === '<=' && c.value < def.min) ||
        (c.op === '<' && c.value <= def.min)
      if (impossible) {
        warn(`${id}: 结局 ${e.id} 要求 ${c.stat} ${c.op} ${c.value}，超出属性区间 [${def.min}, ${def.max}]，永远不成立`)
      }
    }
  }

  // 科普卡：每个结局必须挂卡（产品硬约束），卡必须存在且被引用
  const cardIds = new Set<string>()
  for (const c of [...((commonCards as any)?.cards ?? []), ...(majorCards[id]?.cards ?? [])]) {
    if (cardIds.has(c.id)) fail(`${id}: 科普卡 id 重复 —— ${c.id}`)
    cardIds.add(c.id)
  }
  const referencedCards = new Set<string>()
  for (const e of endings) {
    if (!e.cardId) {
      fail(`${id}: 结局 ${e.id} 没有 cardId，结局页挂不上科普卡`)
      continue
    }
    referencedCards.add(e.cardId)
    if (!runtime[id]?.cards?.[e.cardId]) {
      fail(`${id}: 结局 ${e.id} 的 cardId "${e.cardId}" 在 cards.json 里找不到`)
    }
  }
  for (const cid of cardIds) {
    if (!referencedCards.has(cid)) warn(`${id}: 科普卡 "${cid}" 没有被任何结局引用`)
  }
}

function collectFlags(c: any, out: Set<string>): void {
  if (!c || typeof c !== 'object') return
  if (typeof c.flag === 'string') out.add(c.flag)
  for (const k of ['all', 'any']) if (Array.isArray(c[k])) c[k].forEach((x: any) => collectFlags(x, out))
  if (c.not) collectFlags(c.not, out)
}

function collectStatConds(c: any, out: { stat: string; op: string; value: number }[]): void {
  if (!c || typeof c !== 'object') return
  if (typeof c.stat === 'string' && typeof c.op === 'string' && typeof c.value === 'number') {
    out.push({ stat: c.stat, op: c.op, value: c.value })
  }
  for (const k of ['all', 'any']) if (Array.isArray(c[k])) c[k].forEach((x: any) => collectStatConds(x, out))
  if (c.not) collectStatConds(c.not, out)
}

// ---------- 6. 汇总 ----------
console.log('')
if (errors === 0) {
  console.log(`通过：${majors.length} 个专业，${warns} 条提醒`)
  process.exit(0)
} else {
  console.error(`失败：${errors} 条错误，${warns} 条提醒`)
  process.exit(1)
}
