<template>
  <view class="page">
    <!-- 阶段一：选行动 -->
    <view v-if="store.phase === 'action'">
      <view class="head">
        <view class="head-turn">第 {{ store.state?.turn }} / 16 回合</view>
        <view class="head-label">{{ store.turnLabel }}</view>
      </view>

      <StatBar :stats="store.pack?.stats ?? []" :values="store.state?.stats" />

      <ActionPanel
        :actions="store.actions"
        :picked="picked"
        :multiplier="store.multiplier"
        :ap="store.state?.ap ?? 2"
        :title="`这回合做什么（最多 ${store.state?.ap ?? 2} 项）`"
        @toggle="toggle"
      />

      <button class="primary" :disabled="picked.length === 0" @click="confirm">确认这回合</button>
      <view v-if="store.error" class="error">{{ store.error }}</view>
    </view>

    <!-- 阶段二：读事件、做选择 -->
    <view v-else-if="store.phase === 'option'">
      <EventCard
        :turn="store.state?.turn ?? 0"
        :turn-label="store.turnLabel"
        :title="store.currentEvent?.title ?? ''"
        :description="store.currentEvent?.description ?? ''"
        :total="store.eventTotal"
        :step="store.eventStep"
      />

      <!--
        行动结算必须可见：检定成败、成功率都算玩家付出精力换来的信息。
        只在本回合第一个事件上显示：结算属于「这一回合的行动」，不属于某个具体事件，
        翻到第二个事件后还挂着会让玩家以为它是第二个事件的后果（节点回合必现）。
      -->
      <view v-if="store.lines.length && store.answered === 0" class="results">
        <view v-for="(line, i) in store.lines" :key="i" class="result-line">{{ line }}</view>
      </view>

      <view class="list">
        <view
          v-for="o in visibleOptions"
          :key="o.index"
          class="card option"
          :class="{ picked: store.chosenOption === o.index, dim: store.chosenOption !== null && store.chosenOption !== o.index }"
          @click="store.chooseOption(o.index)"
        >
          {{ o.text }}
        </view>
      </view>

      <view v-if="feedback" class="feedback">{{ feedback }}</view>

      <button class="primary" :disabled="store.chosenOption === null" @click="next">
        {{ store.isLastEvent ? '下一回合' : '还有一件事' }}
      </button>
      <view v-if="store.error" class="error">{{ store.error }}</view>
    </view>

    <!-- 兜底：H5 浏览器返回到本页时局面已经结束（phase='ended'），前两个分支都不命中 -->
    <view v-else class="ended">
      <view class="ended-title">这一届已经走完了</view>
      <button class="primary" @click="toEnding">看结局</button>
      <button class="ghost" @click="toHome">换一届新开局</button>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useGameStore } from '../../stores/game'
import { evalCond } from '../../engine/condition'
import StatBar from '../../components/StatBar.vue'
import EventCard from '../../components/EventCard.vue'
import ActionPanel from '../../components/ActionPanel.vue'

const store = useGameStore()
const picked = ref<string[]>([])

/**
 * 只展示「当前真的能选」的选项。
 * 两类不可见：没带对应行李（requireItem）、状态不满足（condition）。
 * 都直接隐藏而不是置灰：一是 resolveOption 会抛错（点了就崩），
 * 二是显灰会剧透「有一件你没带的东西」或「有一条路你还走不到」。
 * 保留原下标，chooseOption 需要的是 event.options 里的位置。
 */
const visibleOptions = computed(() => {
  const event = store.currentEvent
  const state = store.state
  if (!event || !state) return []
  const owned = state.items ?? []
  return event.options
    .map((o, index) => ({ text: o.text, index, requireItem: o.requireItem, condition: o.condition }))
    .filter((o) => !o.requireItem || owned.includes(o.requireItem))
    .filter((o) => !o.condition || evalCond(o.condition, state))
})

const feedback = computed(() => {
  const event = store.currentEvent
  if (!event || store.chosenOption === null) return ''
  return event.options[store.chosenOption]?.feedback ?? ''
})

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
  // 节点回合有两个事件：nextStep 自己判断是翻页还是推进回合
  store.nextStep()
  if (store.phase === 'ended') toEnding()
}

function toEnding() {
  uni.redirectTo({ url: '/pages/ending/index' })
}

function toHome() {
  store.reset()
  uni.redirectTo({ url: '/pages/cover/index' })
}

// 页面被重新挂载时局面可能已经结束（H5 返回、或续玩一份走完的存档），直接送去结局页
onMounted(() => {
  if (store.phase === 'ended') toEnding()
})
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
.results {
  background: #ffffff;
  border-left: 6rpx solid #1f2329;
  border-radius: 12rpx;
  padding: 20rpx 24rpx;
  margin-bottom: 24rpx;
}
.result-line {
  font-size: 26rpx;
  line-height: 1.8;
  color: #1f2329;
}
.ended {
  padding-top: 160rpx;
}
.ended-title {
  font-size: 34rpx;
  font-weight: 700;
  color: #1f2329;
  margin-bottom: 48rpx;
  text-align: center;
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
  margin-top: 20rpx;
  font-size: 26rpx;
  color: #d93025;
}
</style>
