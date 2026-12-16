import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { RuntimePack } from '../engine/types'
import { assemblePack } from './assemble'

/**
 * 工具侧读取：走 node:fs，不依赖 Vite 的 import.meta.glob。
 * 只有 src/tools/ 下的脚本可以用它 —— 一旦被页面引用，node:fs 会跟着进包，小程序直接编译失败。
 */

const CONFIG_DIR = fileURLToPath(new URL('../config/', import.meta.url))

const readJson = (path: string): unknown => JSON.parse(readFileSync(path, 'utf-8'))

/** 可选文件：不存在时返回 null，不抛错（科普卡对专业包是可选的） */
const readJsonOptional = (path: string): unknown => {
  try {
    return JSON.parse(readFileSync(path, 'utf-8'))
  } catch {
    return null
  }
}

export const COMMON_DIR = CONFIG_DIR + 'common/'
export const MAJORS_DIR = CONFIG_DIR + 'majors/'

export function listMajorIds(): string[] {
  return readdirSync(MAJORS_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort()
}

/** 读一个专业的六份原始 JSON；缺文件会抛错，由调用方汇总成一条可读的错误 */
export function readMajorRaw(id: string) {
  const dir = `${MAJORS_DIR}${id}/`
  const load = (file: string) => readJson(`${dir}${file}.json`)
  return {
    meta: load('meta'),
    courses: load('courses'),
    actions: load('actions'),
    events: load('events'),
    endings: load('endings'),
    glossary: load('glossary'),
    // 可选：专业专属科普卡
    cards: readJsonOptional(`${dir}cards.json`),
  }
}

export function readCommonRaw() {
  const load = (file: string) => readJson(`${COMMON_DIR}${file}.json`)
  return {
    stats: load('stats'),
    milestones: load('milestones'),
    actions: load('actions'),
    items: load('items'),
    events: load('events'),
    // 随机事件池：可选文件。缺失时装配层按空数组处理，不阻塞校验与模拟。
    randomEvents: readJsonOptional(`${COMMON_DIR}random-events.json`),
    endings: load('endings'),
    cards: readJsonOptional(`${COMMON_DIR}cards.json`),
  }
}

/**
 * 工具侧装配：与页面侧共用 assemble.ts，保证校验器 / 万局模拟
 * 看到的 RuntimePack 和页面实际拿到的是同一个。
 */
export function readPack(id: string): RuntimePack {
  const common = readCommonRaw()
  const raw = readMajorRaw(id) as any
  return assemblePack(id, common as any, {
    meta: raw.meta,
    courses: raw.courses.rows,
    actions: raw.actions.actions,
    events: raw.events.events,
    endings: raw.endings.endings,
    glossary: raw.glossary?.map ?? {},
    cards: (raw.cards as any)?.cards ?? [],
  })
}
