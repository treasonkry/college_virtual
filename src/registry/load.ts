/// <reference types="vite/client" />
import type {
  ActionConfig,
  CourseRow,
  EndingConfig,
  EventConfig,
  Milestone,
  RuntimePack,
  StatDef,
} from '../engine/types'

import statsFile from '../config/common/stats.json'
import milestonesFile from '../config/common/milestones.json'
import commonActionsFile from '../config/common/actions.json'
import commonEventsFile from '../config/common/events.json'
import commonEndingsFile from '../config/common/endings.json'

/**
 * 应用侧装配：用 Vite 的 import.meta.glob 自动扫描专业目录。
 * 新增专业 = 新建 src/config/majors/<id>/ 并放六份 JSON，这里一行都不用改。
 * 若小程序端编译时报 glob 不支持，退回手写 registry —— 但要用脚本生成，别手动维护。
 */
const modules = import.meta.glob('../config/majors/*/*.json', { eager: true }) as Record<
  string,
  { default: unknown }
>

/** 当前可用的全部专业 id，排序后返回，封面页直接用 */
export function listMajors(): string[] {
  const ids = new Set<string>()
  for (const path of Object.keys(modules)) {
    const seg = path.split('/')
    if (seg.length >= 4) ids.add(seg[2])
  }
  return [...ids].sort()
}

/**
 * 装配一个专业。
 * 这里刻意用「轻量形状守卫」而不是 zod：内容是构建期打包的静态 JSON，
 * 结构问题由 tools/validate.ts 在提交前拦住；包内不该为它多付几十 KB。
 */
export function loadPack(id: string): RuntimePack | null {
  const get = (file: string): any => modules[`../config/majors/${id}/${file}.json`]?.default

  const meta = get('meta')
  const courses = get('courses')
  const actions = get('actions')
  const events = get('events')
  const endings = get('endings')
  const glossary = get('glossary')

  const bad =
    !meta ||
    !Array.isArray(courses?.rows) ||
    !Array.isArray(actions?.actions) ||
    !Array.isArray(events?.events) ||
    !Array.isArray(endings?.endings)
  if (bad) {
    // 单个专业坏了只让它不可用，不能把整个应用拖死
    console.warn(`[registry] 专业包 ${id} 结构不完整，已跳过。请跑 npm run validate`)
    return null
  }

  return assemble(id, {
    meta,
    courses: courses.rows as CourseRow[],
    actions: actions.actions as ActionConfig[],
    events: events.events as EventConfig[],
    endings: endings.endings as EndingConfig[],
    glossary: (glossary?.map ?? {}) as Record<string, string>,
  })
}

interface RawPack {
  meta: { statsLabelOverride?: Partial<Record<string, string>> }
  courses: CourseRow[]
  actions: ActionConfig[]
  events: EventConfig[]
  endings: EndingConfig[]
  glossary: Record<string, string>
}

/** 专业包与共享池合并成运行时形态。页面只读 RuntimePack，不直接读 JSON。 */
function assemble(id: string, p: RawPack): RuntimePack {
  const stats: StatDef[] = (statsFile.items as StatDef[]).map((s) => ({
    ...s,
    label: p.meta.statsLabelOverride?.[s.key] ?? s.label,
  }))

  const sharedEvents = (commonEventsFile.events as EventConfig[]).filter(
    (e) => !e.excludeMajors?.includes(id)
  )

  return {
    major: id,
    stats,
    milestones: milestonesFile.turns as Milestone[],
    actions: [...(commonActionsFile.actions as ActionConfig[]), ...p.actions],
    events: [...sharedEvents, ...p.events],
    // 顺序即优先级：专业专属在前，通用在后，判定取首个匹配
    endings: [...p.endings, ...(commonEndingsFile.endings as EndingConfig[])],
    courses: p.courses,
    glossary: p.glossary,
  }
}
