<template>
  <view class="page">
    <view class="badge">毕业</view>
    <view class="ending-name">{{ store.ending?.name ?? '没有判定出结局' }}</view>
    <view class="seed">种子 {{ store.state?.seed }}</view>

    <view class="stats">
      <view v-for="s in store.pack?.stats ?? []" :key="s.key" class="stat">
        <text class="stat-name">{{ s.label }}</text>
        <text class="stat-num">{{ display(s.key) }}</text>
      </view>
    </view>

    <view v-if="card" class="card">
      <view class="card-label">专业真相</view>
      <view class="card-title">{{ card.title }}</view>
      <view class="card-body">{{ card.body }}</view>
      <view v-if="card.misconception" class="card-mis">常见误解：{{ card.misconception }}</view>
      <view class="card-source">出处：{{ card.source }}</view>
    </view>

    <view class="note">这一届到此结束。换一个种子，你会遇到完全不同的人和事。</view>

    <button class="primary" @click="replay">用同一个种子再走一遍</button>
    <button class="ghost" @click="home">换一届新开局</button>
  </view>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useGameStore } from '../../stores/game'
import type { StatKey } from '../../engine/types'

const store = useGameStore()

/** 结局挂的科普卡；结局没写 cardId 或卡缺失时整块不显示 */
const card = computed(() => {
  const id = store.ending?.cardId
  if (!id) return null
  return store.pack?.cards?.[id] ?? null
})

function display(key: StatKey): string {
  const value = store.state?.stats[key]
  if (typeof value !== 'number') return '-'
  return key === 'money' ? `¥${Math.round(value)}` : `${Math.round(value * 10) / 10}`
}

/** 同 seed 重放：验证确定性，引擎内没有 Math.random / Date.now */
function replay() {
  const seed = store.state?.seed
  if (seed && store.start(seed)) {
    uni.redirectTo({ url: '/pages/turn/index' })
  } else {
    home()
  }
}

function home() {
  store.reset()
  uni.redirectTo({ url: '/pages/cover/index' })
}
</script>

<style scoped>
.page {
  min-height: 100vh;
  padding: 120rpx 48rpx 64rpx;
  box-sizing: border-box;
  background: #f5f6f8;
}
.badge {
  display: inline-block;
  font-size: 22rpx;
  letter-spacing: 4rpx;
  color: #8a8f99;
}
.ending-name {
  margin-top: 16rpx;
  font-size: 60rpx;
  font-weight: 700;
  line-height: 1.25;
  color: #1f2329;
}
.seed {
  margin-top: 16rpx;
  font-size: 24rpx;
  color: #a6abb5;
}
.stats {
  display: flex;
  flex-wrap: wrap;
  background: #ffffff;
  border-radius: 16rpx;
  padding: 8rpx 0;
  margin: 48rpx 0 32rpx;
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
.note {
  font-size: 26rpx;
  line-height: 1.7;
  color: #8a8f99;
  margin-bottom: 48rpx;
}
.card {
  background: #ffffff;
  border-radius: 16rpx;
  padding: 32rpx;
  margin-bottom: 32rpx;
}
.card-label {
  font-size: 22rpx;
  letter-spacing: 4rpx;
  color: #8a8f99;
}
.card-title {
  margin-top: 12rpx;
  font-size: 34rpx;
  font-weight: 700;
  color: #1f2329;
}
.card-body {
  margin-top: 16rpx;
  font-size: 28rpx;
  line-height: 1.75;
  color: #5f6673;
}
.card-mis {
  margin-top: 16rpx;
  font-size: 26rpx;
  line-height: 1.7;
  color: #b25a00;
}
.card-source {
  margin-top: 16rpx;
  font-size: 22rpx;
  line-height: 1.6;
  color: #a6abb5;
}
.primary {
  width: 100%;
  height: 92rpx;
  line-height: 92rpx;
  border-radius: 16rpx;
  background: #1f2329;
  color: #ffffff;
  font-size: 30rpx;
}
.primary::after {
  border: none;
}
.ghost {
  width: 100%;
  height: 88rpx;
  line-height: 88rpx;
  margin-top: 16rpx;
  border-radius: 16rpx;
  background: transparent;
  color: #5f6673;
  font-size: 28rpx;
}
.ghost::after {
  border: none;
}
</style>
