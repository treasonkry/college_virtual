<template>
  <view>
    <view class="section-title">{{ title }}</view>

    <view class="list">
      <view
        v-for="a in actions"
        :key="a.id"
        class="card action"
        :class="{ picked: picked.includes(a.id), dim: isDim(a) }"
        @click="onToggle(a.id)"
      >
        <view class="action-name">{{ a.name }}</view>
        <view class="action-cost">{{ costText(a) }}</view>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
/**
 * 行动面板：列表 + 预计消耗 + 选中态。
 *
 * 刻意**不显示收益**（ADR 0010）：一旦把「工程 +8.8」「成功率 31%」印在按钮上，
 * 玩家就会开始算账而不是凭心选择，这个游戏想让人体会的「四年里你真正在意什么」
 * 就退化成一道优化题。
 *
 * 但仍然显示**代价**（精力 −15 / 金钱 −100）：代价是玩家必须承担的，
 * 不告知等于坑人；收益是选择的结果，应该由玩家在结算后自己发现。
 */
import type { ActionConfig } from '../engine/types'

const props = defineProps<{
  actions: ActionConfig[]
  /** 已选中的行动 id；页面侧去重，同一行动不能在一回合里点两次 */
  picked: string[]
  /** 本回合最多能选几项 */
  ap: number
  title: string
}>()

const emit = defineEmits<{ (e: 'toggle', id: string): void }>()

/** 选满之后，未选中的项置灰，给玩家一个「点不动了」的视觉反馈 */
function isDim(a: ActionConfig): boolean {
  return props.picked.length >= props.ap && !props.picked.includes(a.id)
}

function costText(a: ActionConfig): string {
  const parts = [`精力 ${a.energy > 0 ? '+' : ''}${a.energy}`]
  // 只显示**支出**。收入属于收益，按 ADR 0010 一律不在选前展示
  // （兼职这类行动，名字里的「赚钱」已经说明了一切）。
  if (typeof a.money === 'number' && a.money < 0) {
    parts.push(`金钱 ${a.money}`)
  }
  return parts.join(' · ')
}

function onToggle(id: string) {
  emit('toggle', id)
}
</script>

<style scoped>
.section-title {
  font-size: 26rpx;
  color: #5f6673;
  margin-bottom: 16rpx;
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
.card.dim {
  opacity: 0.4;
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
</style>
