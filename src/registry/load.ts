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

/** 封面和图鉴用的专业条目：只读 meta，不装整包事件 */
export interface MajorCatalogEntry {
  id: string
  name: string
  tagline: string
}

/** 当前可用的全部专业 id，排序后返回 */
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
 * 专业目录。meta 缺 name 或 tagline 的目录跳过，避免封面出现空白专业。
 * 新增专业只要目录和 meta 完整，就会出现在这里，页面不用再登记。
 */
export function listMajorCatalog(): MajorCatalogEntry[] {
  const entries: MajorCatalogEntry[] = []
  for (const id of listMajors()) {
    const meta = modules[`../config/majors/${id}/meta.json`]?.default as
      | { name?: unknown; tagline?: unknown }
      | undefined
    const name = typeof meta?.name === 'string' ? meta.name.trim() : ''
    const tagline = typeof meta?.tagline === 'string' ? meta.tagline.trim() : ''
    if (!name || !tagline) {
      console.warn(`[registry] 专业 ${id} 的 meta 缺少 name 或 tagline，封面已跳过。请跑 npm run validate`)
      continue
    }
    entries.push({ id, name, tagline })
  }
  return entries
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
    typeof meta.name !== 'string' ||
    typeof meta.tagline !== 'string' ||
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
