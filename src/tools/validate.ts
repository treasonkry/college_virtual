import {
  ActionsFileSchema,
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

/**
 * 内容校验器 —— 整套方案里性价比最高的一段代码。
 * 用法：npm run validate（需要在 package.json 里加 "validate": "tsx src/tools/validate.ts"）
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
console.log('[1/5] 共享池结构')
const common = readCommonRaw()
soft(StatsFileSchema, common.stats, 'common/stats.json')
const milestones = soft(MilestonesSchema, common.milestones, 'common/milestones.json')
soft(ActionsFileSchema, common.actions, 'common/actions.json')
const commonEvents = soft(EventsFileSchema, common.events, 'common/events.json')
const commonEndings = soft(EndingsFileSchema, common.endings, 'common/endings.json')

// ---------- 2. 每个专业的结构 ----------
console.log('[2/5] 专业包结构')
const majors = listMajorIds()
if (majors.length === 0) fail('majors/ 下没有任何专业')
const packs: Record<string, any> = {}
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
console.log('[3/5] id 唯一性')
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

// ---------- 4. 剧情线连续性与节点闸门 ----------
console.log('[4/5] 剧情线与节点闸门')
const gates = new Set((milestones?.turns ?? []).filter((t: any) => t.gate).map((t: any) => t.turn))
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
  }
  const claimed = new Set(
    [...(commonEvents?.events ?? []), ...p.events.events].map((e: any) => e.gateTurn).filter(Boolean)
  )
  for (const g of gates) {
    if (!claimed.has(g)) warn(`${id}: 第 ${g} 回合是节点回合，但没有事件认领 gateTurn`)
  }
}

// ---------- 5. Flag 死链 ----------
console.log('[5/5] Flag 引用')
const written = new Set<string>()
const referenced = new Set<string>()
for (const p of Object.values(packs) as any[]) {
  for (const o of p.events.events.flatMap((e: any) => e.options)) {
    Object.keys(o.addFlags ?? {}).forEach((f) => written.add(f))
  }
  for (const a of p.actions.actions) Object.keys(a.addFlags ?? {}).forEach((f) => written.add(f))
  for (const e of p.endings.endings) collectFlags(e.condition, referenced)
  for (const e of p.events.events) collectFlags(e.condition, referenced)
}
for (const a of (common.actions as any).actions) Object.keys(a.addFlags ?? {}).forEach((f) => written.add(f))
for (const e of commonEndings?.endings ?? []) collectFlags(e.condition, referenced)
for (const f of referenced) {
  if (!written.has(f)) fail(`条件里引用了 flag "${f}"，但没有任何事件或行动会写入它（永远不可能满足）`)
}
for (const f of written) if (!referenced.has(f)) warn(`flag "${f}" 只有写入、从没被读取（死线索）`)

function collectFlags(c: any, out: Set<string>): void {
  if (!c || typeof c !== 'object') return
  if (typeof c.flag === 'string') out.add(c.flag)
  for (const k of ['all', 'any']) if (Array.isArray(c[k])) c[k].forEach((x: any) => collectFlags(x, out))
  if (c.not) collectFlags(c.not, out)
}

// ---------- 汇总 ----------
console.log('')
if (errors === 0) {
  console.log(`通过：${majors.length} 个专业，${warns} 条提醒`)
  process.exit(0)
} else {
  console.error(`失败：${errors} 条错误，${warns} 条提醒`)
  process.exit(1)
}
