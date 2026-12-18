/**
 * 配置装配的纯函数部分：common 共享池 + 单个专业包 → RuntimePack。
 *
 * 为什么单独一个文件：页面侧走 Vite glob（load.ts），工具侧走 node:fs（load-node.ts），
 * 两者不能互相引用，但「怎么合并」必须只有一份实现 —— 否则校验器看到的包
 * 和页面实际拿到的包会悄悄不一致。
 */
import type {
  ActionConfig,
  CourseRow,
  EndingConfig,
  EventConfig,
  ItemDef,
  Milestone,
  RuntimePack,
  ScienceCard,
  StatDef,
} from '../engine/types'

/** common/ 里装配需要的几份，保持文件原始形状 */
export interface CommonRaw {
  stats: { items: StatDef[] }
  milestones: { turns: Milestone[] }
  actions: { actions: ActionConfig[] }
  events: { events: EventConfig[] }
  /**
   * 随机事件池（可选）。与 events 分开文件存放，只为方便持续追加内容；
   * 装配后与 events 进入同一个扁平数组，引擎与抽样器都不需要知道它来自哪里。
   */
  randomEvents?: { events: EventConfig[] }
  endings: { endings: EndingConfig[] }
  cards?: { cards: ScienceCard[] }
  items?: { items: ItemDef[] }
}

/** 一个专业包解包后的形状（去掉 schemaVersion 外壳） */
export interface MajorRaw {
  meta: {
    name: string
    tagline: string
    statsLabelOverride?: Partial<Record<string, string>>
  }
  courses: CourseRow[]
  actions: ActionConfig[]
  events: EventConfig[]
  endings: EndingConfig[]
  glossary: Record<string, string>
  /** 可选：专业专属科普卡 */
  cards?: ScienceCard[]
}

/** 合并成运行时形态。页面只读 RuntimePack，不直接读 JSON。 */
export function assemblePack(id: string, common: CommonRaw, major: MajorRaw): RuntimePack {
  const stats: StatDef[] = common.stats.items.map((s) => ({
    ...s,
    label: major.meta.statsLabelOverride?.[s.key] ?? s.label,
  }))

  const sharedEvents = common.events.events.filter((e) => !e.excludeMajors?.includes(id))

  // 随机事件池并入同一个数组：抽样器只认扁平列表，不需要知道内容来自哪个文件。
  // 放在 sharedEvents 之后，权重比较与「先抽到谁」的语义和写在 events.json 里完全一致。
  const randomEvents = (common.randomEvents?.events ?? []).filter((e) => !e.excludeMajors?.includes(id))
  const pool = [...sharedEvents, ...randomEvents]

  // 专业专属结局补上 major：judgeEnding 靠它判断「更具体的优先」，
  // 不要求内容作者在 JSON 里手写 major（漏写就会静默失去优先级）。
  const majorEndings = major.endings.map((e) => ({ ...e, major: e.major ?? id }))

  // 科普卡按 id 合并：common 打底，专业包同 id 覆盖
  const cards: Record<string, ScienceCard> = {}
  for (const c of common.cards?.cards ?? []) cards[c.id] = c
  for (const c of major.cards ?? []) cards[c.id] = c

  return {
    major: id,
    name: major.meta.name,
    tagline: major.meta.tagline,
    stats,
    milestones: common.milestones.turns,
    actions: [...common.actions.actions, ...major.actions],
    events: [...pool, ...major.events],
    endings: [...majorEndings, ...common.endings.endings],
    courses: major.courses,
    glossary: major.glossary,
    cards,
    // 行李池是 common 专属，专业包不参与合并
    items: common.items?.items ?? [],
  }
}
