<template>
  <view class="page">
    <view class="hero">
      <view class="eyebrow">{{ selected?.name ?? '专业加载失败' }}</view>
      <view class="title">四年生存模拟器</view>
      <view class="tagline">{{ selected?.tagline ?? '内容包不完整，先跑 npm run validate' }}</view>
      <!-- 封面只放一个待机的主角：会晃、会眨眼，不参与任何结算 -->
      <Protagonist class="hero-figure" mood="idle" size="md" />
    </view>

    <view v-if="catalog.length" class="majors">
      <view
        v-for="item in catalog"
        :key="item.id"
        class="major"
        :class="{ on: item.id === selectedId }"
        @click="pick(item.id)"
      >
        {{ item.name }}
      </view>
    </view>

    <view class="intro">
      16 个回合，从大一报到走到毕业。每回合读一件发生的事，再做两个决定。
    </view>

    <view class="seed-row">
      <text class="seed-label">种子</text>
      <input v-model="seed" class="seed-input" placeholder="留空则随机；填同一个可完整重放" />
    </view>

    <button class="primary" :disabled="!selected" @click="begin">开始这一届</button>
    <button v-if="hasSaved" class="ghost" @click="resume">继续上一局</button>
    <button class="ghost" @click="toGallery">结果记录</button>
    <view v-if="localError || store.error" class="error">{{ localError || store.error }}</view>
    <view class="foot">单局 5~8 分钟 · 无排行榜 · 无内购</view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useGameStore } from '../../stores/game'
import { hasSave } from '../../platform/storage'
import { listMajorCatalog } from '../../registry/load'
import Protagonist from '../../components/Protagonist.vue'

const store = useGameStore()
const seed = ref('')
const localError = ref('')
/** 首屏读一次即可；坏档会在 resume() 里降级 */
const hasSaved = ref(hasSave())
/** 构建期扫出来的专业目录。现在只有一个，第二个加进来不用改这页 */
const catalog = listMajorCatalog()
const selectedId = ref(catalog[0]?.id ?? '')
const selected = computed(() => catalog.find((item) => item.id === selectedId.value) ?? null)

function pick(id: string) {
  selectedId.value = id
  localError.value = ''
}

function begin() {
  if (!selected.value) {
    localError.value = '没有可选的专业，先跑 npm run validate'
    return
  }
  // 种子可复现：同 seed 重放结果完全一致，引擎内禁止 Math.random
  const value = seed.value.trim() || `s${Date.now()}`
  // 先过打包页：让玩家用同一次 seed 挑行李，再真正开局
  const major = encodeURIComponent(selected.value.id)
  uni.navigateTo({ url: `/pages/packing/index?seed=${encodeURIComponent(value)}&major=${major}` })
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
  background-color: var(--paper);
  background-image: radial-gradient(rgba(42, 36, 28, 0.09) 1.2rpx, transparent 1.4rpx);
  background-size: 18rpx 18rpx;
}
.hero {
  position: relative;
  flex: 1;
  display: flex;
  flex-direction: column;
  justify-content: center;
}
/* 站在标题区右下角，微微歪着；绝对定位是为了不挤占标题与气泡的宽度 */
.hero-figure {
  position: absolute;
  right: 0;
  bottom: 28rpx;
  transform: rotate(-3deg);
}
.eyebrow {
  align-self: flex-start;
  font-size: 26rpx;
  font-weight: 700;
  letter-spacing: 4rpx;
  color: var(--stamp);
  border: 4rpx solid var(--stamp);
  border-radius: 8rpx;
  padding: 8rpx 16rpx;
  transform: rotate(-8deg);
}
.title {
  margin-top: 28rpx;
  font-size: 72rpx;
  font-weight: 700;
  line-height: 1.15;
  color: var(--ink);
  padding-bottom: 18rpx;
  background-image: linear-gradient(var(--ink), var(--ink)), linear-gradient(var(--ink), var(--ink));
  background-size: 100% 4rpx, 68% 4rpx;
  background-position: left bottom, left calc(100% - 12rpx);
  background-repeat: no-repeat;
}
.tagline {
  position: relative;
  align-self: flex-start;
  margin-top: 36rpx;
  margin-bottom: 20rpx;
  padding: 16rpx 24rpx;
  font-size: 28rpx;
  color: var(--ink);
  background: var(--card);
  border: var(--line);
  border-radius: 28rpx;
  box-shadow: var(--shadow);
}
.tagline::after {
  content: '';
  position: absolute;
  left: 36rpx;
  bottom: -14rpx;
  width: 22rpx;
  height: 22rpx;
  background: var(--card);
  border-right: 4rpx solid var(--ink);
  border-bottom: 4rpx solid var(--ink);
  transform: rotate(45deg);
}
.majors {
  display: flex;
  flex-wrap: wrap;
  gap: 16rpx;
  margin-bottom: 32rpx;
}
.major {
  padding: 12rpx 20rpx;
  font-size: 26rpx;
  color: var(--ink);
  background: transparent;
  border: 4rpx solid var(--ink);
  border-radius: 8rpx;
}
.major.on {
  color: var(--card);
  background: var(--ink);
}
.intro {
  font-size: 28rpx;
  line-height: 1.7;
  color: var(--muted);
  margin-bottom: 48rpx;
}
.seed-row {
  display: flex;
  align-items: center;
  background: rgba(231, 178, 60, 0.72);
  border-radius: 4rpx;
  padding: 20rpx 24rpx;
  margin-bottom: 32rpx;
  transform: rotate(-1.5deg);
}
.seed-label {
  font-size: 26rpx;
  font-weight: 700;
  color: var(--ink);
  margin-right: 20rpx;
}
.seed-input {
  flex: 1;
  font-size: 28rpx;
  color: var(--ink);
}
.primary {
  width: 100%;
  height: 96rpx;
  line-height: 88rpx;
  box-sizing: border-box;
  padding: 0;
  border-radius: 8rpx;
  border: 4rpx solid var(--stamp);
  background: var(--ink);
  color: var(--card);
  font-size: 32rpx;
  font-weight: 700;
  box-shadow: 6rpx 6rpx 0 var(--stamp);
}
.primary::after {
  border: none;
}
.ghost {
  width: 100%;
  height: 88rpx;
  line-height: 80rpx;
  box-sizing: border-box;
  padding: 0;
  margin-top: 20rpx;
  border-radius: 8rpx;
  border: 4rpx solid var(--ink);
  background: transparent;
  color: var(--ink);
  font-size: 28rpx;
  box-shadow: 4rpx 4rpx 0 var(--ink);
}
.ghost::after {
  border: none;
}
.error {
  margin-top: 24rpx;
  font-size: 26rpx;
  color: var(--stamp);
}
.foot {
  margin-top: 40rpx;
  text-align: center;
  font-size: 24rpx;
  color: var(--faint);
}
</style>
