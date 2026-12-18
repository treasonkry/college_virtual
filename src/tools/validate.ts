import {
  ActionsFileSchema,
  CardsFileSchema,
  CoursesSchema,
  EndingsFileSchema,
  EndingsFileSchema as EFS,
  EventsFileSchema,
  GlossarySchema,
  ItemsFileSchema,
  MetaSchema,
  MilestonesSchema,
  PackSchema,
  StatsFileSchema,
} from '../registry/pack.schema'
import { listMajorIds, readCommonRaw, readMajorRaw } from '../registry/load-node'
import { assemblePack } from '../registry/assemble'
import type { EventConfig, GameState, RuntimePack, StatKey } from '../engine/types'
import {
  availableActions,
  createInitialState,
  endTurn,
  isTermTurn,
  resolveOption,
  runTurn,
  selectableOptionIndices,
} from '../engine/resolve'
import { filterEvents } from '../engine/sampler'
import { hashSeed, mulberry32 } from '../engine/rng'
import { fillTurn } from './plan'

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
const commonEventsFile = soft(EventsFileSchema, common.events, 'common/events.json')
// 随机事件池：可选文件，结构与 events.json 相同。校验阶段就合并成一个池，
// 后面的「id 唯一 / 死内容 / 严格优于 / flag 收集 / 剧情线」检查自动覆盖它，
// 不需要每处再写一遍。
const randomEventsFile = soft(
  EventsFileSchema,
  (common as any).randomEvents ?? { schemaVersion: 1, events: [] },
  'common/random-events.json'
)
const commonEvents = commonEventsFile
  ? {
      ...commonEventsFile,
      events: [...commonEventsFile.events, ...(randomEventsFile?.events ?? [])],
    }
  : null
