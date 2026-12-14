<template>
  <view class="stats">
    <view v-for="s in stats" :key="s.key" class="stat">
      <text class="stat-name">{{ s.label }}</text>
      <text class="stat-num">{{ display(s.key) }}</text>
      <!-- 只有量纲正常的维度才画进度条：金钱的 [min,max] 跨度极大，画条没有意义 -->
      <view v-if="hasBar(s)" class="bar">
        <view class="bar-fill" :style="{ width: ratio(s) + '%' }" />
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
/**
 * 六维属性展示。纯展示组件：不读 store，不写规则。
 * 进度条只在数值区间可控的维度上出现（energy / gpa / 三个成长属性），
 * money 的区间是 -99999~999999，画条没有意义，直接显示数字。
 */
import type { StatDef, StatKey } from '../engine/types'

const props = defineProps<{
  stats: StatDef[]
  values: Partial<Record<StatKey, number>> | undefined
}>()

/** 区间跨度超过这个值就不画条（当前只有 money 命中） */
const BAR_SPAN_LIMIT = 200

function hasBar(s: StatDef): boolean {
  return s.max - s.min <= BAR_SPAN_LIMIT
}

function ratio(s: StatDef): number {
  const v = props.values?.[s.key]
  if (typeof v !== 'number') return 0
  const span = s.max - s.min
  if (span <= 0) return 0
  const r = ((v - s.min) / span) * 100
  return Math.max(0, Math.min(100, Math.round(r)))
}

/** 金钱显示成整数带货币符号，其余保留一位小数 */
function display(key: StatKey): string {
  const v = props.values?.[key]
  if (typeof v !== 'number') return '-'
  return key === 'money' ? `¥${Math.round(v)}` : `${Math.round(v * 10) / 10}`
}
</script>

<style scoped>
.stats {
  display: flex;
  flex-wrap: wrap;
  background: #ffffff;
  border-radius: 16rpx;
  padding: 8rpx 0;
  margin-bottom: 32rpx;
}
.stat {
  width: 33.33%;
  padding: 16rpx 24rpx;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
}
.stat-name {
  font-size: 22rpx;
  color: #8a8f99;
}
.stat-num {
  margin-top: 6rpx;
  font-size: 32rpx;
  font-weight: 600;
  color: #1f2329;
}
.bar {
  margin-top: 10rpx;
  height: 6rpx;
  border-radius: 3rpx;
  background: #eef0f4;
  overflow: hidden;
}
.bar-fill {
  height: 100%;
  border-radius: 3rpx;
  background: #1f2329;
  transition: width 0.3s ease;
}
</style>
