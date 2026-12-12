/**
 * 确定性伪随机 —— mulberry32。
 * 为什么不用 Math.random：同种子要能复现。数值标定、bug 复现、"每日同一个挑战局"
 * 全都依赖这一点，而 Math.random 无法设种子。
 *
 * 关键约定：每回合用「派生种子」而不是一条长随机流。
 * 一条长流的话，改动第 3 回合的某次抽样会让后面 13 个回合的结果整体位移，
 * 调数值时几乎没法对比；派生种子下，"第 7 回合抽到什么"是固定的。
 */

export type Rng = () => number

export function mulberry32(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** FNV-1a 32 位，把字符串压成一个种子 */
export function hashSeed(input: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

/**
 * 回合级派生种子。
 * @param seed  一局游戏的种子（存档里带着它，可以完整回放）
 * @param turn  当前回合
 * @param slot  同一回合内的第几次抽样（事件 / 检定 / 事件选项结果）
 */
export function turnRng(seed: string, turn: number, slot = 0): Rng {
  return mulberry32(hashSeed(`${seed}:${turn}:${slot}`))
}

/** 加权抽样：返回下标，权重非法时退化为等概率 */
export function weightedIndex(weights: number[], rng: Rng): number {
  const total = weights.reduce((a, b) => a + (b > 0 ? b : 0), 0)
  if (total <= 0) return Math.floor(rng() * weights.length)
  let r = rng() * total
  for (let i = 0; i < weights.length; i++) {
    const w = weights[i] > 0 ? weights[i] : 0
    if (r < w) return i
    r -= w
  }
  return weights.length - 1
}