const commonEndings = soft(EndingsFileSchema, common.endings, 'common/endings.json')
const commonCards = soft(
  CardsFileSchema,
  (common as any).cards ?? { schemaVersion: 1, cards: [] },
  'common/cards.json'
)
const commonItems = soft(
  ItemsFileSchema,
  (common as any).items ?? { schemaVersion: 1, items: [] },
  'common/items.json'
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

// 收集墙按结局 id 去重，不带专业。两个专业写出同一个 id，后一个会把前一个的解锁当成自己的。
const endingOwners = new Map<string, string>()
for (const [id, p] of Object.entries(packs)) {
  for (const ending of p.endings?.endings ?? []) {
    if (typeof ending?.id !== 'string' || !ending.id) continue
    const prev = endingOwners.get(ending.id)
    if (prev) {
      fail(`结局 id "${ending.id}" 同时出现在 majors/${prev} 与 majors/${id}，收集墙会串台。请给专属结局加上专业前缀`)
    } else {
      endingOwners.set(ending.id, id)
    }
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
/**
 * 允许「有 gate 声明但没有事件认领」的回合。
 *
 * **ADR 0019 之后为空集**：原本只为 T16「终局结算」开的口子，因为删掉 T16 后
 * 所有 11 个 gate 回合（T1/2/3/4/5/7/9/11/12/13/15）都必须有事件认领。
 *
 * 保留这个常量的形式而不是删掉整个判断，是为了让「将来确实需要豁免某回合」时有地方加 ——
 * 但**不要因为「补个事件也行」就把它扩成通用规则**，否则真正的漏事件会被这条口子静默吞掉。
 */
const GATE_EXEMPT_TURNS = new Set<number>([])

const gates = new Set<number>(
  (milestones?.turns ?? [])
    .filter((t: any) => t.gate && !GATE_EXEMPT_TURNS.has(t.turn))
    .map((t: any) => t.turn)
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
  // 反向：事件声明了 gateTurn，但里程碑对应回合没有 gate 声明。
  // 只查正向会漏掉这种不一致 —— 事件自称必出，里程碑表却不认，两者会静默漂移。
  for (const e of [...(commonEvents?.events ?? []), ...p.events.events]) {
    if (typeof (e as any).gateTurn !== 'number') continue
    const m = (milestones?.turns ?? []).find((t: any) => t.turn === e.gateTurn)
    if (m && !m.gate) {
      fail(`${id}: 事件 ${e.id} 声明了 gateTurn ${e.gateTurn}，但 milestones 该回合没有 gate 声明`)
    }
    // gateTurn 必须落在自己的可抽回合内。否则 filterEvents 会先把它过滤掉，
    // 「必出事件」静默变成永远不出 —— 里程碑改了、turnRange 忘了改就是这种。
    if (e.gateTurn < e.turnRange[0] || e.gateTurn > e.turnRange[1]) {
      fail(
        `${id}: 事件 ${e.id} 的 gateTurn ${e.gateTurn} 不在 turnRange [${e.turnRange[0]}, ${e.turnRange[1]}] 内，永远抽不到`
      )
    }
  }
  // 剧情线的第 2 幕起不该带 gateTurn：带了就变成「关不掉的假选择」，玩家的 close 失效。
  // 节点回合必须由中立事件承接，剧情线只在后续事件位由线锁推进（见 sampler.drawNextEvent）。
  // 现阶段是 warn 而不是 fail：cs_study / cs_career 两条线还没拆，等补齐中立节点事件后改 fail。
  for (const e of [...(commonEvents?.events ?? []), ...p.events.events]) {
    if (typeof e.step === 'number' && e.step >= 2 && typeof (e as any).gateTurn === 'number') {
      warn(
        `${id}: 剧情线事件 ${e.id} 是 step${e.step}，却声明了 gateTurn ${e.gateTurn} —— 玩家 close 后这一幕照演（假选择）。应让中立节点事件承接 gateTurn`
      )
    }
  }
  // 可重复事件没写冷却，会连续重复出现
  for (const e of [...(commonEvents?.events ?? []), ...p.events.events]) {
    if (e.repeatable && typeof e.cooldown !== 'number') {
      warn(`${id}: 事件 ${e.id} 声明了 repeatable 但没有 cooldown，可能连续重复`)
    }
  }
  // 精力恢复供给（ADR 0014）：`rest` 删除后，恢复精力只能靠事件选项。
  // 若没有任何「可重复 + 带 energy > 0 选项」的事件，玩家的精力只靠 endTurn 的固定恢复，
  // 每回合实际只能点 1~2 个活动 —— 这不是崩，但会让属性天花板静默掉一大截，
  // 而且从 validate 的其他规则里完全看不出来。
  const recoveryEvents = [...(commonEvents?.events ?? []), ...p.events.events].filter(
    (e) => e.repeatable && e.options.some((o: any) => (o.effects?.energy ?? 0) > 0)
  )
  if (recoveryEvents.length === 0) {
    fail(`${id}: 没有任何「可重复 + 带精力恢复选项」的事件，而 rest 行动已删除（ADR 0014）—— 精力将无处恢复`)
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
/**
 * 模拟策略：声明「想练什么属性」，由共享的 `fillTurn` 自己找对应行动（ADR 0018）。
 *
 * 这里原先写死了 `['study', 'coding']` 这类 cs 专属 id —— 新增专业时那些 id 不存在，
 * 策略会静默退化成「什么都不做」，而这段模拟正是用来判断「事件能不能抽到」的依据，
 * 退化的结果是**误报死内容**，且不报任何错。
 */
const SIM_STRATEGIES: StatKey[][] = [['engineering'], ['research'], ['social']]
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
        // 假期不安排活动（ADR 0018）：`availableActions` 已按 term 过滤，
        // 假期只剩 `vacationOk` 的行动（目前只有 loan）。
        const acts = isTermTurn(st, pack)
          ? fillTurn(strategy, avail, st, pack)
          : avail.filter((id) => {
              const a = pack.actions.find((x) => x.id === id)
              return !!a && a.vacationOk
            })
        const result = runTurn(st, acts, pack)
        st = result.state
        for (const e of result.events) {
          seen.add(e.id)
          if (e.id === 'fallback_blank') blanks++
          st = resolveOption(st, e, pickSelectableOption(st, e, reachRng), pack)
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
 * 那一幕会被节点事件抢占，可能永远不出现。
 *
 * 例外：`step >= 2` 的线事件由节点回合的**后续事件位**承接（`drawNextEvent` 里线锁优先），
 * 不再和 gate 抢第一个槽位，因此不算风险 —— 它们本来就应该落在节点回合上。
 * 只有 step1（开线那一幕）仍按普通事件参与加权轮盘，压在 gate 回合上才会被抢。
 */
for (const [id, pack] of Object.entries(runtime)) {
  const gateTurns = [...gates]
  for (const e of pack.events) {
    if (!e.line || typeof e.step !== 'number') continue
    if (e.step >= 2) continue
    for (const g of gateTurns) {
      if (g >= e.turnRange[0] && g <= e.turnRange[1] && e.gateTurn !== g) {
        warn(`${id}: 剧情线事件 ${e.id} 的可抽回合覆盖了节点回合 ${g}，这一幕可能被节点事件抢占`)
      }
    }
  }
}

// ---------- 5. Flag 引用与结局可达 ----------
console.log('[5/6] Flag 引用与结局可达')
/**
 * 引擎内部维护的 flag：不在任何 JSON 里声明 `addFlags`，但由 resolve.ts 在
 * endTurn / runTurn 里更新。校验「flag 有没有写入方」时必须把它们算进去，
 * 否则「账户见底」这类依赖引擎计数的结局会被误报成永远不可达。
 */
const ENGINE_FLAGS = new Set(['debt_turns'])
/** 全专业累计用到的行李 id：跨专业判断死行李，避免每个专业重复报同一件 */
const usedItems = new Set<string>()
/** 行李池是 common 专属，与专业无关，循环外算一次 */
const itemPool = new Set<string>((commonItems?.items ?? []).map((i: any) => i.id as string))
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
    // 分档检定的每一档都可能写 flag，同样要算写入方
    for (const t of a.check?.tiers ?? []) {
      Object.keys((t as any).addFlags ?? {}).forEach((f) => written.add(f))
    }
  }
  // 引擎自己维护的 flag（不在任何 JSON 里写，由 resolve.ts 的 endTurn 更新）。
  // 不列进来会被误报成「永远不可能满足」——它确实没有任何事件/行动写入。
  for (const f of ENGINE_FLAGS) written.add(f)

  for (const e of events) {
    collectFlags(e.condition, referenced)
    // weightFlag 是读取方：推掉兼职后靠它压低权重。漏计会把这条 flag 报成只写不读，
    // 或者反过来，事件引用了从没写入的 flag 却不报错。
    if (typeof e.weightFlag?.flag === 'string' && e.weightFlag.flag) referenced.add(e.weightFlag.flag)
    // 选项级条件也要算引用方，否则「只在选项条件里读的 flag」会被误报成死线索
    for (const o of e.options) collectFlags((o as any).condition, referenced)
  }
  for (const a of actions) collectFlags(a.unlockCondition, referenced)
  for (const e of endings) collectFlags(e.condition, referenced)

  for (const f of referenced) {
    if (!written.has(f)) fail(`${id}: 条件里引用了 flag "${f}"，但没有任何事件或行动会写入它（永远不可能满足）`)
  }
  for (const f of written) {
    if (!referenced.has(f)) warn(`${id}: flag "${f}" 只有写入、从没被读取（死线索）`)
  }

  // 行李引用：requireItem / { item } 引用了不存在的 id 时，选项永远置灰且不报错；
  // 池子里从没被任何地方引用的行李是死内容。validate 原先只查 flag，不查行李。
  for (const e of events) {
    for (const o of e.options) {
      if (!o.requireItem) continue
      usedItems.add(o.requireItem)
      if (!itemPool.has(o.requireItem)) {
        fail(`${id}: 事件 ${e.id} 的选项引用了不存在的行李 "${o.requireItem}"（该选项永远置灰）`)
      }
    }
  }
  const allConds = [
    ...events.map((e: any) => e.condition),
    ...events.flatMap((e: any) => e.options.map((o: any) => o.condition)),
    ...actions.map((a: any) => a.unlockCondition),
  ]
  for (const c of allConds) {
    for (const iid of collectItems(c)) {
      usedItems.add(iid)
      if (!itemPool.has(iid)) {
        fail(`${id}: 条件里引用了不存在的行李 "${iid}"（该条件永远不成立）`)
      }
    }
  }

  // 分档检定的语义检查：schema 只挡了「至少 2 档」，这里补三类运行时会算错的配置。
  for (const a of actions) {
    const tiers = a.check?.tiers
    if (!tiers || tiers.length === 0) continue

    // 1) 所有档位 baseChance 全 0：概率会退化成等分，作者大概率把「概率」当「权重」写错了
    if (tiers.every((t: any) => (t.baseChance ?? 0) === 0)) {
      fail(`${id}: 行动 ${a.id} 的所有档位 baseChance 都是 0，概率会退化成等分。至少要有一档 > 0`)
    }

    // 2) 所有档位都没收益也没钱：抽了档但什么也不发生，玩家会觉得白点
    const anyReward = tiers.some(
      (t: any) =>
        Object.keys(t.effects ?? {}).length > 0 ||
        Object.keys(t.addFlags ?? {}).length > 0 ||
        typeof t.money === 'number'
    )
    if (!anyReward) {
      warn(`${id}: 行动 ${a.id} 的分档里没有任何档位给收益/flag/金钱，玩家抽完什么也不会发生`)
    }

    // 3) 同名档位：概率会分开算，但玩家看到两个「三等奖」会以为显示错了
    const labels = tiers.map((t: any) => t.label)
    if (new Set(labels).size !== labels.length) {
      fail(`${id}: 行动 ${a.id} 的分档有重名档位（${labels.join(' / ')}），玩家无法区分`)
    }
  }

  // 「严格优于」选项：同一事件内，若 A 在每个属性维度上都不差于 B、且至少一项更好，
  // 则 B 是死选项 —— 玩家永远选 A，这个选项形同不存在（ADR 0007 原则 3）。
  // 只比较「始终可见」的选项：带 requireItem / condition 的不会同时出现，不构成竞争。
  for (const e of events) {
    const fixed = e.options.filter((o: any) => !o.requireItem && !o.condition)
    for (const a of fixed) {
      for (const b of fixed) {
        if (a === b) continue
        if (isStrictlyBetter(a, b)) {
          fail(
            `${id}: 事件 ${e.id} 里「${a.text}」严格优于「${b.text}」——「${b.text}」是死选项，必须改（ADR 0007 原则 3）`
          )
        }
      }
    }
  }

  // 结局不可达：条件里的属性阈值超出 [min, max]
  const bounds = new Map((statsFile?.items ?? []).map((s: any) => [s.key, s]))
  for (const e of endings) {
    // 条件恒真的结局必须标 fallback。不标它就会留在通用/专业层，
    // 靠结构抢掉所有更具体的结局（实测「保研未果」吃掉 91/108 局、`ending_grad_normal` 吞掉全部考公流）。
    if (isTriviallyTrue(e.condition) && !e.fallback) {
      fail(
        `${id}: 结局 ${e.id} 的条件恒真（{ all: [] }），必须标 "fallback": true，否则会抢掉所有更具体的结局`
      )
    }
    // 反向提醒：标了 fallback 却不是兜底语义，容易被误判成「永远轮不到」
    if (e.fallback && !isTriviallyTrue(e.condition) && e.priority > 50) {
      warn(`${id}: 结局 ${e.id} 标了 fallback 但 priority ${e.priority} 偏高，确认它确实是保底语义`)
    }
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

  // 科普卡：每个结局必须挂卡。common 与专业包按 id 合并，同 id 是覆盖不是重复
  // （与 assemble.ts 一致）。同一份文件里的 id 仍然不能撞。
  const cardIds = new Set<string>()
  for (const c of (commonCards as any)?.cards ?? []) {
    if (cardIds.has(c.id)) fail(`${id}: 科普卡 id 重复 —— ${c.id}`)
    cardIds.add(c.id)
  }
  const majorCardIds = new Set<string>()
  for (const c of majorCards[id]?.cards ?? []) {
    if (majorCardIds.has(c.id)) fail(`${id}: 科普卡 id 重复 —— ${c.id}`)
    majorCardIds.add(c.id)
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

// 行李池里未被任何选项引用的报警：12 件里只有少数有专属钩子，开局的 12 选 4 就是假选择。
// 这条 warn 是用来防止「补了道具池但没接内容」的半成品状态。
for (const iid of itemPool) {
  if (!usedItems.has(iid)) warn(`行李 "${iid}" 从没被任何选项或条件引用（开局选它是假选择）`)
}

/**
 * 术语表的误伤检查（ADR 0018）。
 *
 * `localize()` 是字符串替换：命中就换、没命中原样返回。
 * 代价是可能误伤 —— 「社团」出现在「社团活动中心」这个专有名词里也会被换掉。
 *
 * 这里只报 warn 不 fail：误伤是内容问题，不是结构错误，而且是否真的误伤
 * 需要人读一遍文案才能判断。出现次数是唯一的量化信号。
 */
for (const [id, raw] of Object.entries(packs)) {
  const glossary: Record<string, string> = (raw as any).glossary?.map ?? {}
  const keys = Object.keys(glossary)
  if (keys.length === 0) continue
  const texts: string[] = []
  for (const e of [...(commonEvents?.events ?? []), ...(raw as any).events.events]) {
    texts.push(e.title, e.description)
    for (const o of e.options) texts.push(o.text, o.feedback)
  }
  const haystack = texts.join('\n')
  for (const key of keys) {
    if (key.length < 2 || key.length > 4) {
      warn(`${id}: 术语表的 key "${key}" 长度 ${key.length}，建议 2~4 字（太短易误伤、太长难命中）`)
    }
    const hits = haystack.split(key).length - 1
    if (hits > 20) {
      warn(`${id}: 术语表的 key "${key}" 在文案里出现 ${hits} 次，可能误伤专有名词，考虑换更精确的词`)
    }
  }
}

/**
 * 条件是否「恒真」（不需要任何状态就成立）。
 * 只认 `{ all: [] }` 这一种写法 —— 它是配置里约定的兜底形态；
 * `{ any: [] }` 恒假、嵌套里的空集合不做推断，避免误判。
 */
function isTriviallyTrue(c: any): boolean {
  return !!c && typeof c === 'object' && Array.isArray(c.all) && c.all.length === 0
}

function collectFlags(c: any, out: Set<string>): void {
  if (!c || typeof c !== 'object') return
  if (typeof c.flag === 'string') out.add(c.flag)
  for (const k of ['all', 'any']) if (Array.isArray(c[k])) c[k].forEach((x: any) => collectFlags(x, out))
  if (c.not) collectFlags(c.not, out)
}

/**
 * A 是否「严格优于」B：在每一个属性维度上都不差于 B，且至少一个维度更好。
 * 只比较 effects，不看反馈文案 —— 文案差异不能弥补数值上的死选项。
 */
/**
 * A 是否「严格优于」B：A 在每个维度上都不差于 B，且至少一项更好。
 *
 * 维度不止属性：flag 与 lineAction 同样是选项的价值。
 * - **flag**：B 写了 A 没写的 flag，说明 B 有一条 A 拿不到的线索（例如「跟家里更近」
 *   这种结局门槛），A 就不算全面更优。漏掉这一维会把有真实差异的选项误判成死选项。
 * - **lineAction**：`advance` 与 `close` 是两种不同后果（推进剧情 vs 断线），
 *   数值上不可比。把「放弃」判成「努力的弱化版」正是 ADR 0007 要修的旧问题。
 */
function isStrictlyBetter(a: any, b: any): boolean {
  const keys = ['gpa', 'energy', 'money', 'engineering', 'research', 'social']
  let better = false
  for (const k of keys) {
    const va = a.effects?.[k] ?? 0
    const vb = b.effects?.[k] ?? 0
    if (va < vb) return false
    if (va > vb) better = true
  }
  // B 有 A 没有的 flag（或计数更高）→ A 少了这条线索，不算全面更优
  const fa = a.addFlags ?? {}
  const fb = b.addFlags ?? {}
  for (const f of Object.keys(fb)) {
    const va = fa[f] ?? 0
    const vb = fb[f] ?? 0
    if (va < vb) return false
    if (va > vb) better = true
  }
  // advance / close 不可比
  if ((a.lineAction ?? '') !== (b.lineAction ?? '')) return false
  return better
}

/** 递归收集 `{ item: "xxx" }` 条件里引用的行李 id */
function collectItems(c: any, out = new Set<string>()): Set<string> {
  if (!c || typeof c !== 'object') return out
  if (typeof c.item === 'string') out.add(c.item)
  for (const k of ['all', 'any']) if (Array.isArray(c[k])) c[k].forEach((x: any) => collectItems(x, out))
  if (c.not) collectItems(c.not, out)
  return out
}

/**
 * 模拟时随机选一个「当前真的能选」的选项。
 * 不可选的（缺行李 / 条件不满足）会让 resolveOption 抛错，随机命中就崩掉，
 * 所以先取可选下标再掷骰。判定复用 engine 的 selectableOptionIndices，避免三处漂移。
 */
function pickSelectableOption(s: GameState, e: EventConfig, rng: () => number): number {
  const selectable = selectableOptionIndices(s, e)
  if (selectable.length === 0) return 0
  return selectable[Math.floor(rng() * selectable.length)]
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
// 豁免项非空时显式说出来：否则后来者看到某回合有 gate 却没事件，会误判成漏了内容。
// ADR 0019 之后这个集合是空的（删掉 T16 后所有 gate 都必须有认领方），所以默认不打印。
if (GATE_EXEMPT_TURNS.size > 0) {
  console.log(
    `说明：T${[...GATE_EXEMPT_TURNS].sort((a, b) => a - b).join(' / T')} 的 gate 由结局判定承接，不要求事件认领`
  )
}
if (errors === 0) {
  console.log(`通过：${majors.length} 个专业，${warns} 条提醒`)
  process.exit(0)
} else {
  console.error(`失败：${errors} 条错误，${warns} 条提醒`)
  process.exit(1)
}
