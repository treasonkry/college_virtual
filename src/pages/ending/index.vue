<template>
  <view class="page">
    <view class="badge">毕业</view>
    <view class="ending-name">{{ store.ending?.name ?? '没有判定出结局' }}</view>
    <view class="seed">种子 {{ store.state?.seed }}</view>

    <StatBar class="stat-block" :stats="store.pack?.stats ?? []" :values="store.state?.stats" />

    <view v-if="card" class="card">
      <view class="card-label">专业真相</view>
      <view class="card-title">{{ card.title }}</view>
      <view class="card-body">{{ card.body }}</view>
      <view v-if="card.misconception" class="card-mis">常见误解：{{ card.misconception }}</view>
      <view class="card-source">出处：{{ card.source }}</view>
    </view>

    <view class="note">这一届到此结束。换一个种子，你会遇到完全不同的人和事。</view>

    <button class="primary" @click="replay">用同一个种子再走一遍</button>
    <button class="ghost" @click="toGallery">看看走过的路（{{ unlockedCount }} 种结局）</button>
    <button class="ghost" @click="home">换一届新开局</button>
  </view>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useGameStore } from '../../stores/game'
import StatBar from '../../components/StatBar.vue'
import { getUnlockedEndings, unlockEnding } from '../../platform/storage'

const store = useGameStore()
const unlockedCount = ref(0)

/** 结局挂的科普卡；结局没写 cardId 或卡缺失时整块不显示 */
const card = computed(() => {
  const id = store.ending?.cardId
  if (!id) return null
  return store.pack?.cards?.[id] ?? null
})

/**
 * 进页面就把本局结局写进收集记录。
 * 放在 onMounted 而不是判定的地方：结局页是唯一「玩家真的看到了」的时点，
 * 中途退出或续玩时判定的结局不该算收集到。
 */
onMounted(() => {
  const id = store.ending?.id
  if (id) unlockEnding(id)
  // 只数真实存在的结局：存储里可能残留旧版本或手工改过的脏 id，
  // 裸数 length 会和收集墙的「已解锁 X / 总数」对不上。
  // 从分享链接直接进本页时 store 里可能没有牌局，此时退回原始计数，不显示 0。
  const known = new Set((store.pack?.endings ?? []).map((e) => e.id))
  const list = getUnlockedEndings()
  unlockedCount.value = known.size > 0 ? list.filter((x) => known.has(x)).length : list.length
})

function toGallery() {
  uni.navigateTo({ url: '/pages/gallery/index' })
}

/**
 * 同 seed 重放：验证确定性，引擎内没有 Math.random / Date.now。
 * 必须带上原局的行李，否则重放结果会和这一局不同 —— 行李会影响可选分支。
 */
function replay() {
  const seed = store.state?.seed
  const items = store.state?.items ?? []
  if (seed && store.start(seed, 'cs', [...items])) {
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
/* StatBar 自带宽高与内边距，这里只补结局页需要的上下留白 */
.stat-block {
  margin: 48rpx 0 32rpx;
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
