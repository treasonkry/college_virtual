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
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
/**
 * 行动面板：列表 + 预计消耗 + 当前倍率 + 选中态。
 * ADR 0003 #2「不可见的系统等于不存在」：消耗与倍率必须显示在按钮上，
 * 这不属于美化，是功能。
 */
import type { ActionConfig } from '../engine/types'

const props = defineProps<{
  actions: ActionConfig[]
  /** 已选中的行动 id；页面侧去重，同一行动不能在一回合里点两次 */
  picked: string[]
  /** 精力四档倍率，由 store 算好传进来 */
  multiplier: number
  /** 本回合最多能选几项 */
  ap: number
  title: string
}>()

const emit = defineEmits<{ (e: 'toggle', id: string): void }>()

/** 选满之后，未选中的项置灰，给玩家一个「点不动了」的视觉反馈 */
function isDim(a: ActionConfig): boolean {
  return props.picked.length >= props.ap && !props.picked.includes(a.id)
}

function costText(a: ActionConfig): string {
  const parts = [`精力 ${a.energy > 0 ? '+' : ''}${a.energy}`]
  if (typeof a.money === 'number' && a.money !== 0) {
    parts.push(`金钱 ${a.money > 0 ? '+' : ''}${a.money}`)
  }
  return parts.join(' · ')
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
</style>
