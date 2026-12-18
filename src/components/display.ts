/**
 * 展示用的小工具。纯函数，不依赖 vue / uni / DOM。
 *
 * 本文件曾经装着一整套「收益预告」推导（actionGains / gainText / effectTags / signed），
 * 用于在行动卡片和选项上显示「工程 +8.8」「成功率 31%」。
 * ADR 0010 决定不再向玩家预告收益（那会让选择退化成算账），那批函数随之删除。
 *
 * 现在只剩「行李名」：它服务于「需要：xx」提示，用来解释某个选项为什么出现，
 * 属于可见性说明，不是收益暗示。
 */
import type { ItemDef, StatKey } from '../engine/types'

/** 行李名；找不到时退回 id，绝不显示空白（玩家会以为是显示 bug） */
export function itemName(id: string, items: ItemDef[]): string {
  return items.find((i) => i.id === id)?.name ?? id
}

/** 主角表情。只做三档：待机、高兴、低落 */
export type Mood = 'idle' | 'happy' | 'down'

/** 成长四维：决定「这一下是不是好事」的只有它们，金钱与精力是处境 */
const GROWTH_KEYS: StatKey[] = ['gpa', 'engineering', 'research', 'social']

/** 判定阈值：浮点误差之外才算真的变了 */
const EPS = 0.001
/** 精力掉这么多就算「累着了」，即使四项都没动 */
const ENERGY_DROP = 5

/**
 * 由「选项前的属性」和「选项后的属性」推出主角表情。
 *
 * 为什么不看 effects 配置：resolveOption 会叠加倍率、上限、欠债惩罚，
 * 配置里的 +3 实际可能只落 1.2。表情应该跟着玩家真正拿到的结果走。
 *
 * 为什么不细分到「因为科研涨了才高兴」：那等于把收益写回脸上，违反 ADR 0010。
 * 玩家只需要一个情绪反馈，不需要一张收益账单。
 */
export function moodFromStats(
  before: Partial<Record<StatKey, number>> | null | undefined,
  after: Partial<Record<StatKey, number>> | null | undefined
): Mood {
  if (!before || !after) return 'idle'
  const delta = (key: StatKey) => (after[key] ?? 0) - (before[key] ?? 0)

  if (GROWTH_KEYS.some((key) => delta(key) > EPS)) return 'happy'
  if (GROWTH_KEYS.some((key) => delta(key) < -EPS)) return 'down'
  // 四项都没动：看看是不是被精力或钱包拖累了
  if (delta('energy') <= -ENERGY_DROP) return 'down'
  if (delta('money') < 0) return 'down'
  return 'idle'
}
