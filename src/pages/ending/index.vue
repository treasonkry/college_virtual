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

    <view class="note">毕业证海报与专业真相科普卡在 M3 / M4 接上，这里先只显示结局。</view>

    <button class="primary" @click="replay">用同一个种子再走一遍</button>
    <button class="ghost" @click="home">换一届新开局</button>
  </view>
</template>

<script setup lang="ts">
import { useGameStore } from '../../stores/game'
import type { StatKey } from '../../engine/types'

const store = useGameStore()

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
