<template>
  <view class="page">
    <view class="head">
      <view class="title">结果记录</view>
      <view class="sub">已解锁 {{ unlockedCount }} / {{ total }} 种结局</view>
    </view>

    <view class="list">
      <view v-for="e in endingList" :key="e.id" class="card" :class="{ locked: !isUnlocked(e.id) }">
        <view class="row">
          <view class="name">{{ isUnlocked(e.id) ? e.name : '？？？' }}</view>
          <view v-if="e.abnormal" class="tag">异常</view>
        </view>
        <view class="line">
          {{ isUnlocked(e.id) ? hintOf(e.id) : '还没走到这里。换一个种子试试。' }}
        </view>
      </view>
    </view>

    <view class="foot">结局不分高下，只是不同的路。</view>

    <button class="ghost" @click="home">回到封面</button>
  </view>
</template>

<script setup lang="ts">
/**
 * 结局收集墙：展示全部结局，未解锁的显示占位。
 * 数据来源是 pack.endings（全量）+ storage 的解锁记录，
 * 不依赖当前这一局的 GameState —— 清档不该影响收集进度。
 */
import { computed, onMounted, ref } from 'vue'
import { useGameStore } from '../../stores/game'
import { loadPack } from '../../registry/load'
import { getUnlockedEndings } from '../../platform/storage'
import type { EndingConfig, RuntimePack } from '../../engine/types'

const store = useGameStore()
const unlocked = ref<string[]>([])
/** 本页自己持有一份配置包：从分享链接直接进来时 store 里可能没有牌局 */
const pack = ref<RuntimePack | null>(null)

onMounted(() => {
  pack.value = store.pack ?? loadPack('cs')
  unlocked.value = getUnlockedEndings()
})

const endingList = computed<EndingConfig[]>(() => {
  const list = pack.value?.endings ?? []
  // 异常结局（住院 / 见底）排在前面，它们更像「这一局发生了什么」而不是「走到了哪」
  return [...list].sort((a, b) => {
    const tier = (x: EndingConfig) => (x.abnormal ? 0 : 1)
    return tier(a) - tier(b) || b.priority - a.priority
  })
})

const total = computed(() => endingList.value.length)

/**
 * 已解锁数量只数「真实存在的结局 id」。
 * 存储里可能留下旧版本或手工改过的脏 id（例如结局改名、`ending_not_exist`），
 * 直接数 `unlocked.length` 会出现「已解锁 15 / 14」这种自相矛盾的文案。
 */
const unlockedCount = computed(
  () => unlocked.value.filter((id) => endingList.value.some((e) => e.id === id)).length
)

function isUnlocked(id: string): boolean {
  return unlocked.value.includes(id)
}

/**
 * 已解锁结局的线索。
 * 优先用科普卡标题：它是对这条路线的客观解释，也满足「科普内容必须可溯源」。
 */
function hintOf(id: string): string {
  const ending = endingList.value.find((e) => e.id === id)
  const card = ending?.cardId ? pack.value?.cards?.[ending.cardId] : undefined
  return card?.title ?? '这条路你走过了。'
}

function home() {
  store.reset()
  uni.redirectTo({ url: '/pages/cover/index' })
}
</script>

<style scoped>
.page {
  min-height: 100vh;
  padding: 48rpx 40rpx 64rpx;
  box-sizing: border-box;
  background: #f5f6f8;
}
.head {
  margin-bottom: 32rpx;
}
.title {
  font-size: 44rpx;
  font-weight: 700;
  color: #1f2329;
}
.sub {
  margin-top: 12rpx;
  font-size: 26rpx;
  color: #8a8f99;
}
.list {
  margin-bottom: 24rpx;
}
.card {
  background: #ffffff;
  border-radius: 16rpx;
  padding: 24rpx;
  margin-bottom: 16rpx;
}
.card.locked {
  background: #eff1f4;
}
.row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
}
.name {
  font-size: 30rpx;
  font-weight: 600;
  color: #1f2329;
}
.card.locked .name {
  color: #a6abb5;
}
.tag {
  font-size: 20rpx;
  color: #b25a00;
  border: 2rpx solid #e2c08a;
  border-radius: 8rpx;
  padding: 2rpx 10rpx;
}
.line {
  margin-top: 10rpx;
  font-size: 24rpx;
  line-height: 1.7;
  color: #8a8f99;
}
.foot {
  margin: 24rpx 0 40rpx;
  font-size: 24rpx;
  color: #a6abb5;
  text-align: center;
}
.ghost {
  width: 100%;
  height: 88rpx;
  line-height: 88rpx;
  border-radius: 16rpx;
  background: transparent;
  color: #5f6673;
  font-size: 28rpx;
}
.ghost::after {
  border: none;
}
</style>
