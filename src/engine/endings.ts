/**
 * 结局判定：按 priority 降序，取首个满足条件的结局；都不满足返回 null。
 * 约定：专业专属结局的 priority 统一高于通用结局，等价于「更具体的优先」。
 *
 * 不排序原数组：pack.endings 是 registry 装配出来的共享对象，改了会影响下一次判定。
 */
import type { EndingConfig, GameState, RuntimePack } from './types'
import { evalCond } from './condition'

export function judgeEnding(s: GameState, pack: RuntimePack): EndingConfig | null {
  const ordered = [...pack.endings].sort((a, b) => b.priority - a.priority)
  for (const ending of ordered) {
    if (evalCond(ending.condition, s)) return ending
  }
  return null
}
