import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/**
 * 工具侧读取：走 node:fs，不依赖 Vite 的 import.meta.glob。
 * 只有 src/tools/ 下的脚本可以用它 —— 一旦被页面引用，node:fs 会跟着进包，小程序直接编译失败。
 */

const CONFIG_DIR = fileURLToPath(new URL('../config/', import.meta.url))

const readJson = (path: string): unknown => JSON.parse(readFileSync(path, 'utf-8'))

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
    endings: load('endings'),
  }
}
