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
import type { ItemDef } from '../engine/types'

/** 行李名；找不到时退回 id，绝不显示空白（玩家会以为是显示 bug） */
export function itemName(id: string, items: ItemDef[]): string {
  return items.find((i) => i.id === id)?.name ?? id
}
