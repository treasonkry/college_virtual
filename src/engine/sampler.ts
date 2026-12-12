/**
 * 事件抽样六步流水线（完整设计见 docs/adr/0003 #6）：
 * 1 过滤（回合区间 / 假期类型 / 条件 / 未抽过 / 冷却）
 * 2 剧情线硬锁定（step+1 在池中则直接返回）
 * 3 节点闸门（gateTurn）
 * 4 主线保底（连续 2 回合没有主线事件则强制）
 * 5 加权轮盘（情境修正 ×1.3 / ×1.2 / ×0.6）
 * 6 兜底（可重复日常 → 空白事件，绝不返回 null）
 *
 * M1 只做第 1 步与第 5 步。第 2~4、6 步留 TODO，M2 补全。
 */
import type { EventConfig, GameState } from './types'
import type { Rng } from './rng'
import { weightedIndex } from './rng'
import { evalCond } from './condition'

/**
 * 第 1 步：过滤。
 * termType（学期 / 寒假 / 暑假）不在这里判断：GameState 没有 term 字段，
 * 需要里程碑表，由调用方先用 pack.milestones 筛一遍再传进来。
 */
export function filterEvents(s: GameState, pool: EventConfig[]): EventConfig[] {
  return pool.filter((e) => {
    if (s.turn < e.turnRange[0] || s.turn > e.turnRange[1]) return false
    // 非可重复事件一局只出一次
    if (!e.repeatable && s.firedIds.includes(e.id)) return false
    if (!evalCond(e.condition, s)) return false
    // TODO(M2): 冷却 cooldown —— 需要记录「上次触发回合」，GameState 目前没有该字段
    return true
  })
}

/**
 * M1 的临时兜底事件：候选池为空时用它接住，保证 16 回合一定能走完。
 * M2 会换成正式的第 6 步（可重复日常 → 空白事件），并保证 pickEvent 永不抛错。
 */
export const FALLBACK_EVENT: EventConfig = {
  id: 'fallback_blank',
  title: '平常的一周',
  description: '没有什么特别的事发生，日子按部就班地过去了。',
  turnRange: [1, 16],
  priority: 'flavor',
  weight: 1,
  repeatable: true,
  options: [
    { text: '按自己的节奏过', feedback: '时间照常向前。' },
    { text: '早点睡', feedback: '精神好了一点。', effects: { energy: 5 } },
  ],
}

/**
 * 抽样入口。M1 版：过滤 + 加权轮盘 + 临时兜底。
 * TODO(M2): 第 2~4 步（剧情线硬锁定 / gateTurn / 主线保底）与第 5 步的情境修正。
 */
export function pickEvent(s: GameState, pool: EventConfig[], rng: Rng): EventConfig {
  const cands = filterEvents(s, pool)
  if (cands.length === 0) return FALLBACK_EVENT
  return cands[weightedIndex(cands.map((e) => e.weight), rng)]
}
