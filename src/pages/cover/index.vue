<template>
  <view class="page">
    <view class="hero">
      <view class="eyebrow">计算机专业</view>
      <view class="title">四年生存模拟器</view>
      <view class="tagline">写代码只占四年里的一小部分</view>
    </view>

    <view class="intro">
      16 个回合，从大一报到走到毕业。每回合读一件发生的事，再做两个决定。
    </view>

    <view class="seed-row">
      <text class="seed-label">种子</text>
      <input v-model="seed" class="seed-input" placeholder="留空则随机；填同一个可完整重放" />
    </view>

    <button class="primary" @click="begin">开始这一届</button>
    <button v-if="hasSaved" class="ghost" @click="resume">继续上一局</button>
    <button class="ghost" @click="toGallery">结果记录</button>
    <view v-if="store.error" class="error">{{ store.error }}</view>
    <view class="foot">单局 5~8 分钟 · 无排行榜 · 无内购</view>
  </view>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useGameStore } from '../../stores/game'
import { hasSave } from '../../platform/storage'

const store = useGameStore()
const seed = ref('')
/** 首屏读一次即可；坏档会在 resume() 里降级 */
const hasSaved = ref(hasSave())

function begin() {
  // 种子可复现：同 seed 重放结果完全一致，引擎内禁止 Math.random
  const value = seed.value.trim() || `s${Date.now()}`
  // 先过打包页：让玩家用同一次 seed 挑行李，再真正开局
  uni.navigateTo({ url: `/pages/packing/index?seed=${encodeURIComponent(value)}` })
}

function resume() {
  if (store.resume()) {
    uni.redirectTo({ url: '/pages/turn/index' })
  } else {
    // 存档读不出来就不再显示入口，让玩家开新局
    hasSaved.value = false
  }
}

function toGallery() {
  uni.navigateTo({ url: '/pages/gallery/index' })
}
</script>

<style scoped>
.page {
  min-height: 100vh;
  padding: 160rpx 48rpx 64rpx;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  background: #f5f6f8;
}
.hero {
  flex: 1;
  display: flex;
  flex-direction: column;
  justify-content: center;
}
.eyebrow {
  font-size: 26rpx;
  letter-spacing: 4rpx;
  color: #8a8f99;
}
.title {
  margin-top: 16rpx;
  font-size: 64rpx;
  font-weight: 700;
  line-height: 1.2;
  color: #1f2329;
}
.tagline {
  margin-top: 24rpx;
  font-size: 28rpx;
  color: #5f6673;
}
.intro {
  font-size: 28rpx;
  line-height: 1.7;
  color: #5f6673;
  margin-bottom: 48rpx;
}
.seed-row {
  display: flex;
  align-items: center;
  background: #ffffff;
  border-radius: 16rpx;
  padding: 20rpx 24rpx;
  margin-bottom: 32rpx;
}
.seed-label {
  font-size: 26rpx;
  color: #8a8f99;
  margin-right: 20rpx;
}
.seed-input {
  flex: 1;
  font-size: 28rpx;
  color: #1f2329;
}
.primary {
  width: 100%;
  height: 96rpx;
  line-height: 96rpx;
  border-radius: 16rpx;
  background: #1f2329;
  color: #ffffff;
  font-size: 32rpx;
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
.error {
  margin-top: 24rpx;
  font-size: 26rpx;
  color: #d93025;
}
.foot {
  margin-top: 40rpx;
  text-align: center;
  font-size: 24rpx;
  color: #a6abb5;
}
</style>
