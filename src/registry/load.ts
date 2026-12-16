/// <reference types="vite/client" />
import type { RuntimePack } from '../engine/types'
import { assemblePack } from './assemble'

import statsFile from '../config/common/stats.json'
import milestonesFile from '../config/common/milestones.json'
import commonActionsFile from '../config/common/actions.json'
import commonEventsFile from '../config/common/events.json'
import commonRandomEventsFile from '../config/common/random-events.json'
import commonEndingsFile from '../config/common/endings.json'
import commonCardsFile from '../config/common/cards.json'
import commonItemsFile from '../config/common/items.json'

/**
 * 应用侧装配：用 Vite 的 import.meta.glob 自动扫描专业目录。
 * 新增专业 = 新建 src/config/majors/<id>/ 并放六份 JSON，这里一行都不用改。
 * 若小程序端编译时报 glob 不支持，退回手写 registry —— 但要用脚本生成，别手动维护。
 *
 * 合并逻辑在 assemble.ts，与工具侧 load-node.ts 共用同一份。
 */
const modules = import.meta.glob('../config/majors/*/*.json', { eager: true }) as Record<
  string,
  { default: unknown }
>

/** 当前可用的全部专业 id，排序后返回，封面页直接用 */
export function listMajors(): string[] {
  const ids = new Set<string>()
  for (const path of Object.keys(modules)) {
    // 形如 '../config/majors/cs/meta.json'，按 / 切分后 id 在第 4 段（下标 3）
    const seg = path.split('/')
    if (seg.length >= 5) ids.add(seg[3])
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
  // 可选：专业专属科普卡
  const cards = get('cards')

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

  return assemblePack(
    id,
    {
      stats: statsFile as any,
      milestones: milestonesFile as any,
      actions: commonActionsFile as any,
      events: commonEventsFile as any,
      // 随机事件池：独立文件，装配时并入 events。缺失时装配层按空数组处理。
      randomEvents: commonRandomEventsFile as any,
      endings: commonEndingsFile as any,
      cards: commonCardsFile as any,
      items: commonItemsFile as any,
    },
    {
      meta,
      courses: courses.rows,
      actions: actions.actions,
      events: events.events,
      endings: endings.endings,
      glossary: glossary?.map ?? {},
      cards: cards?.cards ?? [],
    }
  )
}
