<template>
  <view>
    <view class="section-title">
      <text>{{ title }}</text>
      <text class="mult">当前收益 ×{{ multiplier.toFixed(2) }}</text>
    </view>

    <view class="list">
      <view
        v-for="a in actions"
        :key="a.id"
        class="card action"
        :class="{ picked: picked.includes(a.id), dim: isDim(a) }"
        @click="onToggle(a.id)"
      >
        <view class="action-name">{{ a.name }}</view>
        <view class="action-cost">{{ costText(a) }}</view>
        <!--
          收益预告：玩家点之前就要知道这一下换来了什么。
          ADR 0003 #2「不可见的系统等于不存在」——消耗和收益必须同时可见，
          只显示「精力 -15」等于让玩家盲选。
        -->
        <view v-if="gainLines(a).length" class="action-gain">
          <text v-for="(line, i) in gainLines(a)" :key="i" class="gain-chip">{{ line }}</text>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
/**
 * 行动面板：列表 + 预计消耗 + 收益预告 + 选中态。
 * ADR 0003 #2「不可见的系统等于不存在」：消耗、收益、倍率都必须显示在卡片上，
 * 这不属于美化，是功能。
 */
import type { ActionConfig, GameState, StatDef } from '../engine/types'
import { actionGains, gainText, signed } from './display'

const props = defineProps<{
  actions: ActionConfig[]
  /** 已选中的行动 id；页面侧去重，同一行动不能在一回合里点两次 */
  picked: string[]
  /** 精力四档倍率，由 store 算好传进来 */
  multiplier: number
  /** 本回合最多能选几项 */
  ap: number
  title: string
  /** 算成功率要用完整局面（检定的属性与精力档位都在里面） */
  state: GameState | null
  /** 属性上下限：预告必须考虑 clamp，否则接近上限时会虚报收益 */
  statDefs: StatDef[]
}>()

const emit = defineEmits<{ (e: 'toggle', id: string): void }>()

/** 选满之后，未选中的项置灰，给玩家一个「点不动了」的视觉反馈 */
function isDim(a: ActionConfig): boolean {
  return props.picked.length >= props.ap && !props.picked.includes(a.id)
}

function costText(a: ActionConfig): string {
  const parts = [`精力 ${a.energy > 0 ? '+' : ''}${a.energy}`]
  // 只有支出写进「消耗」，收入归到下面的收益行，否则兼职会出现「金钱 +800」和「收入 +800」两条
  if (typeof a.money === 'number' && a.money < 0) {
    parts.push(`金钱 ${a.money}`)
  }
  return parts.join(' · ')
}

/**
 * 一个行动可能产生多行：必定收益 + 成功时收益。
 * 用 computed 的缓存意义不大（每个卡片各算一次），这里直接函数调用。
 */
function gainLines(a: ActionConfig): string[] {
  if (!props.state) return []
  const view = actionGains(a, props.state, props.multiplier, props.statDefs)
  const lines: string[] = []

  for (const item of view.guaranteed) {
    // 精力与支出型金钱已经在「消耗」那行显示过了，这里不重复
    if (item.key === 'energy') continue
    if (item.key === 'money' && item.actual < 0) continue
    lines.push(gainText(item))
  }

  // 分档结果（竞赛）：显示完整概率分布，玩家能看出「投入值不值」。
  // 与下面的二元成功率互斥，tierChances 走这条路时 view.chance 一定是 null。
  if (view.tiers && view.tiers.length > 0) {
    lines.push(view.tiers.map((t) => `${t.label} ${Math.round(t.chance * 100)}%`).join('  '))
  }

  if (view.chance !== null) {
    const pct = Math.round(view.chance * 100)
    const gains = view.onSuccess.map((i) => `${i.label} ${signed(i.actual)}`).join(' ')
    lines.push(gains ? `成功率 ${pct}% → ${gains}` : `成功率 ${pct}%`)
  }

  // 纯恢复类行动没有成长收益，给一句结果说明，避免卡片空空荡荡。
  // 注意：满精力时 availableActions 已经把这类行动滤掉了，所以这里不会出现「+35」骗人。
  if (lines.length === 0 && a.energy > 0) {
    lines.push(`恢复精力 ${signed(a.energy)}`)
  }
  return lines
}

function onToggle(id: string) {
  emit('toggle', id)
}
</script>

<style scoped>
.section-title {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  font-size: 26rpx;
  color: #5f6673;
  margin-bottom: 16rpx;
}
.mult {
  font-size: 24rpx;
  color: #8a8f99;
}
.list {
  margin-bottom: 32rpx;
}
.card {
  background: #ffffff;
  border-radius: 16rpx;
  padding: 24rpx;
  margin-bottom: 16rpx;
  border: 2rpx solid transparent;
}
.card.picked {
  border-color: #1f2329;
}
.card.dim {
  opacity: 0.4;
}
.action-name {
  font-size: 30rpx;
  color: #1f2329;
}
.action-cost {
  margin-top: 8rpx;
  font-size: 24rpx;
  color: #8a8f99;
}
.action-gain {
  display: flex;
  flex-wrap: wrap;
  margin-top: 12rpx;
}
.gain-chip {
  font-size: 22rpx;
  line-height: 1.6;
  color: #1f2329;
  background: #eef0f4;
  border-radius: 8rpx;
  padding: 4rpx 12rpx;
  margin: 0 12rpx 8rpx 0;
}
</style>
