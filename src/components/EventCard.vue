<template>
  <view class="event">
    <view class="event-tag">
      第 {{ turn }} 回合 · {{ turnLabel }}
      <text v-if="total > 1"> · 本回合还有 {{ total }} 件事（{{ step }}/{{ total }}）</text>
    </view>
    <view class="event-title">{{ title }}</view>
    <view class="event-desc">{{ description }}</view>
  </view>
</template>

<script setup lang="ts">
/**
 * 事件卡：只负责标题、描述与「第几件事」。
 * 不渲染选项 —— 选项的可见性依赖玩家手上有什么行李（requireItem），
 * 这部分判断留给页面，组件保持无状态。
 */
defineProps<{
  turn: number
  turnLabel: string
  title: string
  description: string
  /** 本回合事件总数，节点回合为 2 */
  total: number
  /** 当前是第几个（从 1 开始） */
  step: number
}>()
</script>

<style scoped>
.event {
  background: #ffffff;
  border-radius: 16rpx;
  padding: 32rpx;
  margin-bottom: 24rpx;
}
.event-tag {
  font-size: 22rpx;
  color: #8a8f99;
  letter-spacing: 2rpx;
}
.event-title {
  margin-top: 12rpx;
  font-size: 38rpx;
  font-weight: 700;
  color: #1f2329;
}
.event-desc {
  margin-top: 16rpx;
  font-size: 28rpx;
  line-height: 1.75;
  color: #5f6673;
}
</style>
