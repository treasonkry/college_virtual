/**
 * 结局判定：取首个满足条件的结局；都不满足返回 null。
 *
 * 排序键是四层：异常状态（abnormal）> 本专业专属 > 通用 > 兜底（fallback），
 * 同层再按 priority 降序。为什么不用数据里手写的 priority 数值（≥100 vs ≤50）：
 * 那是一条靠人记住的约定，漏写一次就会被通用结局抢走判定；写成代码后
 * 「更具体的优先」才是结构性保证。
 *
 * 为什么异常层最高：身体或账户先崩了，就不该再按职业结果收尾。实测过「透支 6 次 +
 * 手握实习 offer」出「进大厂」——异常结局有职业 flag 时永不触发，等于死代码。
 *
 * 为什么要有兜底层：兜底结局（`ending_grad_normal` 的 `{ all: [] }`、
 * 「保研未果」这类只有 flag 门槛的保底）只要判得到就已经覆盖了全部局面。
 * 放在专业层会让它们靠结构抢掉所有通用结局，实测「保研未果」吃掉 91/108 局，
 * 连工程力 100 的局都判不出来。fallback 由内容作者标注，validate 强制恒真结局必须标。
 *
 * 不排序原数组：pack.endings 是 registry 装配出来的共享对象，改了会影响下一次判定。
 */
import type { EndingConfig, GameState, RuntimePack } from './types'
import { evalCond } from './condition'

/** 判定层级：数字大的先判 */
function tierOf(e: EndingConfig, pack: RuntimePack): number {
  if (e.abnormal) return 2
  if (e.fallback) return -1
  return e.major === pack.major ? 1 : 0
}

export function judgeEnding(s: GameState, pack: RuntimePack): EndingConfig | null {
  const ordered = [...pack.endings].sort((a, b) => {
    const tier = tierOf(b, pack) - tierOf(a, pack)
    if (tier !== 0) return tier
    return b.priority - a.priority
  })
  for (const ending of ordered) {
    if (evalCond(ending.condition, s)) return ending
  }
  return null
}
