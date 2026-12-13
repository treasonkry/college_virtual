/**
 * 条件表达式求值：all / any / not / stat / flag / item / turn。
 * 纯函数，输入 (condition, state)，输出 boolean。无副作用、不读全局、不碰平台 API。
 *
 * 为什么不传 pack：引擎不该依赖配置装配，条件只读 GameState 就够。
 *
 * 为什么未知条件必须抛错而不是返回 false：条件全部来自手写 JSON，拼错字段名
 * （比如把 min 写成 minValue）在编译期完全看不出来。静默返回 false 会让事件永远
 * 抽不到、结局永远判不出，排查成本极高；抛错会在第一次跑到时立刻暴露。
 */
import type { Condition, GameState } from './types'

export function evalCond(c: Condition | undefined, s: GameState): boolean {
  // 没写条件 = 无条件成立
  if (!c) return true

  if ('all' in c) return c.all.every((sub) => evalCond(sub, s))
  if ('any' in c) return c.any.some((sub) => evalCond(sub, s))
  if ('not' in c) return !evalCond(c.not, s)

  if ('stat' in c) {
    const v = s.stats[c.stat]
    switch (c.op) {
      case '>=':
        return v >= c.value
      case '<=':
        return v <= c.value
      case '>':
        return v > c.value
      case '<':
        return v < c.value
      default:
        throw new Error(`条件表达式的比较符无法识别：${JSON.stringify(c)}`)
    }
  }

  if ('flag' in c) {
    // Flag 是计数型：不写 min 时按「至少触发过 1 次」判定
    return (s.flags[c.flag] ?? 0) >= (c.min ?? 1)
  }

  if ('overtime' in c) return s.overtimeCount >= (c.overtime.min ?? 1)

  if ('item' in c) return s.items.includes(c.item)

  if ('turn' in c) return s.turn >= c.turn[0] && s.turn <= c.turn[1]

  throw new Error(`条件表达式无法识别（字段拼错或用了未支持的形态）：${JSON.stringify(c)}`)
}
