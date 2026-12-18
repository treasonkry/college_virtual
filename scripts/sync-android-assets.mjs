#!/usr/bin/env node
/**
 * 把 uni-app 的 H5 产物同步到 Android 工程的 assets/www。
 *
 * 为什么需要这个脚本：H5 产物每次构建文件名都带 hash（index-fV9XjThp.js），
 * 手动拷贝必然漏文件或留下旧文件。脚本先清空再整目录复制，保证两者一致。
 *
 * 用法：
 *   npm run build:h5          # 先出产物
 *   node scripts/sync-android-assets.mjs
 */
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..')

const SRC = join(root, 'dist', 'build', 'h5')
const DEST = join(root, 'android', 'app', 'src', 'main', 'assets', 'www')

if (!existsSync(SRC)) {
  console.error(`找不到 H5 产物：${SRC}`)
  console.error('请先运行：npm run build:h5')
  process.exit(1)
}

// 整目录替换：留旧文件会让 WebView 加载到已失效的 hash 资源
rmSync(DEST, { recursive: true, force: true })
mkdirSync(DEST, { recursive: true })
cpSync(SRC, DEST, { recursive: true })

console.log(`已同步：${SRC}`)
console.log(`     -> ${DEST}`)
