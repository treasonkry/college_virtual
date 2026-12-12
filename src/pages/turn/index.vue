<template>
  <view class="page">
    <!-- 阶段一：选行动 -->
    <view v-if="store.phase === 'action'">
      <view class="head">
        <view class="head-turn">第 {{ store.state?.turn }} / 16 回合</view>
        <view class="head-label">{{ store.turnLabel }}</view>
      </view>

      <view class="stats">
        <view v-for="s in store.pack?.stats ?? []" :key="s.key" class="stat">
          <text class="stat-name">{{ s.label }}</text>
          <text class="stat-num">{{ display(s.key) }}</text>
        </view>
      </view>

      <view class="section-title">
        这回合做什么（最多 {{ store.state?.ap ?? 2 }} 项）
        <text class="mult">当前收益 ×{{ store.multiplier.toFixed(2) }}</text>
      </view>

      <view class="list">
        <view
          v-for="a in store.actions"
          :key="a.id"
          class="card action"
          :class="{ picked: picked.includes(a.id) }"
          @click="toggle(a.id)"
        >
          <view class="action-name">{{ a.name }}</view>
          <view class="action-cost">{{ costText(a) }}</view>
        </view>
      </view>

      <button class="primary" :disabled="picked.length === 0" @click="confirm">确认这回合</button>
      <view v-if="store.error" class="error">{{ store.error }}</view>
    </view>

    <!-- 阶段二：读事件、做选择 -->
    <view v-else-if="store.phase === 'option'">
      <view class="event">
        <view class="event-tag">第 {{ store.state?.turn }} 回合 · {{ store.turnLabel }}</view>
        <view class="event-title">{{ store.currentEvent?.title }}</view>
        <view class="event-desc">{{ store.currentEvent?.description }}</view>
      </view>

      <view class="list">
        <view
          v-for="(o, i) in store.currentEvent?.options ?? []"
          :key="i"
          class="card option"
          :class="{ picked: store.chosenOption === i, dim: store.chosenOption !== null && store.chosenOption !== i }"
          @click="store.chooseOption(i)"
        >
          {{ o.text }}
        </view>
      </view>

      <view v-if="feedback" class="feedback">{{ feedback }}</view>

      <button class="primary" :disabled="store.chosenOption === null" @click="next">下一回合</button>
      <view v-if="store.error" class="error">{{ store.error }}</view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useGameStore } from '../../stores/game'
import type { ActionConfig, StatKey } from '../../engine/types'

const store = useGameStore()
const picked = ref<string[]>([])

const feedback = computed(() => {
  const event = store.currentEvent
  if (!event || store.chosenOption === null) return ''
  return event.options[store.chosenOption]?.feedback ?? ''
})

function display(key: StatKey): string {
  const value = store.state?.stats[key]
  if (typeof value !== 'number') return '-'
  return key === 'money' ? `¥${Math.round(value)}` : `${Math.round(value * 10) / 10}`
}

/** 行动按钮必须显示预计消耗与当前倍率（ADR 0003 #2：不可见的系统等于不存在） */
function costText(a: ActionConfig): string {
  const parts = [`精力 ${a.energy > 0 ? '+' : ''}${a.energy}`]
  if (typeof a.money === 'number' && a.money !== 0) {
    parts.push(`金钱 ${a.money > 0 ? '+' : ''}${a.money}`)
  }
  return parts.join(' · ')
}

function toggle(id: string) {
  const index = picked.value.indexOf(id)
  if (index >= 0) {
    picked.value.splice(index, 1)
    return
  }
  if (picked.value.length >= (store.state?.ap ?? 2)) return
  picked.value.push(id)
}

function confirm() {
  if (picked.value.length === 0) return
  store.playTurn([...picked.value])
  picked.value = []
}

function next() {
  store.nextTurn()
  if (store.phase === 'ended') {
    uni.redirectTo({ url: '/pages/ending/index' })
  }
}
</script>

<style scoped>
.page {
  min-height: 100vh;
  padding: 40rpx 40rpx 64rpx;
  box-sizing: border-box;
  background: #f5f6f8;
}
.head {
  display: flex;
  align-items: baseline;
  margin-bottom: 24rpx;
}
.head-turn {
  font-size: 40rpx;
  font-weight: 700;
  color: #1f2329;
  margin-right: 16rpx;
}
.head-label {
  font-size: 28rpx;
  color: #8a8f99;
}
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
.action-name {
  font-size: 30rpx;
  color: #1f2329;
}
.action-cost {
  margin-top: 8rpx;
  font-size: 24rpx;
  color: #8a8f99;
}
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
.option {
  font-size: 28rpx;
  line-height: 1.6;
  color: #1f2329;
}
.option.dim {
  opacity: 0.45;
}
.feedback {
  font-size: 26rpx;
  color: #5f6673;
  background: #eef0f4;
  border-radius: 12rpx;
  padding: 20rpx 24rpx;
  margin-bottom: 24rpx;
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
.primary[disabled] {
  background: #c9ced8;
  color: #ffffff;
}
.error {
  margin-top: 20rpx;
  font-size: 26rpx;
  color: #d93025;
}
</style>
